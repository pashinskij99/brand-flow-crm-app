import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { HashService } from '../hash.service.js';
import { ValidatedUser } from '../auth.types.js';

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

@Injectable()
export class CredentialsService {
  private readonly logger = new Logger(CredentialsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly hashService: HashService,
  ) {}

  async validateCredentials(
    email: string,
    password: string,
  ): Promise<ValidatedUser | null> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        status: true,
        emailVerifiedAt: true,
        lockedUntil: true,
        failedLoginAttempts: true,
        passwordHash: true,
        memberships: {
          select: {
            role: true,
            brandId: true,
          },
        },
      },
    });

    if (!user) {
      return null;
    }

    // OAuth-only accounts have no password hash and cannot log in with a password
    if (!user.passwordHash) {
      return null;
    }

    // Check temporary lockout
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      return null;
    }

    // Check administrative lockout / disabled
    if (user.status === 'LOCKED' || user.status === 'DISABLED') {
      return null;
    }

    const isPasswordValid = await this.hashService.compare(
      password,
      user.passwordHash,
    );

    if (!isPasswordValid) {
      await this.incrementFailedAttempts(user);
      return null;
    }

    await this.resetFailedAttempts(user.id);

    return user;
  }

  private async incrementFailedAttempts(user: ValidatedUser): Promise<void> {
    const nextAttempts = user.failedLoginAttempts + 1;
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: nextAttempts,
        lockedUntil:
          nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS
            ? new Date(Date.now() + LOCKOUT_DURATION_MS)
            : user.lockedUntil,
      },
    });
  }

  private async resetFailedAttempts(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
  }
}
