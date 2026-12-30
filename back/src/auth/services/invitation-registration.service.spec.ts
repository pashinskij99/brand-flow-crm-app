import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { InvitationRegistrationService } from './invitation-registration.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import { HashService } from '../hash.service.js';
import { SessionService } from '../session.service.js';
import { SubscriptionService } from './subscription.service.js';
import { InvitationRegistrationError } from './invitation-registration.service.js';
import { hashInviteToken } from './invite-token.util.js';

const makeInvite = (overrides: Record<string, any> = {}) => ({
  id: 'invite-1',
  email: 'invitee@example.com',
  brandId: 'brand-1',
  role: 'MEMBER',
  tokenHash: hashInviteToken('register-token'),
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

describe('InvitationRegistrationService.registerInvitation', () => {
  let service: InvitationRegistrationService;
  let prisma: any;
  let hashService: any;
  let sessionService: any;
  let subscriptionService: any;

  beforeEach(async () => {
    prisma = {
      invite: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      user: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      membership: {
        create: vi.fn(),
      },
      $transaction: vi.fn(async (fn: any) => fn(prisma)),
    };
    hashService = {
      hash: vi.fn().mockResolvedValue('hashed-password'),
    };
    sessionService = {
      issueSession: vi.fn().mockResolvedValue({
        tokens: { accessToken: 'access-token', refreshToken: 'refresh-token' },
      }),
    };
    subscriptionService = {
      acquireBrandLock: vi.fn().mockResolvedValue(undefined),
      assertAvailableSeat: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InvitationRegistrationService,
        { provide: PrismaService, useValue: prisma },
        { provide: HashService, useValue: hashService },
        { provide: SessionService, useValue: sessionService },
        { provide: SubscriptionService, useValue: subscriptionService },
      ],
    }).compile();

    service = module.get<InvitationRegistrationService>(InvitationRegistrationService);
  });

  describe('successful registration', () => {
    it('creates account, membership, accepts invitation, and creates session', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue({
        id: 'user-1',
        email: 'invitee@example.com'
      });
      prisma.membership.create.mockResolvedValue({
        id: 'membership-1',
        role: 'MEMBER'
      });
      prisma.invite.update.mockResolvedValue({
        id: 'invite-1',
        acceptedAt: new Date(),
        acceptedById: 'user-1'
      });

      const result = await service.registerInvitation(
        {
          token: 'register-token',
          firstName: 'Test',
          lastName: 'User',
          password: 'Password123!',
        },
        null,
      );

      expect(result).toEqual({
        userId: 'user-1',
        email: 'invitee@example.com',
        brandId: 'brand-1',
        membershipId: 'membership-1',
        role: 'MEMBER',
        tokens: { accessToken: 'access-token', refreshToken: 'refresh-token' }
      });
      expect(hashService.hash).toHaveBeenCalledWith('Password123!');
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: {
          email: 'invitee@example.com',
          passwordHash: 'hashed-password',
          firstName: 'Test',
          lastName: 'User',
          status: 'ACTIVE',
          emailVerifiedAt: expect.any(Date),
          onboardingCompletedAt: expect.any(Date),
        },
        select: { id: true, email: true }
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
          id: 'invite-1', tokenHash: hashInviteToken('register-token'),
          acceptedAt: null, revokedAt: null, expiresAt: { gt: expect.any(Date) },
        },
        data: {
          acceptedAt: expect.any(Date),
          acceptedById: 'user-1',
        },
        select: { id: true }
      });
      expect(sessionService.issueSession).toHaveBeenCalledWith({
        id: 'user-1',
        email: 'invitee@example.com',
        emailVerifiedAt: expect.any(Date),
        memberships: [{ brandId: 'brand-1', role: 'MEMBER' }]
      });
    });
  });

  describe('rejects authenticated requests', () => {
    it('rejects when user is already authenticated', async () => {
      await expect(
        service.registerInvitation(
          {
            token: 'register-token',
            firstName: 'Test',
            lastName: 'User',
            password: 'Password123!',
          },
          'user-1',
        ),
      ).rejects.toMatchObject({
        code: 'AUTHENTICATED_REQUEST'
      });
    });
  });

  describe('invalid invitations', () => {
    it('rejects invalid token', async () => {
      prisma.invite.findUnique.mockResolvedValue(null);

      await expect(
        service.registerInvitation(
          {
            token: 'invalid-token',
            firstName: 'Test',
            lastName: 'User',
            password: 'Password123!',
          },
          null,
        ),
      ).rejects.toMatchObject({
        code: 'INVITATION_NOT_FOUND'
      });
    });

    it('rejects expired invitation', async () => {
      const invite = makeInvite({ expiresAt: new Date(Date.now() - 1000) });
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);

      await expect(
        service.registerInvitation(
          {
            token: 'register-token',
            firstName: 'Test',
            lastName: 'User',
            password: 'Password123!',
          },
          null,
        ),
      ).rejects.toMatchObject({
        code: 'INVITATION_EXPIRED'
      });
    });

    it('rejects revoked invitation', async () => {
      const invite = makeInvite({ revokedAt: new Date() });
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);

      await expect(
        service.registerInvitation(
          {
            token: 'register-token',
            firstName: 'Test',
            lastName: 'User',
            password: 'Password123!',
          },
          null,
        ),
      ).rejects.toMatchObject({
        code: 'INVITATION_REVOKED'
      });
    });

    it('rejects already accepted invitation', async () => {
      const invite = makeInvite({ acceptedAt: new Date() });
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);

      await expect(
        service.registerInvitation(
          {
            token: 'register-token',
            firstName: 'Test',
            lastName: 'User',
            password: 'Password123!',
          },
          null,
        ),
      ).rejects.toMatchObject({
        code: 'INVITATION_ALREADY_ACCEPTED'
      });
    });
  });

  describe('existing email conflict', () => {
    it('rejects when account already exists with invited email', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);
      prisma.user.findUnique.mockResolvedValue({ id: 'user-1' });

      await expect(
        service.registerInvitation(
          {
            token: 'register-token',
            firstName: 'Test',
            lastName: 'User',
            password: 'Password123!',
          },
          null,
        ),
      ).rejects.toMatchObject({
        code: 'ACCOUNT_ALREADY_EXISTS'
      });
    });
  });

  describe('seat limit', () => {
    it('rejects when no seats available', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);
      prisma.user.findUnique.mockResolvedValue(null);
      subscriptionService.assertAvailableSeat.mockImplementation(() => {
        const error = new InvitationRegistrationError(
          'SEAT_LIMIT_REACHED',
          'Seat limit reached',
          409,
        );
        throw error;
      });

      await expect(
        service.registerInvitation(
          {
            token: 'register-token',
            firstName: 'Test',
            lastName: 'User',
            password: 'Password123!',
          },
          null,
        ),
      ).rejects.toMatchObject({
        code: 'SEAT_LIMIT_REACHED'
      });
    });
  });

  describe('concurrent registration', () => {
    it('handles concurrent registration of same invitation', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockImplementation(() => invite);
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValueOnce({
        id: 'user-1',
        email: 'invitee@example.com'
      });
      prisma.user.create.mockResolvedValueOnce(null);
      prisma.membership.create.mockResolvedValueOnce({
        id: 'membership-1',
        role: 'MEMBER'
      });
      prisma.invite.update.mockResolvedValueOnce({
        id: 'invite-1',
        acceptedAt: new Date(),
        acceptedById: 'user-1'
      });
      prisma.invite.update.mockResolvedValueOnce(null);

      const results = await Promise.allSettled([
        service.registerInvitation(
          {
            token: 'register-token',
            firstName: 'Test',
            lastName: 'User',
            password: 'Password123!',
          },
          null,
        ),
        service.registerInvitation(
          {
            token: 'register-token',
            firstName: 'Test',
            lastName: 'User',
            password: 'Password123!',
          },
          null,
        ),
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

  describe('session creation failure', () => {
    it('still returns registration result when session creation fails', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValueOnce(invite).mockResolvedValueOnce(invite);
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue({
        id: 'user-1',
        email: 'invitee@example.com'
      });
      prisma.membership.create.mockResolvedValue({
        id: 'membership-1',
        role: 'MEMBER'
      });
      prisma.invite.update.mockResolvedValue({
        id: 'invite-1',
        acceptedAt: new Date(),
        acceptedById: 'user-1'
      });
      sessionService.issueSession.mockRejectedValue(new Error('Session failed'));

      const result = await service.registerInvitation(
        {
          token: 'register-token',
          firstName: 'Test',
          lastName: 'User',
          password: 'Password123!',
        },
        null,
      );

      expect(result.userId).toBe('user-1');
      expect(result.brandId).toBe('brand-1');
      expect(result.membershipId).toBe('membership-1');
      expect(result.role).toBe('MEMBER');
      expect(result.tokens).toEqual({ accessToken: '', refreshToken: '' });
    });
  });
});
