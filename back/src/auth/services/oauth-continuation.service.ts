import {
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';

const CONTINUATION_TTL_MS = 10 * 60 * 1000; // 10 minutes, never exceeding invitation expiry

export interface ContinuationPayload {
  invitationTokenHash: string;
  sessionFingerprint: string;
}

export interface ConsumedContinuation {
  invitationTokenHash: string;
}

function hashSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

function secretsMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

/**
 * BF-061: short-lived, single-use, browser-bound continuation binding a
 * pending invitation to a specific OAuth attempt. Mirrors the proven
 * AccountLinkingIntent pattern: the opaque secret is only ever stored as
 * a SHA-256 hash; the plaintext travels solely in a short-lived HttpOnly
 * cookie. The invitation is referenced only by its stored digest
 * (tokenHash) — the raw email-link token is never persisted here.
 */
@Injectable()
export class OauthContinuationService {
  private readonly logger = new Logger(OauthContinuationService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Creates a fresh single-use continuation for a pending invitation.
   * Any previous unconsumed continuation for the same invitation is
   * invalidated first so at most one outstanding continuation exists.
   * The absolute lifetime is bounded by both the 10-minute OAuth window
   * and the invitation's own expiry.
   */
  async createContinuation(
    payload: ContinuationPayload,
    invitationExpiresAt: Date,
  ): Promise<{ secret: string; expiresAt: Date }> {
    const secret = randomBytes(32).toString('hex');
    const secretHash = hashSecret(secret);

    const now = Date.now();
    const maxTtl = invitationExpiresAt.getTime() - now;
    const ttl = Math.min(CONTINUATION_TTL_MS, Math.max(0, maxTtl));
    const expiresAt = new Date(now + ttl);

    await this.prisma.$transaction(async (tx) => {
      // Remove any previous continuation rows for the same browser
      // session so at most one outstanding continuation exists.
      await tx.oAuthContinuation.deleteMany({
        where: {
          sessionFingerprint: payload.sessionFingerprint,
          consumedAt: null,
        },
      });

      await tx.oAuthContinuation.create({
        data: {
          secretHash,
          invitationTokenHash: payload.invitationTokenHash,
          sessionFingerprint: payload.sessionFingerprint,
          expiresAt,
        },
      });
    });

    return { secret, expiresAt };
  }

  /**
   * Validates a continuation secret against the expected browser
   * fingerprint without consuming it. Used to render the review page.
   */
  async peekContinuation(
    secret: string,
    sessionFingerprint: string,
  ): Promise<ContinuationPayload> {
    const continuation = await this.findActiveContinuation(secret);
    this.assertFingerprintMatches(continuation, sessionFingerprint);
    return {
      invitationTokenHash: continuation.invitationTokenHash,
      sessionFingerprint: continuation.sessionFingerprint,
    };
  }

  /**
   * Atomically consumes the continuation and returns the invitation
   * digest. The conditional updateMany on consumedAt/expiresAt
   * guarantees exactly one winner among concurrent callbacks (replay
   * protection).
   */
  async consumeContinuation(
    secret: string,
    sessionFingerprint: string,
  ): Promise<ConsumedContinuation> {
    const continuation = await this.findActiveContinuation(secret);
    this.assertFingerprintMatches(continuation, sessionFingerprint);

    const consumed = await this.prisma.oAuthContinuation.updateMany({
      where: {
        id: continuation.id,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { consumedAt: new Date() },
    });

    if (consumed.count === 0) {
      throw new UnauthorizedException(
        'Invitation continuation is no longer valid',
      );
    }

    return {
      invitationTokenHash: continuation.invitationTokenHash,
    };
  }

  /** Explicit cancellation by the originating browser session. */
  async cancelContinuation(
    secret: string,
    sessionFingerprint: string,
  ): Promise<void> {
    const secretHash = hashSecret(secret);
    await this.prisma.oAuthContinuation.updateMany({
      where: {
        secretHash,
        sessionFingerprint,
        consumedAt: null,
      },
      data: { consumedAt: new Date() },
    });
  }

  /** Removes expired continuations; safe to call opportunistically. */
  async cleanupExpiredContinuations(): Promise<number> {
    const removed = await this.prisma.oAuthContinuation.deleteMany({
      where: {
        expiresAt: { lt: new Date() },
      },
    });
    return removed.count;
  }

  private async findActiveContinuation(secret: string) {
    const secretHash = hashSecret(secret);
    const continuation = await this.prisma.oAuthContinuation.findUnique({
      where: { secretHash },
    });

    if (
      !continuation ||
      continuation.consumedAt ||
      continuation.expiresAt <= new Date()
    ) {
      throw new UnauthorizedException(
        'Invitation continuation is invalid or expired',
      );
    }

    return continuation;
  }

  private assertFingerprintMatches(
    continuation: { sessionFingerprint: string },
    sessionFingerprint: string,
  ): void {
    if (
      !secretsMatch(continuation.sessionFingerprint, sessionFingerprint)
    ) {
      throw new UnauthorizedException(
        'Invitation continuation session mismatch',
      );
    }
  }
}
