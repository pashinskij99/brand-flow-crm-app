import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';
import connectPgSimple from 'connect-pg-simple';
import session from 'express-session';

/**
 * BF-058 approved architecture: PostgreSQL as the shared OAuth session
 * storage via connect-pg-simple. Multiple NestJS workers share the same
 * PostgreSQL primary; the session secret is shared; the dedicated
 * oauth_sessions table is created by an explicit additive migration
 * (automatic runtime table creation is disabled).
 *
 * Failure policy: fail closed. When the store is unavailable the
 * session middleware surfaces a sanitized recoverable error; no
 * authentication credentials are ever issued without successful OAuth
 * state verification, and there is no in-memory fallback.
 */
@Injectable()
export class OauthSessionStore implements OnModuleDestroy {
  private readonly logger = new Logger(OauthSessionStore.name);
  private readonly pool: Pool;
  private readonly store: session.Store;

  constructor(private readonly configService: ConfigService) {
    const databaseUrl = configService.getOrThrow<string>('DATABASE_URL');

    // Connection pooling: one pool per worker process, shared by all
    // requests on that worker. Graceful shutdown closes the pool in
    // onModuleDestroy.
    this.pool = new Pool({
      connectionString: databaseUrl,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });

    const PGStore = connectPgSimple(session);

    this.store = new PGStore({
      pool: this.pool,
      // Dedicated table created by the explicit migration; the adapter
      // must never create it at runtime.
      tableName: 'oauth_sessions',
      createTableIfMissing: false,
      // 10-minute OAuth session lifetime (approved).
      ttl: 10 * 60,
      // Expired session cleanup enabled (approved).
      pruneSessionInterval: 60_000,
      // Sanitized error logging only: never log session contents or
      // credentials.
      errorLog: (..._args: unknown[]) => {
        this.logger.error('oauth_session_store_error');
      },
    });
  }

  /** The configured express-session Store for the session middleware. */
  getStore(): session.Store {
    return this.store;
  }

  /**
   * Peek at an existing OAuth session without consuming it. Used by the
   * overlap check on the OAuth start route: an outstanding state in the
   * same browser session means a new start must be rejected with 409
   * without overwriting the valid attempt.
   */
  async peekSession(sid: string): Promise<session.SessionData | null> {
    try {
      const result = await this.pool.query(
        `SELECT sess FROM oauth_sessions
         WHERE sid = $1 AND expire > CURRENT_TIMESTAMP`,
        [sid],
      );
      if (result.rowCount === 0) {
        return null;
      }
      return result.rows[0].sess as session.SessionData;
    } catch {
      // Store outage: fail closed. The caller treats this as "no valid
      // state" and the start is rejected.
      return null;
    }
  }

  /**
   * Atomic one-time consumption of an OAuth session row (BF-058
   * security requirement). connect-pg-simple's get/destroy are
   * separate statements, so two concurrent callbacks on different
   * workers could both read the same state before either destroys it.
   * This single conditional DELETE returns the session only to the
   * one winner: the row is removed and returned atomically, so the
   * loser sees nothing. Mirrors the conditional-update pattern of
   * AccountLinkingIntent using only approved primitives (SQL DELETE
   * ... RETURNING).
   *
   * Returns null when the session is missing, already consumed or
   * expired — the caller must then fail closed (no credentials).
   */
  async consumeSessionOnce(
    sid: string,
  ): Promise<session.SessionData | null> {
    try {
      const result = await this.pool.query(
        `DELETE FROM oauth_sessions
         WHERE sid = $1 AND expire > CURRENT_TIMESTAMP
         RETURNING sess`,
        [sid],
      );

      if (result.rowCount === 0) {
        return null;
      }
      return result.rows[0].sess as session.SessionData;
    } catch {
      // Store outage: fail closed.
      return null;
    }
  }

  /** Graceful shutdown: close the connection pool. */
  onModuleDestroy(): void {
    this.pool.end().catch(() => {
      this.logger.error('oauth_session_pool_close_failed');
    });
  }
}
