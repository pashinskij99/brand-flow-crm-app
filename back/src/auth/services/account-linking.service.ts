import {
  Injectable,
  Logger,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';

const INTENT_TTL_MS = 10 * 60 * 1000; // 10 minutes

export interface LinkingIntentPayload {
  userId: string;
  provider: string;
  providerAccountId: string;
  sessionFingerprint: string;
}

export interface ConsumedIntent {
  userId: string;
  provider: string;
  providerAccountId: string;
}

function hashSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

function secretsMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

@Injectable()
export class AccountLinkingService {
  private readonly logger = new Logger(AccountLinkingService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Creates a fresh single-use linking intent. Any previous unconsumed intent
   * for the same (provider, providerAccountId, userId) is invalidated first
   * so at most one outstanding intent exists per identity/user pair.
   * Returns the plaintext secret exactly once; only its hash is persisted.
   */
  async createIntent(
    payload: LinkingIntentPayload,
  ): Promise<{ secret: string; expiresAt: Date }> {
    const secret = randomBytes(32).toString('hex');
    const secretHash = hashSecret(secret);
    const expiresAt = new Date(Date.now() + INTENT_TTL_MS);

    await this.prisma.$transaction(async (tx) => {
      // Remove any previous intent rows for the same identity/user pair so at
      // most one outstanding intent exists and a fresh intent can be created
      // after a consumed or expired one.
      await tx.accountLinkingIntent.deleteMany({
        where: {
          provider: payload.provider,
          providerAccountId: payload.providerAccountId,
          userId: payload.userId,
        },
      });

      await tx.accountLinkingIntent.create({
        data: {
          secretHash,
          userId: payload.userId,
          provider: payload.provider,
          providerAccountId: payload.providerAccountId,
          sessionFingerprint: payload.sessionFingerprint,
          expiresAt,
        },
      });
    });

    return { secret, expiresAt };
  }

  /**
   * Validates an intent secret against the expected browser session without
   * consuming it. Throws a safe error on any mismatch. Used to render the
   * password confirmation page.
   */
  async peekIntent(
    secret: string,
    sessionFingerprint: string,
  ): Promise<LinkingIntentPayload> {
    const intent = await this.findActiveIntent(secret);
    this.assertSessionMatches(intent, sessionFingerprint);
    return {
      userId: intent.userId,
      provider: intent.provider,
      providerAccountId: intent.providerAccountId,
      sessionFingerprint: intent.sessionFingerprint,
    };
  }

  /**
   * Atomically consumes the intent and creates the OAuthAccount link.
   * The conditional update on consumedAt/expiresAt guarantees exactly one
   * winner among concurrent confirmations (replay protection).
   */
  async consumeIntentAndLink(
    secret: string,
    sessionFingerprint: string,
  ): Promise<ConsumedIntent> {
    const intent = await this.findActiveIntent(secret);
    this.assertSessionMatches(intent, sessionFingerprint);

    return this.prisma.$transaction(async (tx) => {
      // Conditional consumption: only succeeds if still unconsumed and
      // unexpired. Concurrent requests cannot both win.
      const consumed = await tx.accountLinkingIntent.updateMany({
        where: {
          id: intent.id,
          consumedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { consumedAt: new Date() },
      });

      if (consumed.count === 0) {
        throw new UnauthorizedException('Linking intent is no longer valid');
      }

      // Re-check that the Google identity is not already linked to any user.
      const existing = await tx.oAuthAccount.findUnique({
        where: {
          provider_providerAccountId: {
            provider: intent.provider,
            providerAccountId: intent.providerAccountId,
          },
        },
        select: { userId: true },
      });

      if (existing && existing.userId !== intent.userId) {
        throw new ConflictException(
          'This Google account is already linked to another user',
        );
      }

      if (existing && existing.userId === intent.userId) {
        // Already linked to this user; treat as success (idempotent).
        return {
          userId: intent.userId,
          provider: intent.provider,
          providerAccountId: intent.providerAccountId,
        };
      }

      await tx.oAuthAccount.create({
        data: {
          userId: intent.userId,
          provider: intent.provider,
          providerAccountId: intent.providerAccountId,
        },
      });

      return {
        userId: intent.userId,
        provider: intent.provider,
        providerAccountId: intent.providerAccountId,
      };
    });
  }

  /** Explicit cancellation by the originating browser session. */
  async cancelIntent(
    secret: string,
    sessionFingerprint: string,
  ): Promise<void> {
    const secretHash = hashSecret(secret);
    await this.prisma.accountLinkingIntent.updateMany({
      where: {
        secretHash,
        sessionFingerprint,
        consumedAt: null,
      },
      data: { consumedAt: new Date() },
    });
  }

  /** Removes expired intents; safe to call opportunistically. */
  async cleanupExpiredIntents(): Promise<number> {
    const removed = await this.prisma.accountLinkingIntent.deleteMany({
      where: {
        expiresAt: { lt: new Date() },
      },
    });
    return removed.count;
  }

  private async findActiveIntent(secret: string) {
    const secretHash = hashSecret(secret);
    const intent = await this.prisma.accountLinkingIntent.findUnique({
      where: { secretHash },
    });

    if (!intent || intent.consumedAt || intent.expiresAt <= new Date()) {
      throw new UnauthorizedException('Linking intent is invalid or expired');
    }

    return intent;
  }

  private assertSessionMatches(
    intent: { sessionFingerprint: string },
    sessionFingerprint: string,
  ): void {
    if (!secretsMatch(intent.sessionFingerprint, sessionFingerprint)) {
      throw new UnauthorizedException('Linking intent session mismatch');
    }
  }
}
