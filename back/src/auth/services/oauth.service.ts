import {
  Injectable,
  Logger,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { GoogleProfile } from '../interfaces/google-profile.interface.js';
import { ValidatedUser, assertAccountUsable } from '../auth.types.js';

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

  async authenticateGoogle(profile: GoogleProfile): Promise<ValidatedUser> {
    // Require a verified Google email before treating the account as usable
    if (!profile.verifiedEmail) {
      throw new UnauthorizedException('Google email is not verified');
    }

    // Identify OAuth accounts only by provider + providerAccountId.
    // Never fall back to email matching.
    const existingOAuthAccount = await this.findOAuthAccount(
      'GOOGLE',
      profile.id,
    );

    if (existingOAuthAccount?.user) {
      const user = existingOAuthAccount.user as ValidatedUser;
      try {
        assertAccountUsable(user);
      } catch {
        throw new UnauthorizedException('Account is inactive');
      }
      return user;
    }

    // An account with this email already exists: do not authenticate via
    // email alone. Only accept it if it genuinely has this Google account.
    const existingUserByEmail = await this.prisma.user.findUnique({
      where: { email: profile.email },
      include: {
        accounts: true,
        memberships: {
          select: {
            role: true,
            brandId: true,
          },
        },
      },
    });

    if (existingUserByEmail) {
      const hasThisGoogleAccount = existingUserByEmail.accounts.some(
        (acc) =>
          acc.provider === 'GOOGLE' &&
          acc.providerAccountId === profile.id,
      );

      if (!hasThisGoogleAccount) {
        throw new ConflictException(
          'An account with this email already exists. Please sign in with the password first, then link the Google account.',
        );
      }

      const user = existingUserByEmail as unknown as ValidatedUser;
      try {
        assertAccountUsable(user);
      } catch {
        throw new UnauthorizedException('Account is inactive');
      }
      return user;
    }

    // New Google user - create user and OAuthAccount in a transaction
    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const newUser = await tx.user.create({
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
              select: {
                role: true,
                brandId: true,
              },
            },
          },
        });

        return newUser;
      });

      const validatedUser = user as unknown as ValidatedUser;
      try {
        assertAccountUsable(validatedUser);
      } catch {
        throw new UnauthorizedException('Account is inactive');
      }
      return validatedUser;
    } catch (error) {
      // Handle concurrent registration (P2002 unique constraint)
      const prismaError = error as { code?: string };
      if (prismaError.code === 'P2002') {
        // Retry lookup by the exact Google account ID
        const retryAccount = await this.findOAuthAccount(
          'GOOGLE',
          profile.id,
        );

        if (retryAccount?.user) {
          const user = retryAccount.user as ValidatedUser;
          try {
            assertAccountUsable(user);
          } catch {
            throw new UnauthorizedException('Account is inactive');
          }
          return user;
        }
      }
      throw error;
    }
  }
}

