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
    const subscription = await this.prisma.subscription.findUnique({
      where: { brandId },
    });

    const seatLimit = subscription?.seatLimit ?? UNLIMITED_SEATS;
    const usedSeats = await this.subscriptionService.getUsedSeats(
      this.prisma,
      brandId,
    );
    const availableSeats =
      seatLimit === UNLIMITED_SEATS
        ? UNLIMITED_SEATS
        : Math.max(0, seatLimit - usedSeats);

    return {
      brandId,
      seatLimit,
      usedSeats,
      availableSeats,
      isUnlimited: seatLimit === UNLIMITED_SEATS,
    };
  }
}
