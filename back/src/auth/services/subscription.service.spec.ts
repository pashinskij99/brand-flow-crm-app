import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { SubscriptionService } from './subscription.service.js';
import { PrismaService } from '../../database/prisma.service.js';

const makeTx = (overrides: Record<string, any> = {}) => ({
  membership: {
    count: vi.fn(),
  },
  subscription: {
    findUnique: vi.fn(),
  },
  $queryRawUnsafe: vi.fn(),
  $executeRawUnsafe: vi.fn(),
  ...overrides,
});

describe('SubscriptionService', () => {
  let service: SubscriptionService;
  let tx: any;

  beforeEach(async () => {
    tx = makeTx();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SubscriptionService,
        {
          provide: PrismaService,
          useValue: {
            $transaction: vi.fn(async (fn: any) => fn(tx)),
            ...tx,
          },
        },
      ],
    }).compile();

    service = module.get<SubscriptionService>(SubscriptionService);
  });

  describe('getMemberLimit', () => {
    it('returns unlimited when no subscription exists', async () => {
      tx.subscription.findUnique.mockResolvedValue(null);

      const limit = await service.getMemberLimit(tx, 'brand-1');

      expect(limit).toBe(-1);
    });

    it('returns configured seat limit', async () => {
      tx.subscription.findUnique.mockResolvedValue({
        id: 'sub-1',
        brandId: 'brand-1',
        seatLimit: 10,
      });

      const limit = await service.getMemberLimit(tx, 'brand-1');

      expect(limit).toBe(10);
    });
  });

  describe('getUsedSeats', () => {
    it('returns membership count', async () => {
      tx.membership.count.mockResolvedValue(3);

      const used = await service.getUsedSeats(tx, 'brand-1');

      expect(used).toBe(3);
      expect(tx.membership.count).toHaveBeenCalledWith({
        where: { brandId: 'brand-1' },
      });
    });
  });

  describe('getAvailableSeats', () => {
    it('returns unlimited when plan is unlimited', async () => {
      tx.subscription.findUnique.mockResolvedValue(null);
      tx.membership.count.mockResolvedValue(100);

      const available = await service.getAvailableSeats(tx, 'brand-1');

      expect(available).toBe(-1);
    });

    it('returns remaining seats', async () => {
      tx.subscription.findUnique.mockResolvedValue({
        id: 'sub-1',
        brandId: 'brand-1',
        seatLimit: 5,
      });
      tx.membership.count.mockResolvedValue(2);

      const available = await service.getAvailableSeats(tx, 'brand-1');

      expect(available).toBe(3);
    });

    it('returns zero when at limit', async () => {
      tx.subscription.findUnique.mockResolvedValue({
        id: 'sub-1',
        brandId: 'brand-1',
        seatLimit: 5,
      });
      tx.membership.count.mockResolvedValue(5);

      const available = await service.getAvailableSeats(tx, 'brand-1');

      expect(available).toBe(0);
    });

    it('returns zero when over limit', async () => {
      tx.subscription.findUnique.mockResolvedValue({
        id: 'sub-1',
        brandId: 'brand-1',
        seatLimit: 5,
      });
      tx.membership.count.mockResolvedValue(7);

      const available = await service.getAvailableSeats(tx, 'brand-1');

      expect(available).toBe(0);
    });
  });

  describe('assertAvailableSeat', () => {
    it('passes when seats are available', async () => {
      tx.subscription.findUnique.mockResolvedValue({
        id: 'sub-1',
        brandId: 'brand-1',
        seatLimit: 5,
      });
      tx.membership.count.mockResolvedValue(2);

      await expect(
        service.assertAvailableSeat(tx, 'brand-1'),
      ).resolves.toBeUndefined();
    });

    it('passes for unlimited plan', async () => {
      tx.subscription.findUnique.mockResolvedValue(null);
      tx.membership.count.mockResolvedValue(100);

      await expect(
        service.assertAvailableSeat(tx, 'brand-1'),
      ).resolves.toBeUndefined();
    });

    it('throws SEAT_LIMIT_REACHED when no seats available', async () => {
      tx.subscription.findUnique.mockResolvedValue({
        id: 'sub-1',
        brandId: 'brand-1',
        seatLimit: 5,
      });
      tx.membership.count.mockResolvedValue(5);

      await expect(
        service.assertAvailableSeat(tx, 'brand-1'),
      ).rejects.toMatchObject({
        code: 'SEAT_LIMIT_REACHED',
        name: 'SeatLimitReachedError',
      });
      try {
        await service.assertAvailableSeat(tx, 'brand-1');
        expect.unreachable();
      } catch (error: any) {
        expect(error.getStatus()).toBe(409);
      }
    });

    it('throws when over limit', async () => {
      tx.subscription.findUnique.mockResolvedValue({
        id: 'sub-1',
        brandId: 'brand-1',
        seatLimit: 5,
      });
      tx.membership.count.mockResolvedValue(6);

      await expect(
        service.assertAvailableSeat(tx, 'brand-1'),
      ).rejects.toMatchObject({
        code: 'SEAT_LIMIT_REACHED',
      });
    });
  });

  describe('acquireBrandLock', () => {
    it('calls pg_advisory_xact_lock with brand hash', async () => {
      tx.$executeRawUnsafe.mockResolvedValue([]);

      await service.acquireBrandLock(tx, 'brand-1');

      expect(tx.$executeRawUnsafe).toHaveBeenCalledWith(
        'SELECT pg_advisory_xact_lock($1)',
        expect.any(Number),
      );
    });

    it('uses consistent hash for same brandId', async () => {
      tx.$executeRawUnsafe.mockResolvedValue([]);

      await service.acquireBrandLock(tx, 'brand-1');
      await service.acquireBrandLock(tx, 'brand-1');

      const calls = tx.$executeRawUnsafe.mock.calls;
      expect(calls[0][1]).toBe(calls[1][1]);
    });

    it('uses different hash for different brandIds', async () => {
      tx.$executeRawUnsafe.mockResolvedValue([]);

      await service.acquireBrandLock(tx, 'brand-1');
      await service.acquireBrandLock(tx, 'brand-2');

      const calls = tx.$executeRawUnsafe.mock.calls;
      expect(calls[0][1]).not.toBe(calls[1][1]);
    });
  });

  describe('owner occupies a seat', () => {
    it('counts owner membership as a used seat', async () => {
      tx.subscription.findUnique.mockResolvedValue({
        id: 'sub-1',
        brandId: 'brand-1',
        seatLimit: 1,
      });
      tx.membership.count.mockResolvedValue(1); // owner membership exists

      const available = await service.getAvailableSeats(tx, 'brand-1');

      expect(available).toBe(0);

      await expect(
        service.assertAvailableSeat(tx, 'brand-1'),
      ).rejects.toMatchObject({
        code: 'SEAT_LIMIT_REACHED',
      });
    });
  });

  describe('pending invitations do not count as seats', () => {
    it('does not count pending invites toward seat usage', async () => {
      tx.subscription.findUnique.mockResolvedValue({
        id: 'sub-1',
        brandId: 'brand-1',
        seatLimit: 1,
      });
      tx.membership.count.mockResolvedValue(0); // no memberships, only invites

      const available = await service.getAvailableSeats(tx, 'brand-1');

      expect(available).toBe(1);

      await expect(
        service.assertAvailableSeat(tx, 'brand-1'),
      ).resolves.toBeUndefined();
    });
  });
});
