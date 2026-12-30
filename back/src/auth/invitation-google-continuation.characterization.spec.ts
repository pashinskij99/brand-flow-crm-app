import { describe, expect, it, vi } from 'vitest';
import { AuthController } from './auth.controller.js';
import { AccountLinkingService } from './services/account-linking.service.js';
import { OauthContinuationService } from './services/oauth-continuation.service.js';
import { InvitationService } from './services/invitation.service.js';
import { InvitationAcceptanceService } from './services/invitation-acceptance.service.js';
import { hashInviteToken } from './services/invite-token.util.js';
import { PrismaService } from '../database/prisma.service.js';
import { ConfigService } from '@nestjs/config';
import { HashService } from './hash.service.js';
import { EmailService } from './email.service.js';
import { SubscriptionService } from './services/subscription.service.js';
import { UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';
import type { Request, Response } from 'express';

/**
 * BF-058/BF-061 characterization tests. These pin the CURRENT behavior
 * that the (not yet approved) invitation continuation contract will
 * change. They are safe unit tests: no database, no provider calls, no
 * real environment. If the contract is approved and implemented, these
 * tests must be updated to the new contract — they are the "before"
 * evidence for that review.
 */

const syntheticConfig = {
  INVITE_TOKEN_TTL_MINUTES: '10080',
};

function makeInvite(overrides: Record<string, unknown> = {}) {
  return {
    id: 'invite-1',
    email: 'invitee@example.test',
    brandId: 'brand-1',
    brand: { id: 'brand-1', name: 'Fixture brand' },
    role: 'MEMBER',
    tokenHash: hashInviteToken('fixture-invite-token'),
    invitedById: 'owner-1',
    acceptedById: null,
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    acceptedAt: null,
    revokedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe('BF-058/BF-061 characterization: Google callback carries no invitation reference', () => {
  it('a successful Google callback redirects to the generic auth callback with no invitation query', async () => {
    const authService = {
      googleLogin: vi.fn().mockResolvedValue({
        tokens: { accessToken: 'a', refreshToken: 'r' },
        user: { id: 'u1', email: 'invitee@example.test' },
      }),
      findUserByEmailForLinking: vi.fn(),
      issueSessionForUser: vi.fn(),
    } as unknown as AuthService;
    const usersService = {} as UsersService;
    const accountLinkingService = {
      createIntent: vi.fn(),
    } as unknown as AccountLinkingService;

    const controller = new AuthController(
      authService,
      usersService,
      accountLinkingService,
      {
        createContinuation: vi.fn(),
        peekContinuation: vi.fn(),
        consumeContinuation: vi.fn(),
        cancelContinuation: vi.fn(),
        cleanupExpiredContinuations: vi.fn(),
      } as unknown as OauthContinuationService,
      new ConfigService({
        JWT_ACCESS_EXPIRES_IN: '15m',
        JWT_REFRESH_EXPIRES_IN: '7d',
      }),
    );

    const redirect = vi.fn();
    const cookie = vi.fn();
    const res = { redirect, cookie } as unknown as Response;
    const req = { cookies: {} } as unknown as Request;

    await controller.googleAuthCallback(req, res);

    expect((authService.googleLogin as ReturnType<typeof vi.fn>).mock.calls)
      .toHaveLength(1);
    expect(redirect).toHaveBeenCalledTimes(1);
    const target = String(redirect.mock.calls[0][0]);
    expect(target).not.toMatch(/invite|token/i);
    expect(target).toBe(`${process.env.FRONTEND_URL}/auth/callback`);
  });

  it('the linking intent payload stores no invitation reference', async () => {
    const created: unknown[] = [];
    const prisma = {
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<void>) =>
        fn({
          accountLinkingIntent: {
            deleteMany: vi.fn(),
            create: vi.fn(async ({ data }: { data: unknown }) => {
              created.push(data);
              return data;
            }),
          },
        }),
      ),
    } as unknown as PrismaService;
    const service = new AccountLinkingService(prisma);

    const { secret } = await service.createIntent({
      userId: 'u1',
      provider: 'GOOGLE',
      providerAccountId: 'g1',
      sessionFingerprint: 'f'.repeat(64),
    });

    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    expect(created).toHaveLength(1);
    const payload = created[0] as Record<string, unknown>;
    expect(Object.keys(payload)).not.toContain('invitationId');
    expect(Object.keys(payload)).not.toContain('tokenHash');
    expect(JSON.stringify(payload)).not.toContain('fixture-invite-token');
  });
});

describe('BF-058/BF-061 characterization: invitation resolution requires the raw token', () => {
  it('preview resolves the invitation only from the raw token hash', async () => {
    const invite = makeInvite();
    const findUnique = vi.fn().mockResolvedValue(invite);
    const prisma = {
      invite: {
        findUnique,
      },
      membership: { findFirst: vi.fn() },
      user: { findUnique: vi.fn() },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<void>) =>
        fn({}),
      ),
    } as unknown as PrismaService;
    const subscriptionService = {
      acquireBrandLock: vi.fn(),
      assertAvailableSeat: vi.fn(),
    } as unknown as SubscriptionService;
    const service = new InvitationService(
      prisma,
      new ConfigService(syntheticConfig),
      {} as HashService,
      {} as EmailService,
      subscriptionService,
    );

    const preview = await service.previewInvitation(
      'fixture-invite-token',
      null,
    );

    // The only lookup key ever presented is the SHA-256 digest of the
    // raw token; the raw token itself never reaches Prisma.
    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tokenHash: hashInviteToken('fixture-invite-token') },
      }),
    );
    expect(preview.state).toBe('REGISTER_REQUIRED');
    expect(preview.email).toBe('invitee@example.test');
  });

  it('acceptance resolves the invitation only from the raw token hash', async () => {
    const invite = makeInvite();
    const findUnique = vi.fn().mockResolvedValue(invite);
    const prisma = {
      invite: { findUnique },
      membership: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'm-1', role: 'MEMBER' }),
      },
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'u1',
          email: 'invitee@example.test',
          status: 'ACTIVE',
          emailVerifiedAt: new Date(),
          lockedUntil: null,
          onboardingCompletedAt: null,
        }),
        update: vi.fn(),
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          invite: {
            findUnique,
            update: vi.fn().mockResolvedValue({ id: 'invite-1' }),
          },
          membership: {
            findFirst: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockResolvedValue({ id: 'm-1', role: 'MEMBER' }),
          },
          user: {
            findUnique: vi.fn().mockResolvedValue({
              id: 'u1',
              email: 'invitee@example.test',
              status: 'ACTIVE',
              emailVerifiedAt: new Date(),
              lockedUntil: null,
              onboardingCompletedAt: null,
            }),
            update: vi.fn(),
          },
        }),
      ),
    } as unknown as PrismaService;
    const subscriptionService = {
      acquireBrandLock: vi.fn(),
      assertAvailableSeat: vi.fn(),
    } as unknown as SubscriptionService;
    const service = new InvitationAcceptanceService(prisma, subscriptionService);

    const result = await service.acceptInvitation(
      'fixture-invite-token',
      'u1',
    );

    expect(result).toEqual({
      brandId: 'brand-1',
      membershipId: 'm-1',
      role: 'MEMBER',
    });
    // Every invitation lookup used the digest, never the raw token.
    for (const call of findUnique.mock.calls) {
      const where = (call[0] as { where: Record<string, unknown> }).where;
      expect(Object.values(where)).not.toContain('fixture-invite-token');
    }
  });

  it('a resent invitation (rotated hash) is no longer reachable by the old raw token', async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    const prisma = {
      invite: {
        findUnique,
      },
      membership: { findFirst: vi.fn() },
      user: { findUnique: vi.fn() },
      $transaction: vi.fn(),
    } as unknown as PrismaService;
    const subscriptionService = {} as unknown as SubscriptionService;
    const service = new InvitationService(
      prisma,
      new ConfigService(syntheticConfig),
      {} as HashService,
      {} as EmailService,
      subscriptionService,
    );

    const preview = await service.previewInvitation('fixture-invite-token', null);

    expect(preview.state).toBe('INVALID');
    expect(findUnique).toHaveBeenCalledWith({
      where: { tokenHash: hashInviteToken('fixture-invite-token') },
      include: { brand: { select: { id: true, name: true } } },
    });
  });
});
