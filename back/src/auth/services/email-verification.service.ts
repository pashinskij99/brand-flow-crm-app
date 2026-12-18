import {
  Injectable,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { EmailService } from '../email.service.js';
import { randomBytes, createHash } from 'node:crypto';

const VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 1 day
const RESEND_RATE_LIMIT_MS = 3 * 60 * 1000; // 3 minutes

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

  async resendVerification(email: string) {
    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    // Avoid account enumeration: return a generic response when the user
    // does not exist.
    if (!user) {
      return { message: 'Verification email sent' };
    }

    if (user.emailVerifiedAt) {
      throw new BadRequestException('Email is already verified');
    }

    // Cannot resend for administratively locked or disabled accounts
    if (user.status === 'LOCKED' || user.status === 'DISABLED') {
      throw new BadRequestException('Account is inactive');
    }

    const now = new Date();

    // Generate the token once so the hash stored in the database matches
    // the plaintext token sent in the email.
    const { token, tokenHash, expiresAt } = this.generateVerificationToken();

    // Atomic check-and-update within a transaction to make cooldown
    // enforcement safe against concurrent requests.
    const updatedUser = await this.prisma.$transaction(async (tx) => {
      const currentUser = await tx.user.findUnique({
        where: { id: user.id },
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
          RESEND_RATE_LIMIT_MS
      ) {
        throw new BadRequestException(
          'Verification email was recently sent. Please wait before requesting a new one.',
        );
      }

      return tx.user.update({
        where: { id: user.id },
        data: {
          verificationToken: tokenHash,
          verificationTokenExpiresAt: expiresAt,
          verificationTokenSentAt: now,
        },
      });
    });

    if (!updatedUser) {
      return { message: 'Verification email sent' };
    }

    // Send email outside of the database transaction.
    await this.emailService.sendVerificationEmail(
      updatedUser.email,
      updatedUser.firstName,
      token,
    );

    return { message: 'Verification email sent' };
  }

  prepareVerificationData() {
    return this.generateVerificationToken();
  }
}
