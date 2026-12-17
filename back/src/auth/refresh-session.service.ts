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
}
