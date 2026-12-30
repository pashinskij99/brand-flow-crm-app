import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { InvitationService } from './invitation.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import { ConfigService } from '@nestjs/config';
import { HashService } from '../hash.service.js';
import { EmailService } from '../email.service.js';
import { BadRequestException, NotFoundException, ForbiddenException } from '@nestjs/common';
import { CreateInvitationDto } from '../dto/create-invitation.dto.js';
import { SubscriptionService } from './subscription.service.js';

const makeInvite = (overrides: Record<string, any> = {}) => ({
  id: 'invite-1',
  email: 'invitee@example.com',
  brandId: 'brand-1',
  brand: { name: 'Acme' },
  role: 'MEMBER',
  tokenHash: 'hashed-token',
  invitedById: 'owner-1',
  acceptedById: null,
  expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  acceptedAt: null,
  revokedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(Date.now() - 10 * 60 * 1000), // 10 minutes ago
  ...overrides,
});

describe('InvitationService', () => {
  let service: InvitationService;
  let prisma: any;
  let configService: any;
  let hashService: any;
  let emailService: any;
  let subscriptionService: any;

  beforeEach(async () => {
    prisma = {
      user: { findUnique: vi.fn() },
      membership: { findFirst: vi.fn() },
      invite: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      $transaction: vi.fn(),
    };
    configService = {
      get: vi.fn().mockReturnValue('10080'),
    };
    hashService = { hash: vi.fn(), compare: vi.fn() };
    emailService = {
      sendInvitationEmail: vi.fn().mockResolvedValue(undefined),
    };
    subscriptionService = {
      acquireBrandLock: vi.fn().mockResolvedValue(undefined),
      assertAvailableSeat: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InvitationService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: configService },
        { provide: HashService, useValue: hashService },
        { provide: EmailService, useValue: emailService },
        { provide: SubscriptionService, useValue: subscriptionService },
      ],
    }).compile();

    service = module.get<InvitationService>(InvitationService);
  });

  describe('createInvitation', () => {
    const dto: CreateInvitationDto = { email: 'invitee@example.com', role: 'MEMBER' };

    it('successfully creates an invitation', async () => {
      const createdInvite = makeInvite();
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          membership: { findFirst: vi.fn().mockResolvedValue(null) },
          invite: {
            findFirst: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockResolvedValue({
              ...createdInvite,
              invitedBy: { id: 'owner-1', email: 'owner@example.com' },
            }),
          },
        };
        return fn(tx);
      });

      const result = await service.createInvitation('brand-1', 'owner-1', dto);

      expect(result.email).toBe('invitee@example.com');
      expect(result.role).toBe('MEMBER');
      expect(result.status).toBe('PENDING');
      expect(emailService.sendInvitationEmail).toHaveBeenCalled();
    });

    it('rejects when user is already a brand member', async () => {
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          membership: { findFirst: vi.fn().mockResolvedValue({ id: 'membership-1' }) },
          invite: { findFirst: vi.fn(), create: vi.fn() },
        };
        return fn(tx);
      });

      await expect(
        service.createInvitation('brand-1', 'owner-1', dto),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects when outstanding invitation already exists', async () => {
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          membership: { findFirst: vi.fn().mockResolvedValue(null) },
          invite: {
            findFirst: vi.fn().mockResolvedValue(makeInvite()),
            create: vi.fn(),
          },
        };
        return fn(tx);
      });

      await expect(
        service.createInvitation('brand-1', 'owner-1', dto),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects invalid role', async () => {
      await expect(
        service.createInvitation('brand-1', 'owner-1', { email: dto.email, role: 'OWNER' as CreateInvitationDto['role'] }),
      ).rejects.toThrow(BadRequestException);
    });

    it('normalizes email to lowercase', async () => {
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          membership: { findFirst: vi.fn().mockResolvedValue(null) },
          invite: {
            findFirst: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockResolvedValue({
              ...makeInvite({ email: 'invitee@example.com' }),
              invitedBy: { id: 'owner-1', email: 'owner@example.com' },
            }),
          },
        };
        return fn(tx);
      });

      await service.createInvitation('brand-1', 'owner-1', { role: dto.role, email: 'Invitee@Example.COM' });

      expect(prisma.$transaction).toHaveBeenCalled();
    });
  });

  describe('listInvitations', () => {
    it('returns all invitations for a brand', async () => {
      const invites = [makeInvite(), makeInvite({ id: 'invite-2', email: 'other@example.com' })];
      prisma.invite.findMany.mockResolvedValue(invites);

      const result = await service.listInvitations('brand-1');

      expect(result).toHaveLength(2);
      expect(result[0].status).toBe('PENDING');
      expect(result[0].invitedBy).toBeNull();
    });

    it('excludes tokenHash from response', async () => {
      prisma.invite.findMany.mockResolvedValue([makeInvite()]);

      const result = await service.listInvitations('brand-1');

      expect(result[0]).not.toHaveProperty('tokenHash');
    });
  });

  describe('resendInvitation', () => {
    it('successfully resends a pending invitation', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          invite: {
            findUnique: vi.fn().mockResolvedValue(invite),
            update: vi.fn().mockResolvedValue({
              ...invite,
              tokenHash: 'new-hash',
              expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
              updatedAt: new Date(),
              invitedBy: { id: 'owner-1', email: 'owner@example.com' },
            }),
          },
          membership: { findFirst: vi.fn().mockResolvedValue(null) },
        };
        return fn(tx);
      });

      const result = await service.resendInvitation('brand-1', 'invite-1');

      expect(result.status).toBe('PENDING');
      expect(emailService.sendInvitationEmail).toHaveBeenCalled();
    });

    it('rejects resending an accepted invitation', async () => {
      const invite = makeInvite({ acceptedAt: new Date() });
      prisma.invite.findUnique.mockResolvedValue(invite);

      await expect(
        service.resendInvitation('brand-1', 'invite-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects resending a revoked invitation', async () => {
      const invite = makeInvite({ revokedAt: new Date() });
      prisma.invite.findUnique.mockResolvedValue(invite);

      await expect(
        service.resendInvitation('brand-1', 'invite-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects resending for wrong brand', async () => {
      const invite = makeInvite({ brandId: 'brand-2' });
      prisma.invite.findUnique.mockResolvedValue(invite);

      await expect(
        service.resendInvitation('brand-1', 'invite-1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects when invitation not found', async () => {
      prisma.invite.findUnique.mockResolvedValue(null);

      await expect(
        service.resendInvitation('brand-1', 'invite-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('enforces resend cooldown', async () => {
      const invite = makeInvite({ updatedAt: new Date(Date.now() - 1000) });
      prisma.invite.findUnique.mockResolvedValue(invite);

      await expect(
        service.resendInvitation('brand-1', 'invite-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects resending an expired invitation', async () => {
      const invite = makeInvite({
        expiresAt: new Date(Date.now() - 1000),
      });
      prisma.invite.findUnique.mockResolvedValue(invite);

      await expect(
        service.resendInvitation('brand-1', 'invite-1'),
      ).rejects.toThrow('Only pending invitations can be resent');
      expect(emailService.sendInvitationEmail).not.toHaveBeenCalled();
      expect(prisma.invite.update).not.toHaveBeenCalled();
    });

    it('rejects an invitation expiring exactly now', async () => {
      const now = new Date();
      const invite = makeInvite({ expiresAt: now });
      prisma.invite.findUnique.mockResolvedValue(invite);

      await expect(
        service.resendInvitation('brand-1', 'invite-1'),
      ).rejects.toThrow('Only pending invitations can be resent');
      expect(emailService.sendInvitationEmail).not.toHaveBeenCalled();
    });

    it('allows a pending invitation expiring strictly after now', async () => {
      const invite = makeInvite({
        expiresAt: new Date(Date.now() + 1000),
      });
      prisma.invite.findUnique.mockResolvedValue(invite);
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          invite: {
            findUnique: vi.fn().mockResolvedValue(invite),
            update: vi.fn().mockResolvedValue({
              ...invite,
              tokenHash: 'new-hash',
              expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
              updatedAt: new Date(),
              invitedBy: { id: 'owner-1', email: 'owner@example.com' },
            }),
          },
          membership: { findFirst: vi.fn().mockResolvedValue(null) },
        };
        return fn(tx);
      });

      const result = await service.resendInvitation('brand-1', 'invite-1');

      expect(result.status).toBe('PENDING');
      expect(emailService.sendInvitationEmail).toHaveBeenCalledTimes(1);
    });

    it('rejects when the invitation expires between read and update', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      // Inside the transaction the record has already expired.
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          invite: {
            findUnique: vi.fn().mockResolvedValue(
              makeInvite({ expiresAt: new Date(Date.now() - 1000) }),
            ),
            update: vi.fn(),
          },
          membership: { findFirst: vi.fn().mockResolvedValue(null) },
        };
        return fn(tx);
      });

      await expect(
        service.resendInvitation('brand-1', 'invite-1'),
      ).rejects.toThrow('Only pending invitations can be resent');
      expect(emailService.sendInvitationEmail).not.toHaveBeenCalled();
    });

    it('rejects when the invitation was accepted between read and update', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          invite: {
            findUnique: vi.fn().mockResolvedValue(
              makeInvite({ acceptedAt: new Date() }),
            ),
            update: vi.fn(),
          },
          membership: { findFirst: vi.fn().mockResolvedValue(null) },
        };
        return fn(tx);
      });

      await expect(
        service.resendInvitation('brand-1', 'invite-1'),
      ).rejects.toThrow('Only pending invitations can be resent');
      expect(emailService.sendInvitationEmail).not.toHaveBeenCalled();
    });

    it('rejects when the invitation was revoked between read and update', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          invite: {
            findUnique: vi.fn().mockResolvedValue(
              makeInvite({ revokedAt: new Date() }),
            ),
            update: vi.fn(),
          },
          membership: { findFirst: vi.fn().mockResolvedValue(null) },
        };
        return fn(tx);
      });

      await expect(
        service.resendInvitation('brand-1', 'invite-1'),
      ).rejects.toThrow('Only pending invitations can be resent');
      expect(emailService.sendInvitationEmail).not.toHaveBeenCalled();
    });

    it('rejects when the recipient joined the brand between read and update', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          invite: {
            findUnique: vi.fn().mockResolvedValue(invite),
            update: vi.fn(),
          },
          membership: {
            findFirst: vi.fn().mockResolvedValue({ id: 'membership-1' }),
          },
        };
        return fn(tx);
      });

      await expect(
        service.resendInvitation('brand-1', 'invite-1'),
      ).rejects.toThrow('User is already a member of this brand');
      expect(emailService.sendInvitationEmail).not.toHaveBeenCalled();
    });

    it('rejects a concurrent resend that already rotated the token (cooldown)', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          invite: {
            // A concurrent request just updated the row: updatedAt is fresh.
            findUnique: vi.fn().mockResolvedValue(
              makeInvite({ updatedAt: new Date(Date.now() - 1000) }),
            ),
            update: vi.fn(),
          },
          membership: { findFirst: vi.fn().mockResolvedValue(null) },
        };
        return fn(tx);
      });

      await expect(
        service.resendInvitation('brand-1', 'invite-1'),
      ).rejects.toThrow('Invitation email was recently sent');
      expect(emailService.sendInvitationEmail).not.toHaveBeenCalled();
    });

    it('does not rotate the token or extend expiry when the conditional write fails', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          invite: {
            findUnique: vi.fn().mockResolvedValue(invite),
            update: vi.fn().mockRejectedValue(
              Object.assign(new Error('record not found'), { code: 'P2025' }),
            ),
          },
          membership: { findFirst: vi.fn().mockResolvedValue(null) },
        };
        return fn(tx);
      });

      await expect(
        service.resendInvitation('brand-1', 'invite-1'),
      ).rejects.toThrow('Invitation is no longer available');
      expect(emailService.sendInvitationEmail).not.toHaveBeenCalled();
    });

    it('sends mail only after the committed update', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      let updateCommitted = false;
      prisma.$transaction.mockImplementation(async (fn: any) => {
        const tx = {
          invite: {
            findUnique: vi.fn().mockResolvedValue(invite),
            update: vi.fn().mockImplementation(async () => {
              updateCommitted = true;
              return {
                ...invite,
                tokenHash: 'new-hash',
                invitedBy: { id: 'owner-1', email: 'owner@example.com' },
              };
            }),
          },
          membership: { findFirst: vi.fn().mockResolvedValue(null) },
        };
        const result = await fn(tx);
        expect(updateCommitted).toBe(true);
        return result;
      });

      await service.resendInvitation('brand-1', 'invite-1');

      expect(emailService.sendInvitationEmail).toHaveBeenCalledTimes(1);
    });
  });

  describe('revokeInvitation', () => {
    it('successfully revokes a pending invitation', async () => {
      const invite = makeInvite();
      prisma.invite.findUnique.mockResolvedValue(invite);
      prisma.invite.update.mockResolvedValue({
        ...invite,
        revokedAt: new Date(),
        invitedBy: { id: 'owner-1', email: 'owner@example.com' },
      });

      const result = await service.revokeInvitation('brand-1', 'invite-1');

      expect(result.status).toBe('REVOKED');
      expect(result.revokedAt).toBeDefined();
    });

    it('rejects revoking an accepted invitation', async () => {
      const invite = makeInvite({ acceptedAt: new Date() });
      prisma.invite.findUnique.mockResolvedValue(invite);

      await expect(
        service.revokeInvitation('brand-1', 'invite-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects revoking for wrong brand', async () => {
      const invite = makeInvite({ brandId: 'brand-2' });
      prisma.invite.findUnique.mockResolvedValue(invite);

      await expect(
        service.revokeInvitation('brand-1', 'invite-1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects when invitation not found', async () => {
      prisma.invite.findUnique.mockResolvedValue(null);

      await expect(
        service.revokeInvitation('brand-1', 'invite-1'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
