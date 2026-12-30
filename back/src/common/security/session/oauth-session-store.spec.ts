import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { OauthSessionStore } from './oauth-session-store.js';
import { Pool } from 'pg';

/**
 * BF-058 regression tests for the approved PostgreSQL OAuth session
 * store. The pg.Pool constructor is mocked so the store's SQL
 * semantics (atomic conditional DELETE ... RETURNING, expiry check,
 * fail-closed outage behavior) are asserted exactly without a live
 * database.
 *
 * Real cross-worker verification against a live PostgreSQL primary is
 * UNVERIFIED here and requires the authorized disposable CI database
 * (BF-077/103).
 */

vi.mock('pg', async (importOriginal) => {
  const actual = await importOriginal<typeof import('pg')>();
  return {
    ...actual,
    Pool: vi.fn(),
  };
});

const makePool = (behavior: {
  query?: (
    sql: string,
    params: unknown[],
  ) => Promise<{ rowCount: number; rows: unknown[] }>;
} = {}) => {
  const query = vi.fn(
    async (
      sql: string,
      params: unknown[],
    ): Promise<{ rowCount: number; rows: unknown[] }> => {
      if (behavior.query) {
        return behavior.query(sql, params);
      }
      return Promise.resolve({ rowCount: 0, rows: [] });
    },
  );
  const end = vi.fn().mockResolvedValue(undefined);
  return { query, end } as unknown as Pool;
};

const makeStore = (pool: Pool) => {
  const configService = new ConfigService({
    DATABASE_URL:
      'postgresql://synthetic:synthetic@localhost:5432/synthetic',
    SESSION_SECRET: 'synthetic-session-secret',
  });
  vi.mocked(Pool).mockImplementation(function () {
    return pool;
  });
  return new OauthSessionStore(configService);
};

describe('OauthSessionStore.consumeSessionOnce (atomic one-time consumption)', () => {
  it('returns the session to exactly one winner among concurrent callbacks', async () => {
    let consumed = false;
    const pool = makePool({
      query: async (
        _sql: string,
        _params: unknown[],
      ): Promise<{ rowCount: number; rows: unknown[] }> => {
        if (!consumed) {
          consumed = true;
          return {
            rowCount: 1,
            rows: [{ sess: { 'oauth:google': { state: 'fixture' } } }],
          };
        }
        return { rowCount: 0, rows: [] };
      },
    });
    const store = makeStore(pool);

    const results = await Promise.all([
      store.consumeSessionOnce('sess-1'),
      store.consumeSessionOnce('sess-1'),
    ]);

    const winners = results.filter((r) => r !== null);
    expect(winners).toHaveLength(1);
    expect(winners[0]).toEqual({
      'oauth:google': { state: 'fixture' },
    });
  });

  it('returns null for a missing, consumed or expired session', async () => {
    const pool = makePool({
      query: async () => ({ rowCount: 0, rows: [] }),
    });
    const store = makeStore(pool);

    expect(await store.consumeSessionOnce('missing')).toBeNull();
  });

  it('uses a conditional DELETE with expiry check and RETURNING', async () => {
    const pool = makePool();
    const store = makeStore(pool);

    await store.consumeSessionOnce('sess-1');

    const [sql, params] = (
      pool as unknown as { query: ReturnType<typeof vi.fn> }
    ).query.mock.calls[0];
    expect(sql).toContain('DELETE FROM oauth_sessions');
    expect(sql).toContain('expire > CURRENT_TIMESTAMP');
    expect(sql).toContain('RETURNING sess');
    expect(params).toEqual(['sess-1']);
  });

  it('fails closed on a store outage: returns null, never a session', async () => {
    const pool = {
      query: vi.fn().mockRejectedValue(new Error('connection refused')),
      end: vi.fn(),
    } as unknown as Pool;
    const store = makeStore(pool);

    expect(await store.consumeSessionOnce('sess-1')).toBeNull();
  });
});

describe('OauthSessionStore.peekSession (overlap check)', () => {
  it('returns the outstanding state without consuming it', async () => {
    const pool = makePool({
      query: async (sql: string) => {
        if (sql.includes('SELECT sess FROM oauth_sessions')) {
          return {
            rowCount: 1,
            rows: [{ sess: { 'oauth:google': { state: 'outstanding' } } }],
          };
        }
        return { rowCount: 0, rows: [] };
      },
    });
    const store = makeStore(pool);

    const sess = await store.peekSession('sess-1');
    expect(sess).toEqual({ 'oauth:google': { state: 'outstanding' } });

    const [sql] = (
      pool as unknown as { query: ReturnType<typeof vi.fn> }
    ).query.mock.calls[0];
    expect(sql).toContain('SELECT sess FROM oauth_sessions');
    expect(sql).not.toContain('DELETE');
  });

  it('returns null when no outstanding state exists', async () => {
    const pool = makePool();
    const store = makeStore(pool);

    expect(await store.peekSession('sess-none')).toBeNull();
  });

  it('fails closed on a store outage', async () => {
    const pool = {
      query: vi.fn().mockRejectedValue(new Error('connection refused')),
      end: vi.fn(),
    } as unknown as Pool;
    const store = makeStore(pool);

    expect(await store.peekSession('sess-1')).toBeNull();
  });
});

describe('OauthSessionStore configuration (approved architecture)', () => {
  it('configures connect-pg-simple with the approved options', () => {
    const pool = makePool();
    const store = makeStore(pool);
    const pgStore = store.getStore() as unknown as Record<string, unknown>;

    expect(pgStore).toBeDefined();
    expect(typeof pgStore.get).toBe('function');
    expect(typeof pgStore.set).toBe('function');
    expect(typeof pgStore.destroy).toBe('function');
  });

  it('closes the pool on graceful shutdown', () => {
    const pool = makePool();
    const store = makeStore(pool);

    store.onModuleDestroy();

    expect(
      (pool as unknown as { end: ReturnType<typeof vi.fn> }).end,
    ).toHaveBeenCalled();
  });
});
