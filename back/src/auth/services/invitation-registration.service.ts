import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { HashService } from '../hash.service.js';
import { SessionService } from '../session.service.js';
import { RegisterInvitationDto } from '../dto/register-invitation.dto.js';
import { hashInviteToken } from './invite-token.util.js';
import { SubscriptionService } from './subscription.service.js';
import { HttpException } from '@nestjs/common';

export class InvitationRegistrationError extends HttpException {
  readonly code: string;

  constructor(code: string, message: string, statusCode: number) {
    super(message, statusCode);
    this.code = code;
    this.name = 'InvitationRegistrationError';
  }
}

@Injectable()
export class InvitationRegistrationService {
  private readonly logger = new Logger(InvitationRegistrationService.name);
  private readonly inviteTokenTtlMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly hashService: HashService,
    private readonly sessionService: SessionService,
    private readonly subscriptionService: SubscriptionService,
  ) {
    const ttlMinutes = process.env.INVITE_TOKEN_TTL_MINUTES ?? '10080';
    const parsed = parseInt(ttlMinutes, 10);
    this.inviteTokenTtlMs =
      Number.isNaN(parsed) || parsed <= 0
        ? 7 * 24 * 60 * 60 * 1000
        : parsed * 60 * 1000;
  }

  async registerInvitation(
    dto: RegisterInvitationDto,
    authenticatedUserId: string | null,
  ): Promise<{
    brandId: string;
    membershipId: string;
    role: string;
    userId: string;
    tokens: { accessToken: string; refreshToken: string };
  }> {
    // Reject authenticated requests - they should use the acceptance flow instead
    if (authenticatedUserId) {
      throw new InvitationRegistrationError(
        'AUTHENTICATED_REQUEST',
        'Authenticated users must use the invitation acceptance flow instead',
        400,
      );
    }

    // Hash the token to find the invitation
    const tokenHash = hashInviteToken(dto.token);

    // Hash the password outside the transaction (expensive operation)
    const passwordHash = await this.hashService.hash(dto.password);

    return this.prisma.$transaction(async (tx) => {
      // Acquire brand-level advisory lock for concurrency safety
      const invite = await tx.invite.findUnique({
        where: { tokenHash },
        include: {
          brand: {
            select: { id: true, name: true },
          },
        },
      });

      if (!invite) {
        throw new InvitationRegistrationError(
          'INVITATION_NOT_FOUND',
          'Invitation not found',
          404,
        );
      }

      await this.subscriptionService.acquireBrandLock(tx, invite.brandId);

      // Re-load the invitation within the transaction
      const currentInvite = await tx.invite.findUnique({
        where: { id: invite.id, tokenHash },
        include: {
          brand: {
            select: { id: true, name: true },
          },
        },
      });

      if (!currentInvite) {
        throw new InvitationRegistrationError(
          'INVITATION_NOT_FOUND',
          'Invitation not found',
          404,
        );
      }

      // Validate invitation status
      const status = this.deriveInviteStatus(
        currentInvite.expiresAt,
        currentInvite.acceptedAt,
        currentInvite.revokedAt,
      );

      if (status === 'EXPIRED') {
        throw new InvitationRegistrationError(
          'INVITATION_EXPIRED',
          'Invitation has expired',
          400,
        );
      }

      if (status === 'REVOKED') {
        throw new InvitationRegistrationError(
          'INVITATION_REVOKED',
          'Invitation has been revoked',
          400,
        );
      }

      if (status === 'ACCEPTED') {
        throw new InvitationRegistrationError(
          'INVITATION_ALREADY_ACCEPTED',
          'Invitation has already been accepted',
          400,
        );
      }

      // Check if a user already exists with the invited email
      const normalizedEmail = currentInvite.email.trim().toLowerCase();
      const existingUser = await tx.user.findUnique({
        where: { email: normalizedEmail },
        select: { id: true },
      });

      if (existingUser) {
        throw new InvitationRegistrationError(
          'ACCOUNT_ALREADY_EXISTS',
          'An account with this email already exists',
          409,
        );
      }

      // Validate subscription seat availability
      await this.subscriptionService.assertAvailableSeat(
        tx,
        currentInvite.brandId,
      );

      // Create the new user account. Joining a brand through an invitation
      // completes user-level onboarding: no additional brand is created.
      const now = new Date();
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName,
          status: 'ACTIVE',
          emailVerifiedAt: now,
          onboardingCompletedAt: now,
        },
        select: {
          id: true,
          email: true,
        },
      }).catch((error: unknown) => {
        // Different brands lock independently. The unique email constraint
        // decides which registration wins when both pass the lookup.
        if (error instanceof Error && 'code' in error && error.code === 'P2002') {
          throw new InvitationRegistrationError(
            'ACCOUNT_ALREADY_EXISTS', 'An account with this email already exists', 409,
          );
        }
        throw error;
      });

      // Create the membership in the invited brand
      const membership = await tx.membership.create({
        data: {
          userId: user.id,
          brandId: currentInvite.brandId,
          role: currentInvite.role,
        },
        select: {
          id: true,
          role: true,
        },
      });

      // Mark the invitation as accepted
      const accepted = await tx.invite.update({
        where: {
          id: currentInvite.id, tokenHash, acceptedAt: null, revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: {
          acceptedAt: now,
          acceptedById: user.id,
        },
        select: {
          id: true,
        },
      }).catch((error: unknown) => {
        if (error instanceof Error && 'code' in error && error.code === 'P2025') {
          throw new BadRequestException('Invitation is no longer available');
        }
        throw error;
      });

      if (!accepted) {
        throw new InvitationRegistrationError(
          'INVITATION_ALREADY_ACCEPTED',
          'Invitation was already accepted by another request',
          400,
        );
      }

      return {
        userId: user.id,
        email: normalizedEmail,
        brandId: currentInvite.brandId,
        membershipId: membership.id,
        role: currentInvite.role,
      };
    }).then(async (result) => {
      // Create authentication session outside the transaction
      // If session creation fails, the user can still sign in normally
      let tokens: { accessToken: string; refreshToken: string };
      try {
        const sessionResult = await this.sessionService.issueSession({
          id: result.userId,
          email: result.email,
          emailVerifiedAt: new Date(),
          memberships: [{ brandId: result.brandId, role: result.role }],
        });
        tokens = sessionResult.tokens;
      } catch {
        this.logger.error('Failed to create session after invitation registration');
        tokens = { accessToken: '', refreshToken: '' };
      }

      return {
        ...result,
        tokens,
      };
    });
  }

  private deriveInviteStatus(
    expiresAt: Date | null,
    acceptedAt: Date | null,
    revokedAt: Date | null,
  ): 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED' {
    if (revokedAt) {
      return 'REVOKED';
    }
    if (acceptedAt) {
      return 'ACCEPTED';
    }
    if (!expiresAt || expiresAt <= new Date()) {
      return 'EXPIRED';
    }
    return 'PENDING';
  }
}
