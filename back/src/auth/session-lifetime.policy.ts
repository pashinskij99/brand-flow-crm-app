import { ConfigService } from '@nestjs/config';

/**
 * Shared, validated session lifetime policy.
 *
 * Every session credential derives its lifetime from the same
 * configured JWT TTLs, so the access/refresh cookie maxAge and the DB
 * refresh-session expiry can never drift from the actual token
 * expiries:
 *
 * - access cookie maxAge  = access JWT TTL
 * - refresh cookie maxAge = refresh JWT TTL
 * - DB refresh expiry     = refresh JWT TTL (from the issuance time)
 *
 * Units are normalized explicitly: jsonwebtoken accepts vercel/ms
 * strings ('15m', '7d'); cookies and Date arithmetic need
 * milliseconds. Verification and OAuth-state TTLs are intentionally
 * NOT covered here — they keep their own dedicated configuration.
 */

const DEFAULT_ACCESS_TTL = '15m';
const DEFAULT_REFRESH_TTL = '7d';

/** Parses a vercel/ms-style duration string into milliseconds. */
export function parseDurationMs(value: string): number | null {
  const match = /^(\d+)\s*(ms|s|m|h|d)$/.exec(value.trim());
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = match[2];
  const multipliers: Record<string, number> = {
    ms: 1,
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return amount * multipliers[unit];
}

export interface SessionLifetimePolicy {
  /** Access JWT TTL in milliseconds. */
  readonly accessTtlMs: number;
  /** Refresh JWT TTL in milliseconds. */
  readonly refreshTtlMs: number;
  /** Cookie maxAge for the access token (equals the access TTL). */
  readonly accessCookieMaxAgeMs: number;
  /** Cookie maxAge for the refresh token (equals the refresh TTL). */
  readonly refreshCookieMaxAgeMs: number;
  /** DB expiry for a refresh session, derived from an issuance time. */
  refreshExpiresAt(issuedAt: Date): Date;
}

export function buildSessionLifetimePolicy(
  configService: ConfigService,
): SessionLifetimePolicy {
  const accessRaw =
    configService.get<string>('JWT_ACCESS_EXPIRES_IN') ?? DEFAULT_ACCESS_TTL;
  const refreshRaw =
    configService.get<string>('JWT_REFRESH_EXPIRES_IN') ?? DEFAULT_REFRESH_TTL;

  const accessTtlMs = parseDurationMs(accessRaw);
  const refreshTtlMs = parseDurationMs(refreshRaw);

  if (accessTtlMs === null || accessTtlMs <= 0) {
    throw new Error('JWT_ACCESS_EXPIRES_IN is not a valid duration');
  }
  if (refreshTtlMs === null || refreshTtlMs <= 0) {
    throw new Error('JWT_REFRESH_EXPIRES_IN is not a valid duration');
  }

  return {
    accessTtlMs,
    refreshTtlMs,
    accessCookieMaxAgeMs: accessTtlMs,
    refreshCookieMaxAgeMs: refreshTtlMs,
    refreshExpiresAt: (issuedAt: Date) =>
      new Date(issuedAt.getTime() + refreshTtlMs),
  };
}
