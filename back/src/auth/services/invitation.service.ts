import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service.js';
import { HashService } from '../hash.service.js';
import { EmailService } from '../email.service.js';
import { CreateInvitationDto } from '../dto/create-invitation.dto.js';
import { generateInviteToken, hashInviteToken } from './invite-token.util.js';
import {
  deriveInviteStatus,
  InviteStatus,
  InvitePreviewResponse,
  InvitePreviewBase,
} from '../auth.types.js';
import { SubscriptionService } from './subscription.service.js';

function handleInvitationConflict(error: unknown): never {
  if (error instanceof Error && 'code' in error && error.code === 'P2025') {
    throw new BadRequestException('Invitation is no longer available');
  }
  throw error;
}

const RESEND_RATE_LIMIT_MS = 3 * 60 * 1000; // 3 minutes

export interface InvitationResponse {
  id: string;
  email: string;
  role: string;
  status: InviteStatus;
  createdAt: Date;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  invitedBy: { id: string; email: string } | null;
}

@Injectable()
export class InvitationService {
  private readonly logger = new Logger(InvitationService.name);
  private readonly inviteTokenTtlMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly hashService: HashService,
    private readonly emailService: EmailService,
    private readonly subscriptionService: SubscriptionService,
  ) {
    const ttlMinutes = configService.get<string>(
      'INVITE_TOKEN_TTL_MINUTES',
      '10080',
    );
    const parsed = parseInt(ttlMinutes, 10);
    this.inviteTokenTtlMs =
      Number.isNaN(parsed) || parsed <= 0
        ? 7 * 24 * 60 * 60 * 1000
        : parsed * 60 * 1000;
  }

  async createInvitation(
    brandId: string,
    invitedById: string,
    dto: CreateInvitationDto,
  ): Promise<InvitationResponse> {
    const email = dto.email.trim().toLowerCase();

    // Validate role
    if (dto.role !== 'MANAGER' && dto.role !== 'MEMBER') {
      throw new BadRequestException('Invalid role');
    }

    // Create the invitation atomically, checking for existing membership
    // and outstanding invitations within the transaction to prevent
    // concurrent duplicate invitations.
    const { token, tokenHash } = generateInviteToken();
    const expiresAt = new Date(Date.now() + this.inviteTokenTtlMs);

    const invite = await this.prisma.$transaction(async (tx) => {
      // Serialize invitation creation per brand so concurrent requests
      // cannot both pass the outstanding-invitation check.
      await this.subscriptionService.acquireBrandLock(tx, brandId);

      // Check whether the intended recipient is already a brand member
      const existingMembership = await tx.membership.findFirst({
        where: {
          brandId,
          user: {
            email,
          },
        },
      });

      if (existingMembership) {
        throw new BadRequestException(
          'User is already a member of this brand',
        );
      }

      // Check whether an outstanding invitation already exists
      const existingInvite = await tx.invite.findFirst({
        where: {
          brandId,
          email,
          revokedAt: null,
          acceptedAt: null,
          expiresAt: { gt: new Date() },
        },
      });

      if (existingInvite) {
        throw new BadRequestException(
          'An outstanding invitation already exists for this email',
        );
      }

      return tx.invite.create({
        data: {
          email,
          brandId,
          role: dto.role,
          tokenHash,
          invitedById,
          expiresAt,
        },
        include: {
          brand: { select: { name: true } },
          invitedBy: {
            select: { id: true, email: true },
          },
        },
      });
    });

    // Send email outside of the database transaction
    try {
      await this.emailService.sendInvitationEmail(
        email,
        email,
        invite.brand.name,
        invite.role,
        token,
      );
    } catch {
      this.logger.error('Failed to send invitation email');
    }

    return this.buildInvitationResponse(invite);
  }

  async listInvitations(
    brandId: string,
  ): Promise<InvitationResponse[]> {
    const invites = await this.prisma.invite.findMany({
      where: { brandId },
      include: {
        invitedBy: {
          select: { id: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return invites.map((invite) => this.buildInvitationResponse(invite));
  }

  async resendInvitation(
    brandId: string,
    invitationId: string,
  ): Promise<InvitationResponse> {
    const invite = await this.prisma.invite.findUnique({
      where: { id: invitationId },
    });

    if (!invite) {
      throw new NotFoundException('Invitation not found');
    }

    if (invite.brandId !== brandId) {
      throw new ForbiddenException(
        'Access to this invitation is not authorized',
      );
    }

    const status = deriveInviteStatus(
      invite.expiresAt,
      invite.acceptedAt,
      invite.revokedAt,
    );

    // Only a still-pending, unexpired invitation may be resent. An
    // expired, accepted or revoked offer must never regain validity.
    if (status !== 'PENDING') {
      throw new BadRequestException(
        'Only pending invitations can be resent',
      );
    }

    // Enforce resend cooldown (fast path against the last read; the
    // authoritative check runs inside the transaction below).
    if (
      invite.updatedAt &&
      Date.now() - invite.updatedAt.getTime() < RESEND_RATE_LIMIT_MS
    ) {
      throw new BadRequestException(
        'Invitation email was recently sent. Please wait before requesting a new one.',
      );
    }

    // Generate a new token and invalidate the previous one atomically.
    const { token, tokenHash } = generateInviteToken();
    const newExpiresAt = new Date(Date.now() + this.inviteTokenTtlMs);
    const now = new Date();

    // Re-validate eligibility inside the transaction so a stale read
    // cannot resurrect an offer that was accepted, revoked, expired or
    // joined between the read and the write. The conditional update
    // requires the previous hash, the route brand, null terminal fields
    // and an unexpired record; any concurrent change fails the write.
    const updated = await this.prisma
      .$transaction(async (tx) => {
        const current = await tx.invite.findUnique({
          where: { id: invitationId },
        });

        if (!current) {
          throw new NotFoundException('Invitation not found');
        }

        if (current.brandId !== brandId) {
          throw new ForbiddenException(
            'Access to this invitation is not authorized',
          );
        }

        const currentStatus = deriveInviteStatus(
          current.expiresAt,
          current.acceptedAt,
          current.revokedAt,
        );

        if (currentStatus !== 'PENDING') {
          throw new BadRequestException(
            'Only pending invitations can be resent',
          );
        }

        // Cooldown against the current row: a concurrent resend that
        // already rotated the token also fails this check.
        if (
          current.updatedAt &&
          now.getTime() - current.updatedAt.getTime() < RESEND_RATE_LIMIT_MS
        ) {
          throw new BadRequestException(
            'Invitation email was recently sent. Please wait before requesting a new one.',
          );
        }

        // The recipient may have joined through another path since the
        // initial read; never resend to an existing member.
        const existingMembership = await tx.membership.findFirst({
          where: {
            brandId,
            user: { email: current.email },
          },
        });

        if (existingMembership) {
          throw new BadRequestException(
            'User is already a member of this brand',
          );
        }

        return tx.invite.update({
          where: {
            id: invitationId,
            brandId,
            tokenHash: current.tokenHash,
            acceptedAt: null,
            revokedAt: null,
            expiresAt: { gt: now },
          },
          data: {
            tokenHash,
            expiresAt: newExpiresAt,
            updatedAt: now,
          },
          include: {
            brand: { select: { name: true } },
            invitedBy: {
              select: { id: true, email: true },
            },
          },
        });
      })
      .catch(handleInvitationConflict);

    // Send email only after the committed update; a rejected attempt
    // never rotates the token, extends expiry or dispatches mail.
    try {
      await this.emailService.sendInvitationEmail(
        updated.email,
        updated.email,
        updated.brand.name,
        updated.role,
        token,
      );
    } catch {
      this.logger.error('Failed to send invitation email');
    }

    return this.buildInvitationResponse(updated);
  }

  async revokeInvitation(
    brandId: string,
    invitationId: string,
  ): Promise<InvitationResponse> {
    const invite = await this.prisma.invite.findUnique({
      where: { id: invitationId },
    });

    if (!invite) {
      throw new NotFoundException('Invitation not found');
    }

    if (invite.brandId !== brandId) {
      throw new ForbiddenException(
        'Access to this invitation is not authorized',
      );
    }

    const status = deriveInviteStatus(
      invite.expiresAt,
      invite.acceptedAt,
      invite.revokedAt,
    );

    if (status !== 'PENDING') {
      throw new BadRequestException(
        'Only pending invitations can be revoked',
      );
    }

    const revoked = await this.prisma.invite.update({
      where: {
        id: invitationId, brandId, tokenHash: invite.tokenHash,
        acceptedAt: null, revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
      include: {
        invitedBy: {
          select: { id: true, email: true },
        },
      },
    }).catch(handleInvitationConflict);

    return this.buildInvitationResponse(revoked);
  }

  async previewInvitation(
    token: string,
    authenticatedUser: { id: string; email: string } | null,
  ): Promise<InvitePreviewResponse> {
    // Hash the token to find the invitation
    const tokenHash = hashInviteToken(token);
    return this.previewInvitationByTokenHash(tokenHash, authenticatedUser);
  }

  /**
   * BF-061: preview by the stored invitation digest. Used by the
   * invitation review flow, where the server holds only the digest.
   * Shares the exact same validation path as raw-token preview.
   */
  async previewInvitationByTokenHash(
    tokenHash: string,
    authenticatedUser: { id: string; email: string } | null,
  ): Promise<InvitePreviewResponse> {
    const invite = await this.prisma.invite.findUnique({
      where: { tokenHash },
      include: {
        brand: {
          select: { id: true, name: true },
        },
      },
    });

    if (!invite) {
      return this.buildPreviewBase('INVALID', null, null, null, null, null);
    }

    const status = deriveInviteStatus(
      invite.expiresAt,
      invite.acceptedAt,
      invite.revokedAt,
    );

    const base: InvitePreviewBase = {
      state: 'INVALID',
      brandId: invite.brand.id,
      brandName: invite.brand.name,
      role: invite.role,
      expiresAt: invite.expiresAt,
    };

    // Handle non-pending states
    if (status === 'EXPIRED') {
      return { ...base, state: 'EXPIRED', email: invite.email };
    }

    if (status === 'REVOKED') {
      return { ...base, state: 'REVOKED', email: invite.email };
    }

    if (status === 'ACCEPTED') {
      return { ...base, state: 'ALREADY_ACCEPTED', email: invite.email };
    }

    // status === 'PENDING' - check seat availability
    let seatExceeded = false;
    await this.prisma.$transaction(async (tx) => {
      await this.subscriptionService.acquireBrandLock(tx, invite.brandId);
      try {
        await this.subscriptionService.assertAvailableSeat(tx, invite.brandId);
      } catch (error: any) {
        if (error?.code === 'SEAT_LIMIT_REACHED') {
          seatExceeded = true;
        } else {
          throw error;
        }
      }
    });

    if (seatExceeded) {
      return {
        ...base,
        state: 'SEAT_LIMIT_REACHED',
        email: invite.email,
      };
    }

    // Check if authenticated user is already a member of this brand
    if (authenticatedUser) {
      const existingMembership = await this.prisma.membership.findFirst({
        where: {
          brandId: invite.brandId,
          userId: authenticatedUser.id,
        },
      });

      if (existingMembership) {
        // User is already a member - no additional seat needed
        if (authenticatedUser.email === invite.email) {
          return {
            ...base,
            state: 'READY_TO_ACCEPT',
            email: invite.email,
          };
        }
        return {
          ...base,
          state: 'EMAIL_MISMATCH',
          email: invite.email,
          authenticatedEmail: authenticatedUser.email,
        };
      }

      // User is authenticated but not a member
      if (authenticatedUser.email !== invite.email) {
        return {
          ...base,
          state: 'EMAIL_MISMATCH',
          email: invite.email,
          authenticatedEmail: authenticatedUser.email,
        };
      }

      // Authenticated user matches invitation email - check account status
      const user = await this.prisma.user.findUnique({
        where: { id: authenticatedUser.id },
        select: {
          id: true,
          email: true,
          status: true,
          emailVerifiedAt: true,
          lockedUntil: true,
        },
      });

      if (!user) {
        return {
          ...base,
          state: 'LOGIN_REQUIRED',
          email: invite.email,
        };
      }

      // Check account usability
      if (
        user.status === 'LOCKED' ||
        user.status === 'DISABLED' ||
        (user.lockedUntil && user.lockedUntil > new Date())
      ) {
        return {
          ...base,
          state: 'ACCOUNT_VERIFICATION_REQUIRED',
          email: invite.email,
        };
      }

      if (!user.emailVerifiedAt) {
        return {
          ...base,
          state: 'ACCOUNT_VERIFICATION_REQUIRED',
          email: invite.email,
        };
      }

      return {
        ...base,
        state: 'READY_TO_ACCEPT',
        email: invite.email,
      };
    }

    // No authenticated user
    // Check if account exists
    const existingUser = await this.prisma.user.findUnique({
      where: { email: invite.email },
      select: {
        id: true,
        email: true,
        status: true,
        emailVerifiedAt: true,
        lockedUntil: true,
      },
    });

    if (existingUser) {
      // Account exists but not authenticated
      if (
        existingUser.status === 'LOCKED' ||
        existingUser.status === 'DISABLED' ||
        (existingUser.lockedUntil && existingUser.lockedUntil > new Date())
      ) {
        return {
          ...base,
          state: 'ACCOUNT_VERIFICATION_REQUIRED',
          email: invite.email,
        };
      }

      if (!existingUser.emailVerifiedAt) {
        return {
          ...base,
          state: 'ACCOUNT_VERIFICATION_REQUIRED',
          email: invite.email,
        };
      }

      return {
        ...base,
        state: 'LOGIN_REQUIRED',
        email: invite.email,
      };
    }

    // Account does not exist - anonymous request
    return {
      ...base,
      state: 'REGISTER_REQUIRED',
      email: invite.email,
    };
  }

  private buildPreviewBase(
    state: InvitePreviewBase['state'],
    brandId: string | null,
    brandName: string | null,
    role: string | null,
    expiresAt: Date | null,
    email: string | null,
  ): InvitePreviewResponse {
    return {
      state,
      brandId,
      brandName,
      role,
      expiresAt,
      email,
    } as InvitePreviewResponse;
  }

  private buildInvitationResponse(
    invite: any,
  ): InvitationResponse {
    const status = deriveInviteStatus(
      invite.expiresAt,
      invite.acceptedAt,
      invite.revokedAt,
    );

    return {
      id: invite.id,
      email: invite.email,
      role: invite.role,
      status,
      createdAt: invite.createdAt,
      expiresAt: invite.expiresAt,
      acceptedAt: invite.acceptedAt,
      revokedAt: invite.revokedAt,
      invitedBy: invite.invitedBy
        ? { id: invite.invitedBy.id, email: invite.invitedBy.email }
        : null,
    };
  }
}
