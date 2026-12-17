import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { GoogleProfile } from '../interfaces/google-profile.interface.js';

@Injectable()
export class OAuthService {
  private readonly logger = new Logger(OAuthService.name);

  constructor(private readonly prisma: PrismaService) {}

  async findOAuthAccount(provider: string, providerAccountId: string) {
    return this.prisma.oAuthAccount.findUnique({
      where: {
        provider_providerAccountId: {
          provider,
          providerAccountId,
        },
      },
      include: {
        user: {
          include: {
            memberships: {
              include: {
                brand: true,
              },
            },
          },
        },
      },
    });
  }

  async findOAuthAccountByUserId(userId: string) {
    return this.prisma.oAuthAccount.findMany({
      where: { userId },
    });
  }

  async createOAuthAccount(
    userId: string,
    provider: string,
    providerAccountId: string,
  ) {
    return this.prisma.oAuthAccount.create({
      data: {
        userId,
        provider,
        providerAccountId,
      },
    });
  }

  async createUserWithGoogle(profile: GoogleProfile) {
    return this.prisma.user.create({
      data: {
        email: profile.email,
        passwordHash: null,
        firstName: profile.firstName,
        lastName: profile.lastName,
        status: 'ACTIVE',
        emailVerifiedAt: profile.verifiedEmail ? new Date() : null,
        accounts: {
          create: {
            provider: 'GOOGLE',
            providerAccountId: profile.id,
          },
        },
      },
      include: {
        memberships: {
          include: {
            brand: true,
          },
        },
      },
    });
  }

  async linkGoogleAccountToUser(
    userId: string,
    profile: GoogleProfile,
  ) {
    return this.prisma.oAuthAccount.create({
      data: {
        userId,
        provider: 'GOOGLE',
        providerAccountId: profile.id,
      },
    });
  }
}
