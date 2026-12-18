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
import { generateInviteToken } from './invite-token.util.js';
import { deriveInviteStatus, InviteStatus } from '../auth.types.js';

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
        invite.invitedBy.email,
        invite.role,
        token,
      );
    } catch (error) {
      this.logger.error('Failed to send invitation email', error);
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

    if (status === 'ACCEPTED') {
      throw new BadRequestException(
        'Cannot resend an accepted invitation',
      );
    }

    if (status === 'REVOKED') {
      throw new BadRequestException(
        'Cannot resend a revoked invitation. Create a new invitation instead.',
      );
    }

    // Enforce resend cooldown
    if (
      invite.updatedAt &&
      Date.now() - invite.updatedAt.getTime() < RESEND_RATE_LIMIT_MS
    ) {
      throw new BadRequestException(
        'Invitation email was recently sent. Please wait before requesting a new one.',
      );
    }

    // Generate a new token and invalidate the previous one atomically
    const { token, tokenHash } = generateInviteToken();
    const newExpiresAt = new Date(Date.now() + this.inviteTokenTtlMs);
    const now = new Date();

    const updated = await this.prisma.invite.update({
      where: { id: invitationId },
      data: {
        tokenHash,
        expiresAt: newExpiresAt,
        updatedAt: now,
      },
      include: {
        invitedBy: {
          select: { id: true, email: true },
        },
      },
    });

    // Send email outside of the database transaction
    try {
      await this.emailService.sendInvitationEmail(
        updated.email,
        updated.email,
        updated.invitedBy.email,
        updated.role,
        token,
      );
    } catch (error) {
      this.logger.error('Failed to send invitation email', error);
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
      where: { id: invitationId },
      data: {
        revokedAt: new Date(),
      },
      include: {
        invitedBy: {
          select: { id: true, email: true },
        },
      },
    });

    return this.buildInvitationResponse(revoked);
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
