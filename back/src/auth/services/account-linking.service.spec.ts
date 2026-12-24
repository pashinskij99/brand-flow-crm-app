import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { AccountLinkingService } from './account-linking.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import {
  UnauthorizedException,
  ConflictException,
} from '@nestjs/common';

const payload = {
  userId: 'user-1',
  provider: 'GOOGLE',
  providerAccountId: 'google-123',
  sessionFingerprint: 'fp-abc123',
};

function makePrisma() {
  const prisma = {
    accountLinkingIntent: {
      updateMany: vi.fn(),
      create: vi.fn(),
      findUnique: vi.fn(),
      deleteMany: vi.fn(),
    },
    oAuthAccount: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    $transaction: vi.fn(),
  } as any;
  prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));
  return prisma;
}

describe('AccountLinkingService', () => {
  let service: AccountLinkingService;
  let prisma: ReturnType<typeof makePrisma>;

  beforeEach(async () => {
    vi.restoreAllMocks();
    prisma = makePrisma();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AccountLinkingService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get(AccountLinkingService);
  });

  it('creates an intent and returns the plaintext secret once', async () => {
    prisma.accountLinkingIntent.updateMany.mockResolvedValue({ count: 1 });
    prisma.accountLinkingIntent.create.mockResolvedValue({ id: 'intent-1' });

    const result = await service.createIntent(payload);

    expect(typeof result.secret).toBe('string');
    expect(result.secret.length).toBe(64);
    expect(result.expiresAt).toBeInstanceOf(Date);
    expect(prisma.accountLinkingIntent.deleteMany).toHaveBeenCalledWith({
      where: {
        provider: 'GOOGLE',
        providerAccountId: 'google-123',
        userId: 'user-1',
      },
    });
    expect(prisma.accountLinkingIntent.create).toHaveBeenCalledWith({
      data: {
        secretHash: expect.any(String),
        userId: 'user-1',
        provider: 'GOOGLE',
        providerAccountId: 'google-123',
        sessionFingerprint: 'fp-abc123',
        expiresAt: expect.any(Date),
      },
    });
  });

  it('removes any previous intent for the same pair before creating a new one', async () => {
    prisma.accountLinkingIntent.deleteMany.mockResolvedValue({ count: 1 });
    prisma.accountLinkingIntent.create.mockResolvedValue({ id: 'intent-2' });

    await service.createIntent(payload);

    expect(prisma.accountLinkingIntent.deleteMany).toHaveBeenCalledTimes(1);
  });

  it('peeks an active intent without consuming it', async () => {
    const secret = 'secret-plaintext';
    prisma.accountLinkingIntent.findUnique.mockResolvedValue({
      id: 'intent-1',
      secretHash: 'hash-of-secret',
      consumedAt: null,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      sessionFingerprint: 'fp-abc123',
      userId: 'user-1',
      provider: 'GOOGLE',
      providerAccountId: 'google-123',
    });

    // Mock timingSafeEqual to return true for matching secrets
    vi.spyOn(require('node:crypto'), 'timingSafeEqual').mockReturnValue(true);

    const result = await service.peekIntent(secret, 'fp-abc123');

    expect(result.userId).toBe('user-1');
    expect(result.provider).toBe('GOOGLE');
    expect(result.providerAccountId).toBe('google-123');
    expect(prisma.accountLinkingIntent.findUnique).toHaveBeenCalledWith({
      where: { secretHash: expect.any(String) },
    });
  });

  it('rejects an expired intent', async () => {
    prisma.accountLinkingIntent.findUnique.mockResolvedValue({
      id: 'intent-1',
      secretHash: 'hash',
      consumedAt: null,
      expiresAt: new Date(Date.now() - 1000),
      sessionFingerprint: 'fp-abc123',
      userId: 'user-1',
      provider: 'GOOGLE',
      providerAccountId: 'google-123',
    });

    await expect(
      service.peekIntent('secret', 'fp-abc123'),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects a consumed intent', async () => {
    prisma.accountLinkingIntent.findUnique.mockResolvedValue({
      id: 'intent-1',
      secretHash: 'hash',
      consumedAt: new Date(),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      sessionFingerprint: 'fp-abc123',
      userId: 'user-1',
      provider: 'GOOGLE',
      providerAccountId: 'google-123',
    });

    await expect(
      service.peekIntent('secret', 'fp-abc123'),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects a wrong session fingerprint', async () => {
    prisma.accountLinkingIntent.findUnique.mockResolvedValue({
      id: 'intent-1',
      secretHash: 'hash',
      consumedAt: null,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      sessionFingerprint: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      userId: 'user-1',
      provider: 'GOOGLE',
      providerAccountId: 'google-123',
    });

    await expect(
      service.peekIntent('secret', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('consumes intent and links OAuthAccount atomically', async () => {
    const secret = 'secret-plaintext';
    prisma.accountLinkingIntent.findUnique.mockResolvedValue({
      id: 'intent-1',
      secretHash: 'hash-of-secret',
      consumedAt: null,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      sessionFingerprint: 'fp-abc123',
      userId: 'user-1',
      provider: 'GOOGLE',
      providerAccountId: 'google-123',
    });
    vi.spyOn(require('node:crypto'), 'timingSafeEqual').mockReturnValue(true);
    prisma.accountLinkingIntent.updateMany.mockResolvedValue({ count: 1 });
    prisma.oAuthAccount.findUnique.mockResolvedValue(null);
    prisma.oAuthAccount.create.mockResolvedValue({ id: 'oauth-1' });
    prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));

    const result = await service.consumeIntentAndLink(secret, 'fp-abc123');

    expect(result.userId).toBe('user-1');
    expect(result.provider).toBe('GOOGLE');
    expect(result.providerAccountId).toBe('google-123');
    expect(prisma.accountLinkingIntent.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'intent-1',
        consumedAt: null,
        expiresAt: { gt: expect.any(Date) },
      },
      data: { consumedAt: expect.any(Date) },
    });
    expect(prisma.oAuthAccount.create).toHaveBeenCalledWith({
      data: {
        userId: 'user-1',
        provider: 'GOOGLE',
        providerAccountId: 'google-123',
      },
    });
  });

  it('rejects replay after consumption', async () => {
    const secret = 'secret-plaintext';
    prisma.accountLinkingIntent.findUnique.mockResolvedValue({
      id: 'intent-1',
      secretHash: 'hash',
      consumedAt: null,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      sessionFingerprint: 'fp-abc123',
      userId: 'user-1',
      provider: 'GOOGLE',
      providerAccountId: 'google-123',
    });
    vi.spyOn(require('node:crypto'), 'timingSafeEqual').mockReturnValue(true);
    prisma.accountLinkingIntent.updateMany.mockResolvedValue({ count: 0 }); // already consumed

    await expect(
      service.consumeIntentAndLink(secret, 'fp-abc123'),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects when Google identity already linked to another user', async () => {
    const secret = 'secret-plaintext';
    prisma.accountLinkingIntent.findUnique.mockResolvedValue({
      id: 'intent-1',
      secretHash: 'hash-of-secret',
      consumedAt: null,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      sessionFingerprint: 'fp-abc123',
      userId: 'user-1',
      provider: 'GOOGLE',
      providerAccountId: 'google-123',
    });
    vi.spyOn(require('node:crypto'), 'timingSafeEqual').mockReturnValue(true);
    prisma.accountLinkingIntent.updateMany.mockResolvedValue({ count: 1 });
    prisma.oAuthAccount.findUnique.mockResolvedValue({ userId: 'user-2' });
    prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));

    await expect(
      service.consumeIntentAndLink(secret, 'fp-abc123'),
    ).rejects.toThrow(ConflictException);
  });

  it('is idempotent when already linked to the same user', async () => {
    const secret = 'secret-plaintext';
    prisma.accountLinkingIntent.findUnique.mockResolvedValue({
      id: 'intent-1',
      secretHash: 'hash-of-secret',
      consumedAt: null,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      sessionFingerprint: 'fp-abc123',
      userId: 'user-1',
      provider: 'GOOGLE',
      providerAccountId: 'google-123',
    });
    vi.spyOn(require('node:crypto'), 'timingSafeEqual').mockReturnValue(true);
    prisma.accountLinkingIntent.updateMany.mockResolvedValue({ count: 1 });
    prisma.oAuthAccount.findUnique.mockResolvedValue({ userId: 'user-1' });
    prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));

    const result = await service.consumeIntentAndLink(secret, 'fp-abc123');

    expect(result.userId).toBe('user-1');
    expect(prisma.oAuthAccount.create).not.toHaveBeenCalled();
  });

  it('cancels an outstanding intent', async () => {
    prisma.accountLinkingIntent.updateMany.mockResolvedValue({ count: 1 });

    await service.cancelIntent('secret', 'fp-abc123');

    expect(prisma.accountLinkingIntent.updateMany).toHaveBeenCalledWith({
      where: {
        secretHash: expect.any(String),
        sessionFingerprint: 'fp-abc123',
        consumedAt: null,
      },
      data: { consumedAt: expect.any(Date) },
    });
  });

  it('cleans up expired intents', async () => {
    prisma.accountLinkingIntent.deleteMany.mockResolvedValue({ count: 3 });

    const removed = await service.cleanupExpiredIntents();

    expect(removed).toBe(3);
    expect(prisma.accountLinkingIntent.deleteMany).toHaveBeenCalledWith({
      where: { expiresAt: { lt: expect.any(Date) } },
    });
  });
});
