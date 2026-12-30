import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../database/prisma.service.js';
import { TokenService } from './token.service.js';
import { RefreshSessionService } from './refresh-session.service.js';
import { AuthenticatedUser, BrandMembership } from './auth.types.js';
import {
  buildSessionLifetimePolicy,
  type SessionLifetimePolicy,
} from './session-lifetime.policy.js';

@Injectable()
export class SessionService {
  private readonly lifetimePolicy: SessionLifetimePolicy;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokenService: TokenService,
    private readonly refreshSessionService: RefreshSessionService,
    configService: ConfigService,
  ) {
    // Shared validated lifetime policy: the DB refresh expiry is
    // derived from the configured refresh JWT TTL, never hardcoded.
    this.lifetimePolicy = buildSessionLifetimePolicy(configService);
  }

  async issueSession(user: any) {
    const issuedAt = new Date();
    const tokens = this.tokenService.generateTokens(user.id);
    const refreshTokenHash = this.tokenService.hashRefreshToken(
      tokens.refreshToken,
    );
    const refreshExpiresAt = this.lifetimePolicy.refreshExpiresAt(issuedAt);

    await this.refreshSessionService.createSession(
      user.id,
      refreshTokenHash,
      refreshExpiresAt,
    );

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: issuedAt },
    });

    return this.buildAuthenticatedResponse(user, tokens);
  }

  async rotateRefreshToken(refreshToken: string) {
    // Credential-level failures (malformed, wrong secret, expired JWT)
    // map to the standard auth rejection. jsonwebtoken errors are not
    // Nest exceptions, so they are translated explicitly rather than
    // surfacing as 500s.
    let payload;
    try {
      payload = this.tokenService.verifyRefreshToken(refreshToken);
    } catch (error) {
      if (
        error instanceof UnauthorizedException ||
        (error instanceof Error &&
          ['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(
            error.name,
          ))
      ) {
        throw new UnauthorizedException('Invalid or expired refresh token');
      }
      throw error;
    }

    if (payload.type !== 'refresh') {
      throw new UnauthorizedException('Invalid token type');
    }

    const tokenHash = this.tokenService.hashRefreshToken(refreshToken);
    const session = await this.refreshSessionService.findSessionByHash(
      tokenHash,
    );

    if (!session) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (session.userId !== payload.sub) {
      throw new UnauthorizedException('Token and session subject mismatch');
    }

    if (session.revokedAt) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (session.expiresAt <= new Date()) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: session.userId },
      include: {
        memberships: {
          select: {
            brandId: true,
            role: true,
            brand: { select: { name: true, slug: true } },
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found or inactive');
    }

    if (
      user.status === 'LOCKED' ||
      user.status === 'DISABLED' ||
      (user.lockedUntil && user.lockedUntil > new Date())
    ) {
      throw new UnauthorizedException('Account is inactive');
    }

    const tokens = this.tokenService.generateTokens(user.id);
    const newRefreshTokenHash = this.tokenService.hashRefreshToken(
      tokens.refreshToken,
    );
    const refreshExpiresAt = this.lifetimePolicy.refreshExpiresAt(new Date());

    try {
      await this.refreshSessionService.consumeAndRotate(
        session.id,
        newRefreshTokenHash,
        refreshExpiresAt,
      );
    } catch (error) {
      // The rotation transaction marks the old session revoked before
      // creating the replacement; its own error means the conditional
      // update matched nothing (already consumed/revoked) — the
      // standard auth rejection. Any other failure is infrastructure
      // (DB outage, constraint violation): it propagates so the
      // response is a sanitized server error, never a false
      // "invalid credentials", and the transaction rolled back so no
      // partial rotation survives.
      if (
        error instanceof Error &&
        error.message === 'Session already consumed or revoked'
      ) {
        throw new UnauthorizedException('Refresh token already consumed');
      }
      throw error;
    }

    return this.buildAuthenticatedResponse(user, tokens);
  }

  /**
   * Revokes the single session matching the presented refresh token.
   *
   * - Malformed, expired or missing credentials are a no-op: there is
   *   nothing to revoke, and logout must still succeed so cookies are
   *   cleared.
   * - Infrastructure (DB) failures propagate so the response can never
   *   claim a revocation that did not happen. The caller can retry.
   */
  async logout(refreshToken: string) {
    let session: { id: string } | null;
    try {
      this.tokenService.verifyRefreshToken(refreshToken);
      session = await this.prisma.refreshTokenSession.findFirst({
        where: {
          tokenHash: this.tokenService.hashRefreshToken(refreshToken),
        },
      });
    } catch (error) {
      // Credential-level failures only: jsonwebtoken errors
      // (JsonWebTokenError, TokenExpiredError, NotBeforeError) and
      // Nest's UnauthorizedException. Anything else is infrastructure
      // and must propagate.
      if (
        error instanceof UnauthorizedException ||
        (error instanceof Error &&
          ['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(
            error.name,
          ))
      ) {
        return;
      }
      throw error;
    }

    if (session) {
      await this.refreshSessionService.revokeSession(session.id);
    }
  }

  async logoutAll(userId: string) {
    await this.refreshSessionService.revokeAllSessionsForUser(userId);
  }

  buildAuthenticatedUser(user: any): AuthenticatedUser {
    const memberships: BrandMembership[] = (user.memberships ?? []).map(
      (m: any) => ({
        brandId: m.brandId,
        brandName: m.brand?.name ?? '',
        brandSlug: m.brand?.slug ?? '',
        role: m.role,
      }),
    );

    return {
      id: user.id,
      email: user.email,
      isEmailVerified: !!user.emailVerifiedAt,
      memberships,
    };
  }

  buildAuthenticatedResponse(user: any, tokens: { accessToken: string; refreshToken: string }) {
    return {
      user: this.buildAuthenticatedUser(user),
      tokens,
    };
  }
}
