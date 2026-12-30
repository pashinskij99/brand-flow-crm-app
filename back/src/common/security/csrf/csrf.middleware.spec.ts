import { describe, expect, it } from 'vitest';
import { NextFunction, Request, Response } from 'express';
import { HttpExceptionFilter } from '../../filters/http-exception.filter.js';
import {
  CSRF_ERROR_CODE,
  CsrfMiddleware,
} from './csrf.middleware.js';

const run = (method: string, path: string, headers: Record<string, string>, cookies?: Record<string, string>) => {
  const middleware = new CsrfMiddleware();
  const req = {
    method,
    path,
    headers,
    cookies,
  } as unknown as Request;
  let nextCalled = false;
  const next = (() => {
    nextCalled = true;
  }) as NextFunction;
  let thrown: unknown = null;
  try {
    middleware.use(req, {} as Response, next);
  } catch (e) {
    thrown = e;
  }
  return { nextCalled, thrown };
};

describe('CsrfMiddleware', () => {
  it('passes safe methods without a token', () => {
    const { nextCalled, thrown } = run('GET', '/auth/me', {});
    expect(nextCalled).toBe(true);
    expect(thrown).toBeNull();
  });

  it('passes exempted public paths on state-changing methods', () => {
    const { nextCalled, thrown } = run('POST', '/auth/login', {});
    expect(nextCalled).toBe(true);
    expect(thrown).toBeNull();
  });

  it('rejects a missing pair with 403 and the stable CSRF code', () => {
    const { nextCalled, thrown } = run('POST', '/brands/b1/invitations', {});
    expect(nextCalled).toBe(false);
    const err = thrown as { getStatus(): number; getResponse(): unknown; code?: string };
    expect(err.getStatus()).toBe(403);
    expect(err.code).toBe(CSRF_ERROR_CODE);
    expect(err.getResponse()).toMatchObject({ message: 'CSRF token validation failed' });
  });

  it('rejects a mismatched pair with 403 and the stable CSRF code', () => {
    const { nextCalled, thrown } = run(
      'POST',
      '/brands/b1/invitations',
      { 'x-csrf-token': 'header-token' },
      { csrf_token: 'cookie-token' },
    );
    expect(nextCalled).toBe(false);
    const err = thrown as { getStatus(): number; code?: string };
    expect(err.getStatus()).toBe(403);
    expect(err.code).toBe(CSRF_ERROR_CODE);
  });

  it('passes a matching pair', () => {
    const { nextCalled, thrown } = run(
      'POST',
      '/brands/b1/invitations',
      { 'x-csrf-token': 'tok' },
      { csrf_token: 'tok' },
    );
    expect(nextCalled).toBe(true);
    expect(thrown).toBeNull();
  });

  it('serializes the code through the global exception filter', () => {
    const { thrown } = run('POST', '/brands/b1/invitations', {});
    const filter = new HttpExceptionFilter();
    let status = 0;
    let body: Record<string, unknown> = {};
    const res = {
      status: (code: number) => ({
        json: (payload: Record<string, unknown>) => {
          status = code;
          body = payload;
        },
      }),
    } as never;
    const host = {
      switchToHttp: () => ({ getResponse: () => res, getRequest: () => ({}) }),
    } as never;
    filter.catch(thrown as never, host);
    expect(status).toBe(403);
    expect(body.code).toBe(CSRF_ERROR_CODE);
    expect(body.statusCode).toBe(403);
  });

  // BF-013 characterization: these tests document TODAY's behavior while
  // the session-binding design gate is pending. They are not an
  // endorsement; the cross-session case is the exact gap BF-013 must
  // close once an independent design is approved.

  it('characterization: a pair issued in another browser session currently passes (BF-013 gap)', () => {
    // The pair is not bound to any session: a token acquired by session A
    // validates for session B. This documents the finding, not approval.
    const { nextCalled, thrown } = run(
      'POST',
      '/brands/b1/invitations',
      { 'x-csrf-token': 'session-a-token' },
      { csrf_token: 'session-a-token' },
    );
    expect(nextCalled).toBe(true);
    expect(thrown).toBeNull();
  });

  it('characterization: a pre-login pair remains valid after logout (BF-013 gap)', () => {
    // No rotation happens at identity transitions today.
    const { nextCalled } = run(
      'POST',
      '/brands/b1/invitations',
      { 'x-csrf-token': 'pre-login-token' },
      { csrf_token: 'pre-login-token' },
    );
    expect(nextCalled).toBe(true);
  });

  it('rejection happens before any downstream handler (no next() on failure)', () => {
    const { nextCalled } = run(
      'POST',
      '/brands/b1/invitations',
      { 'x-csrf-token': 'header' },
      { csrf_token: 'different' },
    );
    // next() was never called: no controller, service or persistence
    // can run for a rejected pair.
    expect(nextCalled).toBe(false);
  });

  it('exempt paths cover the pre-auth and recovery flows', () => {
    const exempt = [
      ['POST', '/auth/login'],
      ['POST', '/auth/register'],
      ['POST', '/auth/forgot-password'],
      ['POST', '/auth/reset-password'],
      ['POST', '/auth/resend-verification'],
      ['POST', '/auth/verify-email'],
      ['GET', '/auth/google'],
      ['GET', '/auth/google/callback'],
    ];
    for (const [method, path] of exempt) {
      const { nextCalled, thrown } = run(method, path, {});
      expect(nextCalled).toBe(true);
      expect(thrown).toBeNull();
    }
  });

  it('restricted verification-session writes are protected', () => {
    // verification-status is a GET (safe), but resend-verification is
    // exempt while POST /auth/verify-email is exempt too; the protected
    // surface starts with authenticated account and tenant writes.
    const { nextCalled } = run('POST', '/auth/change-password', {});
    expect(nextCalled).toBe(false);
  });
});
