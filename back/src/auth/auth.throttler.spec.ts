import { Test, TestingModule } from '@nestjs/testing';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { ThrottlerGuard } from '@nestjs/throttler';
import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { UsersService } from '../users/users.service.js';
import { AccountLinkingService } from './services/account-linking.service.js';

/**
 * Regression tests for authentication rate limiting. Uses low test-only
 * limits and the real ThrottlerGuard to assert 429 at the threshold,
 * per-client buckets and spoofed-header resistance.
 */

const TEST_LIMIT = 3;

// A handler reference used only for metadata lookup; never invoked.
const handlerRef: () => void = Object.getOwnPropertyDescriptor(
  AuthController.prototype,
  'me',
)!.value;
const TEST_TTL = 60_000;

const makeContext = (ip: string, headers: Record<string, string> = {}) => {
  const req = {
    ip,
    headers,
    method: 'GET',
    path: '/auth/me',
    cookies: {},
    get: (name: string) => headers[name.toLowerCase()],
  };
  const res = {
    header: vi.fn(),
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  };
  const ctx = {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    getHandler: () => handlerRef,
    getClass: () => AuthController,
    getArgByIndex: () => req,
    getArgs: () => [req, res],
    getType: () => 'http',
  } as unknown as ExecutionContext;
  return { ctx, req, res };
};

describe('AuthController rate limiting', () => {
  let guard: ThrottlerGuard;
  let module: TestingModule;

  beforeEach(async () => {
    vi.resetModules();
    // Fresh in-memory throttler storage per test with low limits.
    const { ThrottlerModule: FreshModule } =
      await import('@nestjs/throttler');
    module = await Test.createTestingModule({
      imports: [
        FreshModule.forRoot({
          throttlers: [{ name: 'default', ttl: TEST_TTL, limit: TEST_LIMIT }],
        }),
      ],
      providers: [
        ThrottlerGuard,
        Reflector,
        { provide: AuthService, useValue: {} },
        { provide: UsersService, useValue: {} },
        { provide: AccountLinkingService, useValue: {} },
      ],
    }).compile();
    guard = module.get(ThrottlerGuard);
  });

  it('returns 429 once the low test limit is reached', async () => {
    const { ctx } = makeContext('10.0.0.1');
    const results: boolean[] = [];
    for (let i = 0; i < TEST_LIMIT + 1; i++) {
      try {
        results.push(await guard.canActivate(ctx));
      } catch (e) {
        results.push(false);
        expect((e as { getStatus?: () => number }).getStatus?.()).toBe(429);
      }
    }
    // First TEST_LIMIT pass; the next is throttled.
    expect(results.filter(Boolean)).toHaveLength(TEST_LIMIT);
    expect(results.filter((r) => !r)).toHaveLength(1);
  });

  it('keeps independent buckets for two clients', async () => {
    const clientA = makeContext('10.0.0.1');
    const clientB = makeContext('10.0.0.2');

    // Client A exhausts its bucket.
    for (let i = 0; i < TEST_LIMIT; i++) {
      await guard.canActivate(clientA.ctx);
    }
    await expect(guard.canActivate(clientA.ctx)).rejects.toMatchObject({
      status: 429,
    });

    // Client B is unaffected.
    await expect(guard.canActivate(clientB.ctx)).resolves.toBe(true);
  });

  it('does not reset the counter from spoofed X-Forwarded-For headers', async () => {
    const { ctx } = makeContext('10.0.0.1');
    for (let i = 0; i < TEST_LIMIT; i++) {
      await guard.canActivate(ctx);
    }

    // Same socket IP with a spoofed forwarding header must still be
    // throttled: the tracker uses req.ip, which does not change.
    const spoofed = makeContext('10.0.0.1', {
      'x-forwarded-for': '203.0.113.99',
      'x-real-ip': '203.0.113.99',
    });
    await expect(guard.canActivate(spoofed.ctx)).rejects.toMatchObject({
      status: 429,
    });
  });

  it('tracks by socket address, not by spoofable header value', async () => {
    // Two different socket IPs with identical spoofed headers are
    // still independent buckets.
    const a = makeContext('10.0.0.1', { 'x-forwarded-for': '1.2.3.4' });
    const b = makeContext('10.0.0.2', { 'x-forwarded-for': '1.2.3.4' });

    for (let i = 0; i < TEST_LIMIT; i++) {
      await guard.canActivate(a.ctx);
    }
    await expect(guard.canActivate(a.ctx)).rejects.toMatchObject({
      status: 429,
    });
    await expect(guard.canActivate(b.ctx)).resolves.toBe(true);
  });

  it('two distinct clients behind one proxy socket address share one bucket (proxy collapse)', async () => {
    // The Next proxy forwards no client-identity header and Nest does
    // not trust proxy headers, so every browser request reaches Nest
    // with the proxy's socket address. Two distinct external clients
    // therefore draw from the same throttler bucket per endpoint.
    const proxyIp = '10.0.0.50';
    const clientA = makeContext(proxyIp, { 'x-forwarded-for': '203.0.113.10' });
    const clientB = makeContext(proxyIp, { 'x-forwarded-for': '203.0.113.20' });

    // Client A exhausts the shared bucket.
    for (let i = 0; i < TEST_LIMIT; i++) {
      await guard.canActivate(clientA.ctx);
    }
    await expect(guard.canActivate(clientA.ctx)).rejects.toMatchObject({
      status: 429,
    });

    // Client B is throttled too — same socket address, same bucket,
    // even though its forwarded-for differs.
    await expect(guard.canActivate(clientB.ctx)).rejects.toMatchObject({
      status: 429,
    });
  });
});
