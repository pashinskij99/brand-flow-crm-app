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
      await this.incrementFailedAttempts(user.id);
      return null;
    }

    await this.resetFailedAttempts(user.id);

    // Recheck eligibility from committed state before issuing a session:
    // a concurrent failure may have locked the account between the
    // initial read and this point. The returned user object still
    // reflects the pre-reset snapshot for the caller's projection.
    const fresh = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { status: true, lockedUntil: true },
    });
    if (
      !fresh ||
      fresh.status === 'LOCKED' ||
      fresh.status === 'DISABLED' ||
      (fresh.lockedUntil && fresh.lockedUntil > new Date())
    ) {
      return null;
    }

    return user;
  }

  /**
   * Database-safe failed-attempt transition. The counter is incremented
   * atomically by the database (never from the stale in-memory read),
   * so concurrent failures cannot overwrite each other's increments.
   * The lock deadline is then set conditionally against the committed
   * count: only the request whose increment reaches the threshold sets
   * the lock, and a request that observes an already-locked account
   * never extends or clears it.
   */
  private async incrementFailedAttempts(userId: string): Promise<void> {
    const updated = await this.prisma.user.updateMany({
      where: { id: userId },
      data: { failedLoginAttempts: { increment: 1 } },
    });

    if (updated.count === 0) {
      return;
    }

    // Read the committed counter and set the lock deadline only when
    // the threshold is met. The conditional updateMany guarantees at
    // most one request sets the deadline for a given threshold
    // crossing, and never touches an already-locked account.
    const current = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { failedLoginAttempts: true, lockedUntil: true },
    });

    if (
      current &&
      current.failedLoginAttempts >= MAX_FAILED_LOGIN_ATTEMPTS &&
      (!current.lockedUntil || current.lockedUntil <= new Date())
    ) {
      await this.prisma.user.updateMany({
        where: {
          id: userId,
          lockedUntil: null,
        },
        data: { lockedUntil: new Date(Date.now() + LOCKOUT_DURATION_MS) },
      });
    }
  }

  /**
   * Successful-login reset. The conditional updateMany only clears a
   * lock that has already expired or was never set, so a concurrent
   * failure that just locked the account can never be overwritten by
   * this reset.
   */
  private async resetFailedAttempts(userId: string): Promise<void> {
    await this.prisma.user.updateMany({
      where: {
        id: userId,
        OR: [
          { lockedUntil: null },
          { lockedUntil: { lte: new Date() } },
        ],
      },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
  }
}
