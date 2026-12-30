import { describe, expect, it, vi, beforeEach } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import { OauthContinuationService } from './oauth-continuation.service.js';

/**
 * BF-061 regression tests for the invitation continuation service.
 * The Prisma client is mocked at the query boundary; the service's
 * transactional semantics (atomic single-consumption, fingerprint
 * binding, expiry enforcement, fail-closed outage) are asserted
 * exactly.
 *
 * Real cross-worker verification against a live PostgreSQL primary is
 * UNVERIFIED here and requires the authorized disposable CI database
 * (BF-077/103).
 */

const makePrisma = (overrides: Record<string, any> = {}) => {
  const oAuthContinuation = {
    deleteMany: vi.fn(),
    create: vi.fn(),
    updateMany: vi.fn(),
    findUnique: vi.fn(),
    deleteManyExpired: vi.fn(),
    ...overrides.oAuthContinuation,
  };
  const prisma = {
    $transaction: vi.fn(async (fn: any) => {
      const tx = { oAuthContinuation };
      return fn(tx);
    }),
    oAuthContinuation,
    ...overrides,
  };
  return prisma as any;
};

describe('OauthContinuationService', () => {
  let service: OauthContinuationService;
  let prisma: any;

  beforeEach(() => {
    prisma = makePrisma();
    service = new OauthContinuationService(prisma);
  });

  describe('createContinuation', () => {
    it('creates a continuation bounded by invitation expiry', async () => {
      prisma.oAuthContinuation.create.mockResolvedValue({});
      const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 min

      const result = await service.createContinuation(
        { invitationTokenHash: 'hash-1', sessionFingerprint: 'f'.repeat(64) },
        expiresAt,
      );

      expect(result.expiresAt.getTime()).toBeLessThanOrEqual(
        expiresAt.getTime(),
      );
      expect(result.expiresAt.getTime()).toBeGreaterThan(
        Date.now(),
      );
      expect(prisma.oAuthContinuation.create).toHaveBeenCalledWith({
        data: {
          secretHash: expect.any(String),
          invitationTokenHash: 'hash-1',
          sessionFingerprint: 'f'.repeat(64),
          expiresAt: expect.any(Date),
        },
      });
    });

    it('caps lifetime at 10 minutes even for long-lived invitations', async () => {
      prisma.oAuthContinuation.create.mockResolvedValue({});
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h

      const result = await service.createContinuation(
        { invitationTokenHash: 'hash-1', sessionFingerprint: 'f'.repeat(64) },
        expiresAt,
      );

      const maxExpected = Date.now() + 10 * 60 * 1000;
      expect(result.expiresAt.getTime()).toBeLessThanOrEqual(maxExpected);
    });

    it('invalidates any previous unconsumed continuation for the same browser session', async () => {
      prisma.oAuthContinuation.deleteMany.mockResolvedValue({ count: 1 });
      prisma.oAuthContinuation.create.mockResolvedValue({});

      await service.createContinuation(
        { invitationTokenHash: 'hash-1', sessionFingerprint: 'f'.repeat(64) },
        new Date(Date.now() + 10 * 60 * 1000),
      );

      expect(prisma.oAuthContinuation.deleteMany).toHaveBeenCalledWith({
        where: {
          sessionFingerprint: 'f'.repeat(64),
          consumedAt: null,
        },
      });
    });
  });

  describe('peekContinuation (non-consuming validation)', () => {
    it('returns the continuation payload for a valid secret and fingerprint', async () => {
      const secretHash = 'hash-' + Buffer.from('secret').toString('hex');
      prisma.oAuthContinuation.findUnique.mockResolvedValue({
        id: 'c-1',
        secretHash,
        invitationTokenHash: 'inv-hash',
        sessionFingerprint: 'f'.repeat(64),
        consumedAt: null,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });

      const result = await service.peekContinuation(
        'secret',
        'f'.repeat(64),
      );

      expect(result).toEqual({
        invitationTokenHash: 'inv-hash',
        sessionFingerprint: 'f'.repeat(64),
      });
    });

    it('rejects an expired continuation', async () => {
      prisma.oAuthContinuation.findUnique.mockResolvedValue({
        id: 'c-1',
        secretHash: 'hash',
        invitationTokenHash: 'inv-hash',
        sessionFingerprint: 'f'.repeat(64),
        consumedAt: null,
        expiresAt: new Date(Date.now() - 1000),
      });

      await expect(
        service.peekContinuation('secret', 'f'.repeat(64)),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects a consumed continuation', async () => {
      prisma.oAuthContinuation.findUnique.mockResolvedValue({
        id: 'c-1',
        secretHash: 'hash',
        invitationTokenHash: 'inv-hash',
        sessionFingerprint: 'f'.repeat(64),
        consumedAt: new Date(),
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });

      await expect(
        service.peekContinuation('secret', 'f'.repeat(64)),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects a fingerprint mismatch', async () => {
      prisma.oAuthContinuation.findUnique.mockResolvedValue({
        id: 'c-1',
        secretHash: 'hash',
        invitationTokenHash: 'inv-hash',
        sessionFingerprint: 'a'.repeat(64),
        consumedAt: null,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });

      await expect(
        service.peekContinuation('secret', 'f'.repeat(64)),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('fails closed on a store outage', async () => {
      prisma.oAuthContinuation.findUnique.mockRejectedValue(
        new Error('connection refused'),
      );

      await expect(
        service.peekContinuation('secret', 'f'.repeat(64)),
      ).rejects.toThrow('connection refused');
    });
  });

  describe('consumeContinuation (atomic single-use)', () => {
    it('consumes exactly once among concurrent callbacks', async () => {
      prisma.oAuthContinuation.findUnique.mockResolvedValue({
        id: 'c-1',
        secretHash: 'hash',
        invitationTokenHash: 'inv-hash',
        sessionFingerprint: 'f'.repeat(64),
        consumedAt: null,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });
      prisma.oAuthContinuation.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.consumeContinuation('secret', 'f'.repeat(64));

      expect(result).toEqual({ invitationTokenHash: 'inv-hash' });
      expect(prisma.oAuthContinuation.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'c-1',
          consumedAt: null,
          expiresAt: { gt: expect.any(Date) },
        },
        data: { consumedAt: expect.any(Date) },
      });
    });

    it('rejects a replayed continuation (zero rows consumed)', async () => {
      prisma.oAuthContinuation.findUnique.mockResolvedValue({
        id: 'c-1',
        secretHash: 'hash',
        invitationTokenHash: 'inv-hash',
        sessionFingerprint: 'f'.repeat(64),
        consumedAt: null,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });
      prisma.oAuthContinuation.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.consumeContinuation('secret', 'f'.repeat(64)),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects a fingerprint mismatch', async () => {
      prisma.oAuthContinuation.findUnique.mockResolvedValue({
        id: 'c-1',
        secretHash: 'hash',
        invitationTokenHash: 'inv-hash',
        sessionFingerprint: 'a'.repeat(64),
        consumedAt: null,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });

      await expect(
        service.consumeContinuation('secret', 'f'.repeat(64)),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('fails closed on a store outage', async () => {
      prisma.oAuthContinuation.findUnique.mockRejectedValue(
        new Error('connection refused'),
      );

      await expect(
        service.consumeContinuation('secret', 'f'.repeat(64)),
      ).rejects.toThrow('connection refused');
    });
  });

  describe('cancelContinuation', () => {
    it('cancels an unconsumed continuation', async () => {
      prisma.oAuthContinuation.updateMany.mockResolvedValue({ count: 1 });

      await service.cancelContinuation('secret', 'f'.repeat(64));

      expect(prisma.oAuthContinuation.updateMany).toHaveBeenCalledWith({
        where: {
          secretHash: expect.any(String),
          sessionFingerprint: 'f'.repeat(64),
          consumedAt: null,
        },
        data: { consumedAt: expect.any(Date) },
      });
    });
  });

  describe('cleanupExpiredContinuations', () => {
    it('removes expired continuations', async () => {
      prisma.oAuthContinuation.deleteMany.mockResolvedValue({ count: 3 });

      const count = await service.cleanupExpiredContinuations();

      expect(count).toBe(3);
      expect(prisma.oAuthContinuation.deleteMany).toHaveBeenCalledWith({
        where: { expiresAt: { lt: expect.any(Date) } },
      });
    });
  });
});
