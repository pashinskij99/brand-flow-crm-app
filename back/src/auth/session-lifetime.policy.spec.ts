import { describe, it, expect, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import {
  buildSessionLifetimePolicy,
  parseDurationMs,
} from './session-lifetime.policy.js';

/**
 * BF step 06 regression: the shared session lifetime policy derives
 * cookie maxAge and DB refresh expiry from the configured JWT TTLs
 * with explicit unit normalization, so they can never drift from the
 * actual token expiries. Non-default TTLs prove the derivation is
 * dynamic, not the old hardcoded 15m/7d constants.
 */

const configWith = (access: string, refresh: string) =>
  new ConfigService({
    JWT_ACCESS_EXPIRES_IN: access,
    JWT_REFRESH_EXPIRES_IN: refresh,
  });

describe('parseDurationMs', () => {
  it('normalizes each supported unit explicitly', () => {
    expect(parseDurationMs('500ms')).toBe(500);
    expect(parseDurationMs('30s')).toBe(30_000);
    expect(parseDurationMs('15m')).toBe(15 * 60_000);
    expect(parseDurationMs('12h')).toBe(12 * 3_600_000);
    expect(parseDurationMs('7d')).toBe(7 * 86_400_000);
  });

  it('rejects invalid or non-positive durations', () => {
    expect(parseDurationMs('15')).toBeNull();
    expect(parseDurationMs('abc')).toBeNull();
    expect(parseDurationMs('')).toBeNull();
    expect(parseDurationMs('-5m')).toBeNull();
  });
});

describe('buildSessionLifetimePolicy', () => {
  it('uses the configured defaults when values are absent', () => {
    const policy = buildSessionLifetimePolicy(new ConfigService({}));
    expect(policy.accessTtlMs).toBe(15 * 60_000);
    expect(policy.refreshTtlMs).toBe(7 * 86_400_000);
  });

  it('derives every lifetime from non-default configured TTLs', () => {
    const policy = buildSessionLifetimePolicy(configWith('45m', '30d'));

    // Access and refresh durations stay distinct.
    expect(policy.accessTtlMs).toBe(45 * 60_000);
    expect(policy.refreshTtlMs).toBe(30 * 86_400_000);

    // Cookie maxAge equals the corresponding JWT TTL — the previous
    // hardcoded 15m/7d cookie constants would have drifted here.
    expect(policy.accessCookieMaxAgeMs).toBe(45 * 60_000);
    expect(policy.refreshCookieMaxAgeMs).toBe(30 * 86_400_000);
  });

  it('derives the DB refresh expiry from the issuance time', () => {
    const policy = buildSessionLifetimePolicy(configWith('15m', '2h'));
    const issuedAt = new Date('2026-12-29T10:00:00.000Z');

    expect(policy.refreshExpiresAt(issuedAt)).toEqual(
      new Date('2026-12-29T12:00:00.000Z'),
    );
  });

  it('fails closed on an invalid configured duration', () => {
    expect(() =>
      buildSessionLifetimePolicy(configWith('not-a-duration', '7d')),
    ).toThrow();
    expect(() =>
      buildSessionLifetimePolicy(configWith('15m', 'banana')),
    ).toThrow();
  });
});

describe('SessionService uses the policy (controlled clock)', () => {
  it('stores the DB refresh expiry derived from the configured TTL, not a hardcoded 7 days', async () => {
    vi.resetModules();
    const { SessionService } = await import('./session.service.js');

    const created: { expiresAt: Date }[] = [];
    const prisma = {
      user: { update: vi.fn().mockResolvedValue({}) },
      refreshTokenSession: {},
      $transaction: vi.fn(),
    } as never;
    const tokenService = {
      generateTokens: vi.fn().mockReturnValue({
        accessToken: 'a',
        refreshToken: 'r',
      }),
      hashRefreshToken: vi.fn().mockReturnValue('hash'),
      verifyRefreshToken: vi.fn(),
    } as never;
    const refreshSessionService = {
      createSession: vi.fn(async (_id: string, _h: string, expiresAt: Date) => {
        created.push({ expiresAt });
        return {};
      }),
    } as never;

    const service = new SessionService(
      prisma,
      tokenService,
      refreshSessionService,
      configWith('15m', '30d'),
    );

    const before = Date.now();
    await service.issueSession({ id: 'u1', memberships: [] });

    // The DB expiry is issuance time + configured refresh TTL (30
    // days), not the old hardcoded 7 days.
    const expectedMin = before + 30 * 86_400_000;
    const expectedMax = Date.now() + 30 * 86_400_000;
    expect(created[0].expiresAt.getTime()).toBeGreaterThanOrEqual(
      expectedMin,
    );
    expect(created[0].expiresAt.getTime()).toBeLessThanOrEqual(expectedMax);
  });
});
