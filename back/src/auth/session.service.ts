import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { TokenService } from './token.service.js';
import { RefreshSessionService } from './refresh-session.service.js';
import { AuthenticatedUser, BrandMembership } from './auth.types.js';

@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokenService: TokenService,
    private readonly refreshSessionService: RefreshSessionService,
  ) {}

  async issueSession(user: any) {
    const tokens = this.tokenService.generateTokens(user.id);
    const refreshTokenHash = this.tokenService.hashRefreshToken(
      tokens.refreshToken,
    );
    const refreshExpiresAt = new Date(
      Date.now() + 7 * 24 * 60 * 60 * 1000,
    );

    await this.refreshSessionService.createSession(
      user.id,
      refreshTokenHash,
      refreshExpiresAt,
    );

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return this.buildAuthenticatedResponse(user, tokens);
  }

  async rotateRefreshToken(refreshToken: string) {
    const payload = this.tokenService.verifyRefreshToken(refreshToken);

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
    const refreshExpiresAt = new Date(
      Date.now() + 7 * 24 * 60 * 60 * 1000,
    );

    try {
      await this.refreshSessionService.consumeAndRotate(
        session.id,
        newRefreshTokenHash,
        refreshExpiresAt,
      );
    } catch {
      throw new UnauthorizedException('Refresh token already consumed');
    }

    return this.buildAuthenticatedResponse(user, tokens);
  }

  async logout(refreshToken: string) {
    try {
      this.tokenService.verifyRefreshToken(refreshToken);
      const session = await this.prisma.refreshTokenSession.findFirst({
        where: {
          tokenHash: this.tokenService.hashRefreshToken(refreshToken),
        },
      });
      if (session) {
        await this.refreshSessionService.revokeSession(session.id);
      }
    } catch {
      // Token may be invalid, still clear cookies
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
