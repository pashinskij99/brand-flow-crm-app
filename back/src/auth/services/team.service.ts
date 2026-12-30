import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { SubscriptionService } from './subscription.service.js';

export interface TeamMemberResponse {
  id: string;
  userId: string;
  brandId: string;
  role: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  status: string;
  emailVerifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SubscriptionResponse {
  brandId: string;
  seatLimit: number;
  usedSeats: number;
  availableSeats: number;
  isUnlimited: boolean;
}

const UNLIMITED_SEATS = -1;

@Injectable()
export class TeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly subscriptionService: SubscriptionService,
  ) {}

  async listMembers(brandId: string): Promise<TeamMemberResponse[]> {
    const memberships = await this.prisma.membership.findMany({
      where: { brandId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            status: true,
            emailVerifiedAt: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return memberships.map((membership) => ({
      id: membership.id,
      userId: membership.user.id,
      brandId: membership.brandId,
      role: membership.role,
      email: membership.user.email,
      firstName: membership.user.firstName,
      lastName: membership.user.lastName,
      status: membership.user.status,
      emailVerifiedAt: membership.user.emailVerifiedAt,
      createdAt: membership.createdAt,
      updatedAt: membership.updatedAt,
    }));
  }

  async getSubscription(brandId: string): Promise<SubscriptionResponse> {
    // Shared resolution rule: the displayed capacity and the admission
    // decision derive from the same typed result, so they can never
    // disagree. A missing row is displayed as missing (not unlimited)
    // once the strict rollout is approved; until then the legacy
    // display is preserved for existing users.
    const capacity = await this.subscriptionService.resolveCapacity(
      this.prisma as never,
      brandId,
    );

    if (capacity.kind === 'missing') {
      // Legacy compatibility until the operator's backfill
      // reconciliation completes (BF-048 rollout gate).
      const usedSeats = await this.subscriptionService.getUsedSeats(
        this.prisma,
        brandId,
      );
      return {
        brandId,
        seatLimit: UNLIMITED_SEATS,
        usedSeats,
        availableSeats: UNLIMITED_SEATS,
        isUnlimited: true,
      };
    }

    if (capacity.kind === 'unlimited') {
      const usedSeats = await this.subscriptionService.getUsedSeats(
        this.prisma,
        brandId,
      );
      return {
        brandId,
        seatLimit: UNLIMITED_SEATS,
        usedSeats,
        availableSeats: UNLIMITED_SEATS,
        isUnlimited: true,
      };
    }

    return {
      brandId,
      seatLimit: capacity.seatLimit,
      usedSeats: capacity.usedSeats,
      availableSeats: capacity.availableSeats,
      isUnlimited: false,
    };
  }
}
