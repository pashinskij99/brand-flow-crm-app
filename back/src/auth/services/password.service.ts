import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service.js';
import { HashService } from '../hash.service.js';
import { EmailService } from '../email.service.js';
import { RefreshSessionService } from '../refresh-session.service.js';
import { ForgotPasswordDto } from '../dto/forgot-password.dto.js';
import { ResetPasswordDto } from '../dto/reset-password.dto.js';
import { randomBytes, createHash } from 'node:crypto';

const DEFAULT_PASSWORD_RESET_TOKEN_TTL_MINUTES = 60;

/**
 * FNV-1a 32-bit hash producing a stable int32 for PostgreSQL advisory
 * locks, mirroring SubscriptionService.hashBrandId. Used to serialize
 * password-reset issuance per account.
 */
function hashLockKey(key: string): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  // Coerce to a signed int32, as pg_advisory_xact_lock expects.
  return hash | 0;
}

function getPasswordResetTokenTtlMs(
  configService: ConfigService,
): number {
  const ttlMinutes = configService.get<string>(
    'PASSWORD_RESET_TOKEN_TTL_MINUTES',
    String(DEFAULT_PASSWORD_RESET_TOKEN_TTL_MINUTES),
  );
  const parsed = parseInt(ttlMinutes, 10);
  if (Number.isNaN(parsed) || parsed <= 0) {
    return DEFAULT_PASSWORD_RESET_TOKEN_TTL_MINUTES * 60 * 1000;
  }
  return parsed * 60 * 1000;
}

@Injectable()
export class PasswordService {
  private readonly logger = new Logger(PasswordService.name);
  private readonly passwordResetTokenTtlMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly hashService: HashService,
    private readonly emailService: EmailService,
    private readonly refreshSessionService: RefreshSessionService,
  ) {
    this.passwordResetTokenTtlMs = getPasswordResetTokenTtlMs(configService);
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const email = dto.email.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    // Always return the same generic response regardless of whether the user
    // exists, to avoid account enumeration.
    if (!user) {
      return {
        message:
          'If an account exists with this email, password reset instructions have been sent.',
      };
    }

    // Only password-based accounts can request a password reset. OAuth-only
    // accounts have no password hash and cannot recover via this flow.
    if (!user.passwordHash) {
      return {
        message:
          'If an account exists with this email, password reset instructions have been sent.',
      };
    }

    // Disabled or administratively locked accounts cannot initiate recovery.
    if (user.status === 'LOCKED' || user.status === 'DISABLED') {
      return {
        message:
          'If an account exists with this email, password reset instructions have been sent.',
      };
    }

    // Invalidate previous outstanding reset tokens and create a new one
    // atomically, so concurrent requests cannot leave multiple valid
    // tokens. A per-account PostgreSQL advisory transaction lock
    // serializes overlapping issuance requests: each request waits
    // for the previous one to commit, then invalidates its token, so
    // the committed issuance order defines the winner and at most one
    // usable token remains. The lock is released automatically at
    // commit/rollback; no provider call happens inside the
    // transaction.
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.passwordResetTokenTtlMs);
    const resetToken = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(resetToken).digest('hex');

    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        'SELECT pg_advisory_xact_lock($1)',
        hashLockKey(`password-reset:${user.id}`),
      );

      await tx.passwordResetToken.updateMany({
        where: {
          userId: user.id,
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { usedAt: new Date() },
      });

      await tx.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      });
    });

    // Send email outside of the database transaction and only after
    // the issuance committed. A delivery failure never invalidates the
    // committed token and never invalidates a newer token issued by a
    // later request: the user can retry through the same serialized
    // path. The public response stays identical to the
    // anti-enumeration contract.
    try {
      await this.emailService.sendPasswordResetEmail(
        user.email,
        user.firstName,
        resetToken,
      );
    } catch {
      // Sanitized operational diagnostics only: never the token,
      // recipient address or provider details.
      this.logger.error('password_reset_email_delivery_failed');
    }

    return {
      message:
        'If an account exists with this email, password reset instructions have been sent.',
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = createHash('sha256').update(dto.token).digest('hex');

    // Atomically consume the reset token, update the password, invalidate
    // other outstanding tokens, and revoke existing refresh sessions.
    // The conditional update on `usedAt: null` ensures two concurrent reset
    // requests cannot both consume the same token.
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      // Conditionally consume the token: only succeeds if it is still unused
      // and unexpired. This prevents concurrent requests from both consuming
      // the same token.
      const consumed = await tx.passwordResetToken.updateMany({
        where: {
          tokenHash,
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { usedAt: now },
      });

      if (consumed.count === 0) {
        throw new BadRequestException('Invalid or expired reset token');
      }

      const resetToken = await tx.passwordResetToken.findFirst({
        where: { tokenHash },
        select: { userId: true },
      });

      const user = await tx.user.findUnique({
        where: { id: resetToken?.userId ?? '' },
      });

      if (!user) {
        throw new BadRequestException('Invalid or expired reset token');
      }

      // Password must not equal email
      if (dto.newPassword === user.email) {
        throw new BadRequestException('Password cannot be the same as email');
      }

      const passwordHash = await this.hashService.hash(dto.newPassword);

      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash },
      });

      await tx.passwordResetToken.updateMany({
        where: {
          userId: user.id,
          usedAt: null,
        },
        data: { usedAt: now },
      });

      await tx.refreshTokenSession.updateMany({
        where: {
          userId: user.id,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });
    });

    return {
      message: 'Password successfully reset. Please log in with your new password.',
    };
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // OAuth-only accounts have no password and cannot change it via this flow
    if (!user.passwordHash) {
      throw new UnauthorizedException(
        'Current password is incorrect',
      );
    }

    // Validate account eligibility
    if (
      user.status === 'LOCKED' ||
      user.status === 'DISABLED' ||
      (user.lockedUntil && user.lockedUntil > new Date())
    ) {
      throw new UnauthorizedException('Account is inactive');
    }

    // Verify current password
    const isPasswordValid = await this.hashService.compare(
      currentPassword,
      user.passwordHash,
    );

    if (!isPasswordValid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    // New password must not equal current password
    if (newPassword === currentPassword) {
      throw new BadRequestException(
        'New password must be different from current password',
      );
    }

    // New password must not equal email
    if (newPassword === user.email) {
      throw new BadRequestException('Password cannot be the same as email');
    }

    const passwordHash = await this.hashService.hash(newPassword);
    const now = new Date();

    // Atomically update the password (conditionally based on the previously
    // validated hash), invalidate outstanding reset tokens, and revoke all
    // existing refresh sessions in the same transaction so a revocation
    // failure rolls back the password change.
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.updateMany({
        where: {
          id: userId,
          passwordHash: user.passwordHash,
        },
        data: { passwordHash },
      });

      if (updated.count === 0) {
        throw new UnauthorizedException('Current password is incorrect');
      }

      await tx.passwordResetToken.updateMany({
        where: {
          userId,
          usedAt: null,
        },
        data: { usedAt: now },
      });

      await tx.refreshTokenSession.updateMany({
        where: {
          userId,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });
    });

    return {
      message: 'Password successfully changed. Please log in again on all devices.',
    };
  }
}
