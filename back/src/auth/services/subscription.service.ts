import {
  Injectable,
  Logger,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';

export class SeatLimitReachedError extends ConflictException {
  readonly code = 'SEAT_LIMIT_REACHED';

  constructor(public readonly brandId: string) {
    super('Seat limit reached for brand');
    this.name = 'SeatLimitReachedError';
  }
}

const UNLIMITED_SEATS = -1;

interface PrismaTx {
  membership: {
    count: (args: { where: { brandId: string } }) => Promise<number>;
  };
  subscription: {
    findUnique: (args: { where: { brandId: string } }) => Promise<{
      id: string;
      brandId: string;
      seatLimit: number;
    } | null>;
  };
  $queryRawUnsafe: (query: string, ...params: any[]) => Promise<any>;
  $executeRawUnsafe: (query: string, ...params: any[]) => Promise<any>;
}

@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getMemberLimit(tx: PrismaTx, brandId: string): Promise<number> {
    const subscription = await tx.subscription.findUnique({
      where: { brandId },
    });

    if (!subscription) {
      return UNLIMITED_SEATS;
    }

    return subscription.seatLimit;
  }

  async getUsedSeats(tx: PrismaTx, brandId: string): Promise<number> {
    return tx.membership.count({
      where: { brandId },
    });
  }

  async getAvailableSeats(tx: PrismaTx, brandId: string): Promise<number> {
    const limit = await this.getMemberLimit(tx, brandId);

    if (limit === UNLIMITED_SEATS) {
      return UNLIMITED_SEATS;
    }

    const used = await this.getUsedSeats(tx, brandId);
    return Math.max(0, limit - used);
  }

  async assertAvailableSeat(tx: PrismaTx, brandId: string): Promise<void> {
    const available = await this.getAvailableSeats(tx, brandId);

    if (available === UNLIMITED_SEATS) {
      return;
    }

    if (available <= 0) {
      throw new SeatLimitReachedError(brandId);
    }
  }

  async acquireBrandLock(tx: PrismaTx, brandId: string): Promise<void> {
    // Use a PostgreSQL advisory transaction lock keyed by brandId to
    // serialize seat-changing workflows for the same brand. The lock is
    // automatically released when the transaction commits or rolls back.
    const brandHash = this.hashBrandId(brandId);
    await tx.$executeRawUnsafe(
      'SELECT pg_advisory_xact_lock($1)',
      brandHash,
    );
  }

  private hashBrandId(brandId: string): number {
    // FNV-1a 32-bit hash to produce a stable int32 for advisory locks
    let hash = 2166136261;
    for (let i = 0; i < brandId.length; i++) {
      hash ^= brandId.charCodeAt(i);
      hash = (hash * 16777619) >>> 0;
    }
    // Convert to signed 32-bit integer
    return hash > 2147483647 ? hash - 4294967296 : hash;
  }
}
