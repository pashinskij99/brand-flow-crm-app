import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { SubscriptionService } from './subscription.service.js';
import { hashInviteToken } from './invite-token.util.js';
import {
  InvitationAcceptanceResponse,
  InvitationAcceptanceError,
} from '../auth.types.js';

@Injectable()
export class InvitationAcceptanceService {
  private readonly logger = new Logger(InvitationAcceptanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly subscriptionService: SubscriptionService,
  ) {}

  async acceptInvitation(
    token: string,
    userId: string,
  ): Promise<InvitationAcceptanceResponse> {
    // Hash the token to find the invitation
    const tokenHash = hashInviteToken(token);
    return this.acceptInvitationByTokenHash(tokenHash, userId);
  }

  /**
   * BF-061: acceptance by the stored invitation digest. Used by the
   * invitation review flow, where the server holds only the digest
   * (the raw email-link token is never reconstructed from its hash).
   * Shares the exact same transactional path as raw-token acceptance.
   */
  async acceptInvitationByTokenHash(
    tokenHash: string,
    userId: string,
  ): Promise<InvitationAcceptanceResponse> {
    return this.prisma.$transaction(async (tx) => {
      // Acquire brand-level advisory lock to serialize concurrent acceptance
      // and registration operations for the same brand.
      // We need the brandId first, so load the invitation without lock first,
      // then re-load within the transaction with lock.
      const invite = await tx.invite.findUnique({
        where: { tokenHash },
        include: {
          brand: {
            select: { id: true, name: true },
          },
        },
      });

      if (!invite) {
        throw new InvitationAcceptanceError(
          'INVITATION_NOT_FOUND',
          'Invitation not found',
          404,
        );
      }

      // Acquire brand lock for concurrency safety
      await this.subscriptionService.acquireBrandLock(tx, invite.brandId);

      // Re-load the invitation within the transaction to get current state
      const currentInvite = await tx.invite.findUnique({
        where: { id: invite.id, tokenHash },
        include: {
          brand: {
            select: { id: true, name: true },
          },
        },
      });

      if (!currentInvite) {
        throw new InvitationAcceptanceError(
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
        throw new InvitationAcceptanceError(
          'INVITATION_EXPIRED',
          'Invitation has expired',
          400,
        );
      }

      if (status === 'REVOKED') {
        throw new InvitationAcceptanceError(
          'INVITATION_REVOKED',
          'Invitation has been revoked',
          400,
        );
      }

      if (status === 'ACCEPTED') {
        throw new InvitationAcceptanceError(
          'INVITATION_ALREADY_ACCEPTED',
          'Invitation has already been accepted',
          400,
        );
      }

      // status === 'PENDING'

      // Load the current user from the database
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          status: true,
          emailVerifiedAt: true,
          lockedUntil: true,
        },
      });

      if (!user) {
        throw new InvitationAcceptanceError(
          'INVITATION_NOT_FOUND',
          'User not found',
          404,
        );
      }

      // Validate account eligibility
      if (
        user.status === 'LOCKED' ||
        user.status === 'DISABLED' ||
        (user.lockedUntil && user.lockedUntil > new Date())
      ) {
        throw new InvitationAcceptanceError(
          'EMAIL_MISMATCH',
          'Account is not eligible to join a brand',
          400,
        );
      }

      if (!user.emailVerifiedAt) {
        throw new InvitationAcceptanceError(
          'EMAIL_MISMATCH',
          'Account email is not verified',
          400,
        );
      }

      // Normalize and compare emails
      const normalizedInviteEmail = currentInvite.email.trim().toLowerCase();
      const normalizedUserEmail = user.email.trim().toLowerCase();

      if (normalizedUserEmail !== normalizedInviteEmail) {
        throw new InvitationAcceptanceError(
          'EMAIL_MISMATCH',
          'Invitation email does not match authenticated user email',
          400,
        );
      }

      // Check if user is already a member of this brand
      const existingMembership = await tx.membership.findFirst({
        where: {
          brandId: currentInvite.brandId,
          userId: userId,
        },
        select: {
          id: true,
          role: true,
        },
      });

      // Consume the invitation even if the user joined through another path.
      // Preserve their existing role and avoid charging a second seat.
      if (!existingMembership) {
        await this.subscriptionService.assertAvailableSeat(tx, currentInvite.brandId);
      }

      const membership = existingMembership ?? await tx.membership.create({
        data: {
          userId: userId,
          brandId: currentInvite.brandId,
          role: currentInvite.role,
        },
        select: {
          id: true,
          role: true,
        },
      });

      // Joining a brand through an invitation completes user-level
      // onboarding without creating an additional brand. Existing
      // progress is never overwritten.
      const invitedUser = await tx.user.findUnique({
        where: { id: userId },
        select: { onboardingCompletedAt: true },
      });
      if (invitedUser && !invitedUser.onboardingCompletedAt) {
        await tx.user.update({
          where: { id: userId },
          data: { onboardingCompletedAt: new Date() },
        });
      }

      // Atomically mark the invitation as accepted
      const accepted = await tx.invite.update({
        where: {
          id: currentInvite.id, tokenHash, acceptedAt: null, revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: {
          acceptedAt: new Date(),
          acceptedById: userId,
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
        throw new InvitationAcceptanceError(
          'INVITATION_ALREADY_ACCEPTED',
          'Invitation was already accepted by another request',
          400,
        );
      }

      return {
        brandId: currentInvite.brandId,
        membershipId: membership.id,
        role: membership.role,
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
