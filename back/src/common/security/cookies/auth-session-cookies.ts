import type { Response } from 'express';

export const ACCESS_TOKEN_COOKIE = 'access_token';
export const REFRESH_TOKEN_COOKIE = 'refresh_token';
export const VERIFICATION_TOKEN_COOKIE = 'verification_token';

export const ACCESS_COOKIE_PATH = '/';
// Scoped to /auth (not /auth/refresh or /auth/verify-email) so the
// browser-scoped /api/auth cookie reaches refresh, logout,
// verification-status and resend-verification alike.
export const REFRESH_COOKIE_PATH = '/auth';
export const VERIFICATION_COOKIE_PATH = '/auth';

// Fallback lifetimes matching the configured JWT defaults (15m/7d).
// Production callers pass the shared validated lifetime policy values
// so cookie maxAge always equals the actual JWT TTLs; these constants
// only keep the module usable standalone (e.g. in unit tests).
export const ACCESS_TOKEN_MAX_AGE_MS = 15 * 60 * 1000; // 15 minutes
export const REFRESH_TOKEN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

type SameSite = boolean | 'none' | 'lax' | 'strict';

export interface SessionCookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: SameSite;
  path: string;
  maxAge: number;
  domain?: string;
}

/**
 * Cookie options for session cookies. Mirrors the previous inline
 * configuration exactly: HttpOnly, Secure and SameSite=None in
 * production (Lax otherwise), optional COOKIE_DOMAIN.
 */
export function getSessionCookieOptions(
  maxAge: number,
  path: string,
): SessionCookieOptions {
  const isProduction = process.env.NODE_ENV === 'production';
  const domain = process.env.COOKIE_DOMAIN || undefined;

  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: (isProduction ? 'none' : 'lax') as SameSite,
    path,
    maxAge,
    ...(domain ? { domain } : {}),
  };
}

/**
 * Options used when clearing a session cookie. Matches the cookie's
 * name, Path and optional Domain so the browser clears the exact
 * cookie that was set. No maxAge or expires: clearCookie only needs
 * the identifying attributes.
 */
export function getClearCookieOptions(path: string) {
  const isProduction = process.env.NODE_ENV === 'production';
  const domain = process.env.COOKIE_DOMAIN || undefined;

  return {
    path,
    httpOnly: true,
    secure: isProduction,
    sameSite: (isProduction ? 'none' : 'lax') as SameSite,
    ...(domain ? { domain } : {}),
  };
}

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
}

export interface SessionCookieLifetimes {
  /** Access cookie maxAge; equals the access JWT TTL. */
  accessMaxAgeMs: number;
  /** Refresh cookie maxAge; equals the refresh JWT TTL. */
  refreshMaxAgeMs: number;
}

/**
 * Sets the access and refresh session cookies. The lifetimes come from
 * the shared validated session lifetime policy so each cookie maxAge
 * is derived from the corresponding JWT TTL and can never drift from
 * the actual token expiry.
 */
export function setSessionCookies(
  res: Response,
  tokens: SessionTokens,
  lifetimes: SessionCookieLifetimes = {
    accessMaxAgeMs: ACCESS_TOKEN_MAX_AGE_MS,
    refreshMaxAgeMs: REFRESH_TOKEN_MAX_AGE_MS,
  },
): void {
  res.cookie(
    ACCESS_TOKEN_COOKIE,
    tokens.accessToken,
    getSessionCookieOptions(
      lifetimes.accessMaxAgeMs,
      ACCESS_COOKIE_PATH,
    ),
  );
  res.cookie(
    REFRESH_TOKEN_COOKIE,
    tokens.refreshToken,
    getSessionCookieOptions(
      lifetimes.refreshMaxAgeMs,
      REFRESH_COOKIE_PATH,
    ),
  );
}

/** Sets the restricted verification session cookie for pending users. */
export function setVerificationCookie(
  res: Response,
  token: string,
  maxAge: number,
): void {
  res.cookie(
    VERIFICATION_TOKEN_COOKIE,
    token,
    getSessionCookieOptions(maxAge, VERIFICATION_COOKIE_PATH),
  );
}

/** Clears access, refresh and verification session cookies. */
export function clearSessionCookies(res: Response): void {
  res.clearCookie(ACCESS_TOKEN_COOKIE, getClearCookieOptions(ACCESS_COOKIE_PATH));
  res.clearCookie(
    REFRESH_TOKEN_COOKIE,
    getClearCookieOptions(REFRESH_COOKIE_PATH),
  );
  res.clearCookie(
    VERIFICATION_TOKEN_COOKIE,
    getClearCookieOptions(VERIFICATION_COOKIE_PATH),
  );
}
