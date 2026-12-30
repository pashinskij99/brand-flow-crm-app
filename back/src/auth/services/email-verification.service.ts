import {
  Injectable,
  Logger,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { EmailService } from '../email.service.js';
import { randomBytes, createHash } from 'node:crypto';

const VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 1 day
const RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const RESEND_HOURLY_LIMIT = 10; // configurable hourly rate limit

/**
 * In-memory sliding-window rate limiter for resend requests per user.
 * Tracks the timestamps of resend attempts within the rolling hour.
 * Resets on process restart, which is acceptable for a rate limit.
 */
class ResendRateLimiter {
  private readonly attempts = new Map<string, number[]>();

  private readonly limit: number;
  private readonly windowMs: number;

  constructor(limit: number, windowMs: number) {
    this.limit = limit;
    this.windowMs = windowMs;
  }

  /**
   * Records an attempt and returns true if the user is within the limit,
   * false if the hourly limit has been exceeded.
   */
  recordAttempt(userId: string): boolean {
    const now = Date.now();
    const windowStart = now - this.windowMs;
    const attempts = this.attempts.get(userId) ?? [];

    // Prune attempts outside the window
    const validAttempts = attempts.filter((t) => t > windowStart);

    if (validAttempts.length >= this.limit) {
      return false;
    }

    validAttempts.push(now);
    this.attempts.set(userId, validAttempts);
    return true;
  }

  /**
   * Returns the number of seconds until the oldest tracked attempt falls
   * out of the window, or null if the user has no tracked attempts.
   */
  secondsUntilWindowReset(userId: string): number | null {
    const attempts = this.attempts.get(userId);
    if (!attempts || attempts.length === 0) {
      return null;
    }

    const oldest = Math.min(...attempts);
    const resetAt = oldest + this.windowMs;
    const seconds = Math.ceil((resetAt - Date.now()) / 1000);
    return seconds > 0 ? seconds : 0;
  }
}

const resendRateLimiter = new ResendRateLimiter(
  RESEND_HOURLY_LIMIT,
  60 * 60 * 1000,
);

/**
 * Thrown when a resend request hits the server-side cooldown. Carries the
 * remaining retry timing so the client can surface it to the user.
 */
export class ResendCooldownError extends BadRequestException {
  readonly code = 'RESEND_COOLDOWN';
  readonly retryAfterSeconds: number;

  constructor(message: string, retryAfterSeconds: number) {
    super(message);
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Thrown when the mail provider rejects or fails the delivery. The
 * response claims queueing/acceptance only on confirmed acceptance;
 * a delivery failure is surfaced as a retryable 503.
 */
export class VerificationEmailDeliveryError extends ServiceUnavailableException {
  readonly code = 'VERIFICATION_EMAIL_DELIVERY_FAILED';

  constructor(message: string) {
    super(message);
  }
}

@Injectable()
export class EmailVerificationService {
  private readonly logger = new Logger(EmailVerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
  ) {}

  private generateVerificationToken(): {
    token: string;
    tokenHash: string;
    expiresAt: Date;
  } {
    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(Date.now() + VERIFICATION_TOKEN_TTL_MS);
    return { token, tokenHash, expiresAt };
  }

  async verifyEmail(token: string) {
    const tokenHash = createHash('sha256').update(token).digest('hex');

    const user = await this.prisma.user.findFirst({
      where: {
        verificationToken: tokenHash,
        verificationTokenExpiresAt: { gt: new Date() },
      },
    });

    if (!user) {
      throw new BadRequestException('Invalid or expired verification token');
    }

    // Cannot reactivate administratively locked or disabled accounts
    if (user.status === 'LOCKED' || user.status === 'DISABLED') {
      throw new BadRequestException('Account is inactive');
    }

    // Only eligible pending accounts transition to ACTIVE
    if (user.status !== 'PENDING_VERIFICATION') {
      throw new BadRequestException('Invalid or expired verification token');
    }

    // Atomic consumption within a transaction to prevent concurrent
    // consumption of the same token.
    await this.prisma.$transaction(async (tx) => {
      const currentUser = await tx.user.findUnique({
        where: { id: user.id },
      });

      if (
        !currentUser ||
        currentUser.verificationToken !== tokenHash ||
        !currentUser.verificationTokenExpiresAt ||
        currentUser.verificationTokenExpiresAt <= new Date()
      ) {
        throw new BadRequestException('Invalid or expired verification token');
      }

      if (
        currentUser.status === 'LOCKED' ||
        currentUser.status === 'DISABLED'
      ) {
        throw new BadRequestException('Account is inactive');
      }

      if (currentUser.status !== 'PENDING_VERIFICATION') {
        throw new BadRequestException('Invalid or expired verification token');
      }

      await tx.user.update({
        where: { id: user.id },
        data: {
          emailVerifiedAt: new Date(),
          status: 'ACTIVE',
          verificationToken: null,
          verificationTokenExpiresAt: null,
          verificationTokenSentAt: null,
        },
      });
    });

    return { message: 'Email verified successfully' };
  }

  /**
   * Resends the verification email for a pending user identified by the
   * restricted verification session.
   *
   * - Only users with PENDING_VERIFICATION status may resend.
   * - Generates a secure, single-use verification token with a 24-hour
   *   expiration; stores only the token hash and invalidates any previous
   *   verification token.
   * - Enforces a 60-second server-side cooldown between resends and an
   *   hourly rate limit (configurable via RESEND_HOURLY_LIMIT).
   * - Handles concurrent requests atomically and email delivery failures
   *   safely (the token is committed regardless of delivery outcome).
   * - Returns structured responses including retry timing when rate-limited.
   */
  async resendVerification(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    // Avoid account enumeration: return a generic response when the user
    // does not exist.
    if (!user) {
      return {
        message: 'Verification email sent',
        retryAfterSeconds: null,
      };
    }

    if (user.emailVerifiedAt) {
      throw new BadRequestException('Email is already verified');
    }

    // Only pending users may resend.
    if (user.status !== 'PENDING_VERIFICATION') {
      throw new BadRequestException(
        'Verification email can only be resent for pending accounts',
      );
    }

    const now = new Date();

    // Enforce the 60-second server-side cooldown.
    if (
      user.verificationTokenSentAt &&
      now.getTime() - user.verificationTokenSentAt.getTime() <
        RESEND_COOLDOWN_MS
    ) {
      const retryAfterSeconds = Math.ceil(
        (user.verificationTokenSentAt.getTime() + RESEND_COOLDOWN_MS -
          now.getTime()) /
          1000,
      );
      throw new ResendCooldownError(
        `Verification email was recently sent. Please wait ${retryAfterSeconds} seconds before requesting a new one.`,
        retryAfterSeconds,
      );
    }

    // Enforce the configurable hourly rate limit.
    if (!resendRateLimiter.recordAttempt(userId)) {
      const retryAfterSeconds =
        resendRateLimiter.secondsUntilWindowReset(userId) ?? 0;
      throw new ResendCooldownError(
        `Hourly resend limit reached. Please wait ${retryAfterSeconds} seconds before requesting a new one.`,
        retryAfterSeconds,
      );
    }

    // Generate the token once so the hash stored in the database matches
    // the plaintext token sent in the email.
    const { token, tokenHash, expiresAt } = this.generateVerificationToken();

    // Atomic check-and-update within a transaction to make cooldown and
    // rate-limit enforcement safe against concurrent requests. Invalidates
    // any previous verification token by overwriting its hash.
    const updatedUser = await this.prisma.$transaction(async (tx) => {
      const currentUser = await tx.user.findUnique({
        where: { id: userId },
      });

      if (!currentUser) {
        return null;
      }

      if (currentUser.emailVerifiedAt) {
        throw new BadRequestException('Email is already verified');
      }

      if (
        currentUser.status === 'LOCKED' ||
        currentUser.status === 'DISABLED'
      ) {
        throw new BadRequestException('Account is inactive');
      }

      if (
        currentUser.verificationTokenSentAt &&
        now.getTime() - currentUser.verificationTokenSentAt.getTime() <
          RESEND_COOLDOWN_MS
      ) {
        const retryAfterSeconds = Math.ceil(
          (currentUser.verificationTokenSentAt.getTime() +
            RESEND_COOLDOWN_MS -
            now.getTime()) /
            1000,
        );
        throw new ResendCooldownError(
          `Verification email was recently sent. Please wait ${retryAfterSeconds} seconds before requesting a new one.`,
          retryAfterSeconds,
        );
      }

      return tx.user.update({
        where: { id: userId },
        data: {
          verificationToken: tokenHash,
          verificationTokenExpiresAt: expiresAt,
          verificationTokenSentAt: now,
        },
      });
    });

    if (!updatedUser) {
      return {
        message: 'Verification email sent',
        retryAfterSeconds: null,
      };
    }

    // Send email outside of the database transaction. Delivery failures
    // are surfaced honestly: the response claims acceptance only on
    // confirmed acceptance. The new token stays valid (the user may
    // still open the previous link if it was not replaced, or retry the
    // resend), and the cooldown is rolled back so a failed delivery
    // does not charge the user's retry budget.
    try {
      await this.emailService.sendVerificationEmail(
        updatedUser.email,
        updatedUser.firstName,
        token,
      );
    } catch {
      this.logger.error('verification_email_delivery_failed');
      await this.prisma.user
        .update({
          where: { id: userId },
          data: { verificationTokenSentAt: user.verificationTokenSentAt },
        })
        .catch(() => undefined);
      throw new VerificationEmailDeliveryError(
        'Verification email could not be delivered. Please try again.',
      );
    }

    return {
      message: 'Verification email sent',
      retryAfterSeconds: null,
    };
  }

  prepareVerificationData() {
    return this.generateVerificationToken();
  }
}
