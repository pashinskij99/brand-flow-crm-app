import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  VERIFICATION_TOKEN_COOKIE,
  ACCESS_COOKIE_PATH,
  REFRESH_COOKIE_PATH,
  VERIFICATION_COOKIE_PATH,
  ACCESS_TOKEN_MAX_AGE_MS,
  REFRESH_TOKEN_MAX_AGE_MS,
  getSessionCookieOptions,
  getClearCookieOptions,
  setSessionCookies,
  setVerificationCookie,
  clearSessionCookies,
} from './auth-session-cookies.js';

const cookieCalls = () => {
  const calls: Array<[string, unknown, Record<string, unknown>]> = [];
  const res = {
    cookie: (...args: [string, unknown, Record<string, unknown>]) => {
      calls.push(args);
    },
    clearCookie: (...args: [string, Record<string, unknown>]) => {
      calls.push([args[0], undefined, args[1]]);
    },
  } as any;
  return { res, calls };
};

afterEach(() => {
  vi.unstubAllEnvs();
  delete process.env.COOKIE_DOMAIN;
});

describe('clear options', () => {
  it('matches name and Path without COOKIE_DOMAIN', () => {
    vi.stubEnv('COOKIE_DOMAIN', '');
    const access = getClearCookieOptions(ACCESS_COOKIE_PATH);
    const refresh = getClearCookieOptions(REFRESH_COOKIE_PATH);
    const verification = getClearCookieOptions(VERIFICATION_COOKIE_PATH);

    expect(access).toEqual({
      path: '/',
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
    });
    expect(access).not.toHaveProperty('domain');
    expect(access).not.toHaveProperty('maxAge');
    expect(access).not.toHaveProperty('expires');
    expect(refresh.path).toBe('/auth');
    expect(verification.path).toBe('/auth');
  });

  it('includes the configured Domain when set', () => {
    vi.stubEnv('COOKIE_DOMAIN', 'accounts.example.test');
    const access = getClearCookieOptions(ACCESS_COOKIE_PATH);
    expect(access).toEqual({
      path: '/',
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      domain: 'accounts.example.test',
    });
    expect(access).not.toHaveProperty('maxAge');
    expect(access).not.toHaveProperty('expires');
  });
});

describe('clearSessionCookies', () => {
  it('clears access, refresh and verification with matching names and paths', () => {
    vi.stubEnv('COOKIE_DOMAIN', 'accounts.example.test');
    const { res, calls } = cookieCalls();

    clearSessionCookies(res);

    expect(calls.map((c) => c[0])).toEqual([
      ACCESS_TOKEN_COOKIE,
      REFRESH_TOKEN_COOKIE,
      VERIFICATION_TOKEN_COOKIE,
    ]);
    const [access, refresh, verification] = calls;
    expect(access[2]).toMatchObject({
      path: '/',
      domain: 'accounts.example.test',
    });
    expect(refresh[2]).toMatchObject({
      path: '/auth',
      domain: 'accounts.example.test',
    });
    expect(verification[2]).toMatchObject({
      path: '/auth',
      domain: 'accounts.example.test',
    });
    for (const call of calls) {
      expect(call[2]).not.toHaveProperty('maxAge');
      expect(call[2]).not.toHaveProperty('expires');
    }
  });
});

describe('setSessionCookies / setVerificationCookie', () => {
  it('sets access and refresh with standard lifetimes and paths', () => {
    vi.stubEnv('COOKIE_DOMAIN', 'accounts.example.test');
    const { res, calls } = cookieCalls();

    setSessionCookies(res, { accessToken: 'a', refreshToken: 'r' });

    expect(calls).toHaveLength(2);
    const [access, refresh] = calls;
    expect(access[0]).toBe(ACCESS_TOKEN_COOKIE);
    expect(access[1]).toBe('a');
    expect(access[2]).toEqual({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/',
      maxAge: ACCESS_TOKEN_MAX_AGE_MS,
      domain: 'accounts.example.test',
    });
    expect(refresh[0]).toBe(REFRESH_TOKEN_COOKIE);
    expect(refresh[2]).toEqual({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/auth',
      maxAge: REFRESH_TOKEN_MAX_AGE_MS,
      domain: 'accounts.example.test',
    });
  });

  it('sets the verification cookie with a dynamic maxAge', () => {
    const { res, calls } = cookieCalls();

    setVerificationCookie(res, 'v', 42_000);

    expect(calls).toHaveLength(1);
    const [verification] = calls;
    expect(verification[0]).toBe(VERIFICATION_TOKEN_COOKIE);
    expect(verification[1]).toBe('v');
    expect(verification[2]).toEqual({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/auth',
      maxAge: 42_000,
    });
  });
});

describe('set and clear options stay consistent', () => {
  it('clear options carry the same domain as set options', () => {
    vi.stubEnv('COOKIE_DOMAIN', 'accounts.example.test');
    const setAccess = getSessionCookieOptions(
      ACCESS_TOKEN_MAX_AGE_MS,
      ACCESS_COOKIE_PATH,
    );
    const clearAccess = getClearCookieOptions(ACCESS_COOKIE_PATH);
    expect(setAccess.domain).toBe(clearAccess.domain);
    expect(setAccess.path).toBe(clearAccess.path);
  });
});
