import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';

@Injectable()
export class RefreshSessionService {
  private readonly logger = new Logger(RefreshSessionService.name);

  constructor(private readonly prisma: PrismaService) {}

  async createSession(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ) {
    return this.prisma.refreshTokenSession.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
      },
    });
  }

  async findValidSession(tokenHash: string) {
    return this.prisma.refreshTokenSession.findFirst({
      where: {
        tokenHash,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
  }

  async findSessionByHash(tokenHash: string) {
    return this.prisma.refreshTokenSession.findUnique({
      where: { tokenHash },
    });
  }

  async revokeSession(sessionId: string) {
    return this.prisma.refreshTokenSession.update({
      where: { id: sessionId },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllSessionsForUser(userId: string) {
    return this.prisma.refreshTokenSession.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  async rotateSession(
    sessionId: string,
    newTokenHash: string,
    newExpiresAt: Date,
  ) {
    return this.prisma.refreshTokenSession.update({
      where: { id: sessionId },
      data: {
        tokenHash: newTokenHash,
        expiresAt: newExpiresAt,
        revokedAt: null,
      },
    });
  }

  async consumeAndRotate(
    sessionId: string,
    newTokenHash: string,
    newExpiresAt: Date,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const session = await tx.refreshTokenSession.update({
        where: {
          id: sessionId,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });

      if (!session) {
        throw new Error('Session already consumed or revoked');
      }

      return tx.refreshTokenSession.create({
        data: {
          userId: session.userId,
          tokenHash: newTokenHash,
          expiresAt: newExpiresAt,
        },
      });
    });
  }
}
