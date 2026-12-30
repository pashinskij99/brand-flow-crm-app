import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { InvitationAcceptanceService } from './invitation-acceptance.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import { SubscriptionService } from './subscription.service.js';
import { InvitationAcceptanceError } from '../auth.types.js';
import { hashInviteToken } from './invite-token.util.js';

const makeInvite = (overrides: Record<string, any> = {}) => ({
  id: 'invite-1',
  email: 'invitee@example.com',
  brandId: 'brand-1',
  role: 'MEMBER',
  tokenHash: hashInviteToken('accept-token'),
  invitedById: 'owner-1',
  acceptedById: null,
  expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  acceptedAt: null,
  revokedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  brand: { id: 'brand-1', name: 'Test Brand' },
  ...overrides
});

const makeUser = (overrides: Record<string, any> = {}) => ({
  id: 'user-1',
  email: 'invitee@example.com',
  status: 'ACTIVE',
  emailVerifiedAt: new Date(),
  onboardingCompletedAt: null,
  lockedUntil: null,
  ...overrides
});

describe('InvitationAcceptanceService.acceptInvitation', () => {
  let service: InvitationAcceptanceService;
  let prisma: any;
  let subscriptionService: any;

  beforeEach(async () => {
    prisma = {
      invite: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      membership: {
        findFirst: vi.fn(),
        create: vi.fn(),
      },
      user: { findUnique: vi.fn(), update: vi.fn() },
      $transaction: vi.fn(async (fn: any) => fn(prisma)),
    };
    subscriptionService = {
      acquireBrandLock: vi.fn().mockResolvedValue(undefined),
      assertAvailableSeat: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InvitationAcceptanceService,
        { provide: PrismaService, useValue: prisma },
        { provide: SubscriptionService, useValue: subscriptionService },
      ],
    }).compile();

    service = module.get<InvitationAcceptanceService>(InvitationAcceptanceService);
  });

  describe('successful acceptance', () => {
    it('creates membership and accepts invitation', async () => {
      const invite = makeInvite();
      const user = makeUser();
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.membership.findFirst.mockResolvedValue(null);
      prisma.membership.create.mockResolvedValue({
        id: 'membership-1',
        role: 'MEMBER'
      });
      prisma.invite.update.mockResolvedValue({
        id: 'invite-1',
        acceptedAt: new Date(),
        acceptedById: 'user-1'
      });

      const result = await service.acceptInvitation('accept-token', 'user-1');

      expect(result).toEqual({
        brandId: 'brand-1',
        membershipId: 'membership-1',
        role: 'MEMBER'
      });
      expect(prisma.membership.create).toHaveBeenCalledWith({
        data: {
          userId: 'user-1',
          brandId: 'brand-1',
          role: 'MEMBER',
        },
        select: { id: true, role: true }
      });
      expect(prisma.invite.update).toHaveBeenCalledWith({
        where: {
          id: 'invite-1', tokenHash: hashInviteToken('accept-token'),
          acceptedAt: null, revokedAt: null, expiresAt: { gt: expect.any(Date) },
        },
        data: {
          acceptedAt: expect.any(Date),
          acceptedById: 'user-1',
        },
        select: { id: true }
      });
    });

    it('acquires brand lock before checking seats', async () => {
      const invite = makeInvite();
      const user = makeUser();
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.membership.findFirst.mockResolvedValue(null);
      prisma.membership.create.mockResolvedValue({
        id: 'membership-1',
        role: 'MEMBER'
      });
      prisma.invite.update.mockResolvedValue({
        id: 'invite-1',
        acceptedAt: new Date(),
        acceptedById: 'user-1'
      });

      await service.acceptInvitation('accept-token', 'user-1');

      expect(subscriptionService.acquireBrandLock).toHaveBeenCalledWith(
        prisma,
        'brand-1',
      );
      expect(subscriptionService.assertAvailableSeat).toHaveBeenCalledWith(
        prisma,
        'brand-1',
      );
    });
  });

  describe('email mismatch', () => {
    it('rejects when authenticated email differs from invite email', async () => {
      const invite = makeInvite();
      const user = makeUser({ email: 'other@example.com' });
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.acceptInvitation('accept-token', 'user-1'),
      ).rejects.toMatchObject({
        code: 'EMAIL_MISMATCH'
      });
    });
  });

  describe('invalid invitations', () => {
    it('rejects invalid token', async () => {
      prisma.invite.findUnique.mockResolvedValue(null);

      await expect(
        service.acceptInvitation('invalid-token', 'user-1'),
      ).rejects.toMatchObject({
        code: 'INVITATION_NOT_FOUND'
      });
    });

    it('rejects expired invitation', async () => {
      const invite = makeInvite({ expiresAt: new Date(Date.now() - 1000) });
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);

      await expect(
        service.acceptInvitation('accept-token', 'user-1'),
      ).rejects.toMatchObject({
        code: 'INVITATION_EXPIRED'
      });
    });

    it('rejects revoked invitation', async () => {
      const invite = makeInvite({ revokedAt: new Date() });
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);

      await expect(
        service.acceptInvitation('accept-token', 'user-1'),
      ).rejects.toMatchObject({
        code: 'INVITATION_REVOKED'
      });
    });

    it('rejects already accepted invitation', async () => {
      const invite = makeInvite({ acceptedAt: new Date() });
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);

      await expect(
        service.acceptInvitation('accept-token', 'user-1'),
      ).rejects.toMatchObject({
        code: 'INVITATION_ALREADY_ACCEPTED'
      });
    });
  });

  describe('existing membership', () => {
    it('consumes the invitation while preserving an existing membership', async () => {
      prisma.invite.update.mockResolvedValue({ id: 'invite-1' });
      const invite = makeInvite();
      const user = makeUser();
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.membership.findFirst.mockResolvedValue({
        id: 'membership-existing',
        role: 'OWNER'
      });

      const result = await service.acceptInvitation('accept-token', 'user-1');

      expect(result).toEqual({
        brandId: 'brand-1',
        membershipId: 'membership-existing',
        role: 'OWNER'
      });
      expect(prisma.membership.create).not.toHaveBeenCalled();
      expect(prisma.invite.update).toHaveBeenCalledOnce();
    });
  });

  describe('user-level onboarding completion', () => {
    it('completes user onboarding without creating an additional brand', async () => {
      const invite = makeInvite();
      const user = makeUser({ onboardingCompletedAt: null });
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.membership.findFirst.mockResolvedValue(null);
      prisma.membership.create.mockResolvedValue({ id: 'membership-1', role: 'MEMBER' });
      prisma.invite.update.mockResolvedValue({ id: 'invite-1' });

      await service.acceptInvitation('accept-token', 'user-1');

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { onboardingCompletedAt: expect.any(Date) },
      });
      expect(prisma.brand).toBeUndefined();
    });

    it('does not overwrite existing onboarding progress', async () => {
      const invite = makeInvite();
      const existing = new Date('2026-01-01');
      const user = makeUser({ onboardingCompletedAt: existing });
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.membership.findFirst.mockResolvedValue(null);
      prisma.membership.create.mockResolvedValue({ id: 'membership-1', role: 'MEMBER' });
      prisma.invite.update.mockResolvedValue({ id: 'invite-1' });

      await service.acceptInvitation('accept-token', 'user-1');

      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });

  describe('seat limit', () => {
    it('rejects when no seats available', async () => {
      const invite = makeInvite();
      const user = makeUser();
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.membership.findFirst.mockResolvedValue(null);
      subscriptionService.assertAvailableSeat.mockImplementation(() => {
        const error = new InvitationAcceptanceError(
          'SEAT_LIMIT_REACHED',
          'Seat limit reached',
          409,
        );
        throw error;
      });

      await expect(
        service.acceptInvitation('accept-token', 'user-1'),
      ).rejects.toMatchObject({
        code: 'SEAT_LIMIT_REACHED'
      });
    });
  });

  describe('account eligibility', () => {
    it('rejects locked account', async () => {
      const invite = makeInvite();
      const user = makeUser({ status: 'LOCKED', lockedUntil: new Date(Date.now() + 60000) });
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.acceptInvitation('accept-token', 'user-1'),
      ).rejects.toMatchObject({
        code: 'EMAIL_MISMATCH'
      });
    });

    it('rejects disabled account', async () => {
      const invite = makeInvite();
      const user = makeUser({ status: 'DISABLED' });
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.acceptInvitation('accept-token', 'user-1'),
      ).rejects.toMatchObject({
        code: 'EMAIL_MISMATCH'
      });
    });

    it('rejects unverified email', async () => {
      const invite = makeInvite();
      const user = makeUser({ emailVerifiedAt: null });
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.acceptInvitation('accept-token', 'user-1'),
      ).rejects.toMatchObject({
        code: 'EMAIL_MISMATCH'
      });
    });
  });

  describe('concurrent acceptance', () => {
    it('handles concurrent acceptance of same invitation', async () => {
      const invite = makeInvite();
      const user = makeUser();
      prisma.invite.findUnique.mockImplementation(() => invite);
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.membership.findFirst.mockResolvedValue(null);
      prisma.membership.create.mockResolvedValueOnce({
        id: 'membership-1',
        role: 'MEMBER'
      });
      prisma.membership.create.mockResolvedValueOnce({
        id: 'membership-2',
        role: 'MEMBER'
      });
      // First update succeeds, second fails (invitation already accepted)
      prisma.invite.update.mockResolvedValueOnce({
        id: 'invite-1',
        acceptedAt: new Date(),
        acceptedById: 'user-1'
      });
      prisma.invite.update.mockResolvedValueOnce(null);

      const results = await Promise.allSettled([
        service.acceptInvitation('accept-token', 'user-1'),
        service.acceptInvitation('accept-token', 'user-1'),
      ]);

      const successes = results.filter(
        (r) => r.status === 'fulfilled',
      );
      const failures = results.filter(
        (r) => r.status === 'rejected',
      );
      expect(successes.length).toBe(1);
      expect(failures.length).toBe(1);
    });
  });
});
