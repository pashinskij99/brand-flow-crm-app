import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { InvitationService } from './invitation.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import { ConfigService } from '@nestjs/config';
import { HashService } from '../hash.service.js';
import { EmailService } from '../email.service.js';
import { SubscriptionService } from './subscription.service.js';
import { hashInviteToken } from './invite-token.util.js';
import { SeatLimitReachedError } from './subscription.service.js';

const makeInvite = (overrides: Record<string, any> = {}) => ({
  id: 'invite-1',
  email: 'invitee@example.com',
  brandId: 'brand-1',
  role: 'MEMBER',
  tokenHash: hashInviteToken('preview-token'),
  invitedById: 'owner-1',
  acceptedById: null,
  expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  acceptedAt: null,
  revokedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  brand: { id: 'brand-1', name: 'Test Brand' },
  ...overrides,
});

describe('InvitationService.previewInvitation', () => {
  let service: InvitationService;
  let prisma: any;
  let subscriptionService: any;

  beforeEach(async () => {
    prisma = {
      invite: {
        findUnique: vi.fn(),
        update: vi.fn(),
        create: vi.fn(),
      },
      membership: { findFirst: vi.fn(), create: vi.fn() },
      user: { findUnique: vi.fn(), create: vi.fn() },
      $transaction: vi.fn(async (fn: any) => fn(prisma)),
    };
    subscriptionService = {
      acquireBrandLock: vi.fn().mockResolvedValue(undefined),
      assertAvailableSeat: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InvitationService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: { get: vi.fn().mockReturnValue('10080') } },
        { provide: HashService, useValue: {} },
        { provide: EmailService, useValue: {} },
        { provide: SubscriptionService, useValue: subscriptionService },
      ],
    }).compile();

    service = module.get<InvitationService>(InvitationService);
  });

  describe('INVALID state', () => {
    it('returns INVALID for unknown token', async () => {
      prisma.invite.findUnique.mockResolvedValue(null);

      const result = await service.previewInvitation('unknown-token', null);

      expect(result.state).toBe('INVALID');
      expect(result.brandId).toBeNull();
      expect(result.email).toBeNull();
    });
  });

  describe('EXPIRED state', () => {
    it('returns EXPIRED for expired invitation', async () => {
      const invite = makeInvite({ expiresAt: new Date(Date.now() - 1000) });
      prisma.invite.findUnique.mockResolvedValue(invite);

      const result = await service.previewInvitation('preview-token', null);

      expect(result.state).toBe('EXPIRED');
      expect(result.email).toBe('invitee@example.com');
    });
  });

  describe('REVOKED state', () => {
    it('returns REVOKED for revoked invitation', async () => {
      const invite = makeInvite({ revokedAt: new Date() });
      prisma.invite.findUnique.mockResolvedValue(invite);

      const result = await service.previewInvitation('preview-token', null);

      expect(result.state).toBe('REVOKED');
      expect(result.email).toBe('invitee@example.com');
    });
  });

  describe('ALREADY_ACCEPTED state', () => {
    it('returns ALREADY_ACCEPTED for accepted invitation', async () => {
      const invite = makeInvite({ acceptedAt: new Date() });
      prisma.invite.findUnique.mockResolvedValue(invite);

      const result = await service.previewInvitation('preview-token', null);

      expect(result.state).toBe('ALREADY_ACCEPTED');
      expect(result.email).toBe('invitee@example.com');
    });
  });

  describe('REGISTER_REQUIRED state', () => {
    it('returns REGISTER_REQUIRED for anonymous request with no existing account', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      prisma.user.findUnique.mockResolvedValue(null);

      const result = await service.previewInvitation('preview-token', null);

      expect(result.state).toBe('REGISTER_REQUIRED');
      expect(result.email).toBe('invitee@example.com');
    });
  });

  describe('LOGIN_REQUIRED state', () => {
    it('returns LOGIN_REQUIRED when account exists but not authenticated', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'invitee@example.com',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        lockedUntil: null,
      });

      const result = await service.previewInvitation('preview-token', null);

      expect(result.state).toBe('LOGIN_REQUIRED');
      expect(result.email).toBe('invitee@example.com');
    });
  });

  describe('ACCOUNT_VERIFICATION_REQUIRED state', () => {
    it('returns ACCOUNT_VERIFICATION_REQUIRED for unverified account', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'invitee@example.com',
        status: 'ACTIVE',
        emailVerifiedAt: null,
        lockedUntil: null,
      });

      const result = await service.previewInvitation('preview-token', null);

      expect(result.state).toBe('ACCOUNT_VERIFICATION_REQUIRED');
      expect(result.email).toBe('invitee@example.com');
    });

    it('returns ACCOUNT_VERIFICATION_REQUIRED for locked account', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'invitee@example.com',
        status: 'LOCKED',
        emailVerifiedAt: new Date(),
        lockedUntil: new Date(Date.now() + 60000),
      });

      const result = await service.previewInvitation('preview-token', null);

      expect(result.state).toBe('ACCOUNT_VERIFICATION_REQUIRED');
      expect(result.email).toBe('invitee@example.com');
    });

    it('returns ACCOUNT_VERIFICATION_REQUIRED for disabled account', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'invitee@example.com',
        status: 'DISABLED',
        emailVerifiedAt: new Date(),
        lockedUntil: null,
      });

      const result = await service.previewInvitation('preview-token', null);

      expect(result.state).toBe('ACCOUNT_VERIFICATION_REQUIRED');
      expect(result.email).toBe('invitee@example.com');
    });
  });

  describe('EMAIL_MISMATCH state', () => {
    it('returns EMAIL_MISMATCH when authenticated user email differs', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'invitee@example.com',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        lockedUntil: null,
      });

      const result = await service.previewInvitation('preview-token', {
        id: 'user-2',
        email: 'other@example.com',
      }) as any;

      expect(result.state).toBe('EMAIL_MISMATCH');
      expect(result.email).toBe('invitee@example.com');
      expect(result.authenticatedEmail).toBe('other@example.com');
    });
  });

  describe('READY_TO_ACCEPT state', () => {
    it('returns READY_TO_ACCEPT for authenticated matching user', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'invitee@example.com',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        lockedUntil: null,
      });

      const result = await service.previewInvitation('preview-token', {
        id: 'user-1',
        email: 'invitee@example.com',
      });

      expect(result.state).toBe('READY_TO_ACCEPT');
      expect(result.email).toBe('invitee@example.com');
    });

    it('returns READY_TO_ACCEPT when user is already a member', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      prisma.membership.findFirst.mockResolvedValue({ id: 'membership-1' });
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'invitee@example.com',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        lockedUntil: null,
      });

      const result = await service.previewInvitation('preview-token', {
        id: 'user-1',
        email: 'invitee@example.com',
      });

      expect(result.state).toBe('READY_TO_ACCEPT');
      expect(result.email).toBe('invitee@example.com');
    });
  });

  describe('SEAT_LIMIT_REACHED state', () => {
    it('returns SEAT_LIMIT_REACHED when no seats available', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      subscriptionService.assertAvailableSeat.mockImplementation(() => {
        throw new SeatLimitReachedError('brand-1');
      });

      const result = await service.previewInvitation('preview-token', null);

      expect(result.state).toBe('SEAT_LIMIT_REACHED');
      expect(result.email).toBe('invitee@example.com');
    });
  });

  describe('preview does not mutate records', () => {
    it('does not modify invitation during preview', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      prisma.user.findUnique.mockResolvedValue(null);

      await service.previewInvitation('preview-token', null);

      expect(prisma.invite.update).not.toHaveBeenCalled();
      expect(prisma.invite.create).not.toHaveBeenCalled();
      expect(prisma.membership.create).not.toHaveBeenCalled();
      expect(prisma.user.create).not.toHaveBeenCalled();
    });
  });
});
