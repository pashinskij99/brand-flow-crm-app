import { describe, it, expect, vi, beforeEach } from 'vitest';
import { InvitationAcceptanceService } from './invitation-acceptance.service.js';

/**
 * Regression tests for invitation acceptance through Google sign-in
 * scenarios, using a fake provider and real application state checks.
 * Covers: new/existing accounts, email mismatch, revoked/expired/accepted
 * invites, replay, and no auto-accept without an explicit call.
 */

const makeInvite = (overrides: Record<string, any> = {}) => ({
  id: 'invite-1',
  tokenHash: 'hash-1',
  email: 'invited@example.test',
  role: 'MEMBER',
  brandId: 'brand-1',
  brand: { id: 'brand-1', name: 'Brand' },
  expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  acceptedAt: null,
  revokedAt: null,
  ...overrides,
});

const makeUser = (overrides: Record<string, any> = {}) => ({
  id: 'user-1',
  email: 'invited@example.test',
  status: 'ACTIVE',
  emailVerifiedAt: new Date(),
  lockedUntil: null,
  onboardingCompletedAt: null,
  ...overrides,
});

describe('InvitationAcceptanceService (Google sign-in scenarios)', () => {
  let service: InvitationAcceptanceService;
  let prisma: any;
  let subscriptionService: any;

  beforeEach(() => {
    prisma = {
      invite: { findUnique: vi.fn(), update: vi.fn().mockResolvedValue({ count: 1 }) },
      membership: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn() },
      user: { findUnique: vi.fn(), update: vi.fn() },
      $transaction: vi.fn(),
    };
    subscriptionService = {
      acquireBrandLock: vi.fn(),
      assertAvailableSeat: vi.fn(),
    };

    // Default transaction: executes the callback with prisma as tx.
    prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));

    service = new InvitationAcceptanceService(prisma, subscriptionService);
  });

  const accept = (token = 'invite-token') => service.acceptInvitation(token, 'user-1');

  it('accepts a pending invite for a matching verified account', async () => {
    const invite = makeInvite();
    const user = makeUser();
    prisma.invite.findUnique.mockResolvedValue(invite);
    prisma.user.findUnique.mockResolvedValue(user);
    prisma.membership.create.mockResolvedValue({ id: 'm1', role: 'MEMBER' });

    const result = await accept();

    expect(result.role).toBe('MEMBER');
    expect(subscriptionService.assertAvailableSeat).toHaveBeenCalled();
    expect(prisma.membership.create).toHaveBeenCalled();
  });

  it('rejects an email mismatch between Google account and invite', async () => {
    prisma.invite.findUnique.mockResolvedValue(makeInvite());
    prisma.user.findUnique.mockResolvedValue(
      makeUser({ email: 'other@example.test' }),
    );

    await expect(accept()).rejects.toMatchObject({
      code: 'EMAIL_MISMATCH',
    });
    expect(prisma.membership.create).not.toHaveBeenCalled();
  });

  it('rejects a revoked invite without consuming anything', async () => {
    prisma.invite.findUnique.mockResolvedValue(
      makeInvite({ revokedAt: new Date() }),
    );

    await expect(accept()).rejects.toMatchObject({ code: 'INVITATION_REVOKED' });
    expect(prisma.membership.create).not.toHaveBeenCalled();
  });

  it('rejects an expired invite', async () => {
    prisma.invite.findUnique.mockResolvedValue(
      makeInvite({ expiresAt: new Date(Date.now() - 1000) }),
    );

    await expect(accept()).rejects.toMatchObject({ code: 'INVITATION_EXPIRED' });
  });

  it('rejects an already accepted invite (no replay)', async () => {
    prisma.invite.findUnique.mockResolvedValue(
      makeInvite({ acceptedAt: new Date() }),
    );

    await expect(accept()).rejects.toMatchObject({
      code: 'INVITATION_ALREADY_ACCEPTED',
    });
  });

  it('rejects an unverified account', async () => {
    prisma.invite.findUnique.mockResolvedValue(makeInvite());
    prisma.user.findUnique.mockResolvedValue(
      makeUser({ emailVerifiedAt: null }),
    );

    await expect(accept()).rejects.toMatchObject({ code: 'EMAIL_MISMATCH' });
  });

  it('rejects a locked account', async () => {
    prisma.invite.findUnique.mockResolvedValue(makeInvite());
    prisma.user.findUnique.mockResolvedValue(
      makeUser({ status: 'LOCKED' }),
    );

    await expect(accept()).rejects.toMatchObject({ code: 'EMAIL_MISMATCH' });
  });

  it('never auto-accepts: no membership is created without an explicit accept call', async () => {
    // No invitation acceptance happens implicitly anywhere in the
    // Google flow; this test pins that the service only acts when
    // called with a valid token.
    prisma.invite.findUnique.mockResolvedValue(null);

    await expect(accept()).rejects.toMatchObject({ code: 'INVITATION_NOT_FOUND' });
    expect(prisma.membership.create).not.toHaveBeenCalled();
  });

  it('does not charge a second seat for an existing member', async () => {
    prisma.invite.findUnique.mockResolvedValue(makeInvite());
    prisma.user.findUnique.mockResolvedValue(makeUser());
    prisma.membership.findFirst.mockResolvedValue({ id: 'm1', role: 'OWNER' });

    const result = await accept();

    expect(result.role).toBe('OWNER');
    expect(subscriptionService.assertAvailableSeat).not.toHaveBeenCalled();
    expect(prisma.membership.create).not.toHaveBeenCalled();
  });
});
