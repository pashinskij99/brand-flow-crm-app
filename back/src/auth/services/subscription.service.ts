import {
  Injectable,
  Logger,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';

export class SeatLimitReachedError extends ConflictException {
  readonly code = 'SEAT_LIMIT_REACHED';

  constructor(public readonly brandId: string) {
    super('Seat limit reached for brand');
    this.name = 'SeatLimitReachedError';
  }
}

/**
 * Recoverable outcome for a brand with no subscription row. The
 * operator's legacy backfill (BF-047) must complete before the strict
 * missing-plan behavior is rolled out; until then reads keep the
 * legacy display and writes keep the legacy admission so existing
 * users are never locked out by guesswork.
 */
export class MissingPlanError extends ServiceUnavailableException {
  readonly code = 'SUBSCRIPTION_PLAN_MISSING';

  constructor(public readonly brandId: string) {
    super('Subscription plan is not available for this brand');
    this.name = 'MissingPlanError';
  }
}

const UNLIMITED_SEATS = -1;

/**
 * Shared typed capacity result for reads and writes. Distinguishes an
 * explicitly unlimited plan from a missing subscription row:
 *
 * - `unlimited`: an explicit plan row with the -1 sentinel.
 * - `limited`: a plan row with a finite seat limit.
 * - `missing`: no subscription row at all — never implicitly
 *   unlimited.
 */
export type CapacityResult =
  | { kind: 'unlimited'; brandId: string }
  | {
      kind: 'limited';
      brandId: string;
      seatLimit: number;
      usedSeats: number;
      availableSeats: number;
    }
  | { kind: 'missing'; brandId: string };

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

  /**
   * Single shared resolution rule for every capacity read and write.
   * Read and admission results always agree because both derive from
   * this one function; it never mutates anything.
   */
  async resolveCapacity(tx: PrismaTx, brandId: string): Promise<CapacityResult> {
    const subscription = await tx.subscription.findUnique({
      where: { brandId },
    });

    if (!subscription) {
      return { kind: 'missing', brandId };
    }

    if (subscription.seatLimit === UNLIMITED_SEATS) {
      return { kind: 'unlimited', brandId };
    }

    const usedSeats = await tx.membership.count({
      where: { brandId },
    });

    return {
      kind: 'limited',
      brandId,
      seatLimit: subscription.seatLimit,
      usedSeats,
      availableSeats: Math.max(0, subscription.seatLimit - usedSeats),
    };
  }

  async getMemberLimit(tx: PrismaTx, brandId: string): Promise<number> {
    const capacity = await this.resolveCapacity(tx, brandId);

    if (capacity.kind === 'missing') {
      // Legacy compatibility: the operator's backfill reconciliation
      // (BF-047/BF-048 rollout gate) must complete before the strict
      // behavior is enabled. Until then a missing row keeps the
      // legacy unlimited display so existing users are not locked
      // out. resolveCapacityStrict exposes the strict view.
      return UNLIMITED_SEATS;
    }
    if (capacity.kind === 'unlimited') {
      return UNLIMITED_SEATS;
    }
    return capacity.seatLimit;
  }

  async getUsedSeats(tx: PrismaTx, brandId: string): Promise<number> {
    return tx.membership.count({
      where: { brandId },
    });
  }

  async getAvailableSeats(tx: PrismaTx, brandId: string): Promise<number> {
    const capacity = await this.resolveCapacity(tx, brandId);

    if (capacity.kind === 'missing') {
      // Legacy compatibility, see getMemberLimit.
      return UNLIMITED_SEATS;
    }
    if (capacity.kind === 'unlimited') {
      return UNLIMITED_SEATS;
    }
    return capacity.availableSeats;
  }

  async assertAvailableSeat(tx: PrismaTx, brandId: string): Promise<void> {
    const capacity = await this.resolveCapacity(tx, brandId);

    if (capacity.kind === 'missing') {
      // Legacy compatibility: until the operator completes the legacy
      // backfill reconciliation (BF-048 rollout gate), a missing row
      // keeps the legacy admission. The strict rule
      // (assertAvailableSeatStrict) blocks new seats for missing
      // plans and is what ships after backfill.
      return;
    }
    if (capacity.kind === 'unlimited') {
      return;
    }
    if (capacity.availableSeats <= 0) {
      throw new SeatLimitReachedError(brandId);
    }
  }

  /**
   * Strict admission rule (BF-048 target behavior, pending the
   * operator's completed backfill reconciliation before rollout):
   * only an explicit unlimited plan is unlimited; a missing plan
   * never admits a new seat.
   */
  async assertAvailableSeatStrict(tx: PrismaTx, brandId: string): Promise<void> {
    const capacity = await this.resolveCapacity(tx, brandId);

    if (capacity.kind === 'missing') {
      throw new MissingPlanError(brandId);
    }
    if (capacity.kind === 'unlimited') {
      return;
    }
    if (capacity.availableSeats <= 0) {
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
