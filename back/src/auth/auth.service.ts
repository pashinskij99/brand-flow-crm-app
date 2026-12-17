import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { EmailService } from './email.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { VerifyEmailDto } from './dto/verify-email.dto.js';
import { ResendVerificationDto } from './dto/resend-verification.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { HashService } from './hash.service.js';
import { TokenService } from './token.service.js';
import { RefreshSessionService } from './refresh-session.service.js';
import { OAuthService } from './services/oauth.service.js';
import { randomBytes, createHash } from 'node:crypto';
import { AuthenticatedUser } from './auth.types.js';
import { GoogleProfile } from './interfaces/google-profile.interface.js';

const VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 1 day
const RESEND_RATE_LIMIT_MS = 3 * 60 * 1000; // 3 minutes
const PASSWORD_RESET_TOKEN_TTL_MS =
  parseInt(process.env.PASSWORD_RESET_TOKEN_TTL_MINUTES ?? '60', 10) *
  60 *
  1000;
const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    private readonly hashService: HashService,
    private readonly tokenService: TokenService,
    private readonly refreshSessionService: RefreshSessionService,
    private readonly oauthService: OAuthService,
  ) {}

  async register(dto: RegisterDto) {
    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    // Password must not equal email
    if (dto.password === dto.email) {
      throw new ConflictException('Password cannot be the same as email');
    }

    const existingBrand = await this.prisma.brand.findUnique({
      where: { slug: this.slugify(dto.brandName) },
    });

    if (existingBrand) {
      throw new ConflictException('Brand with this name already exists');
    }

    const passwordHash = await this.hashService.hash(dto.password);
    const verificationToken = randomBytes(32).toString('hex');
    const now = new Date();
    const verificationTokenExpiresAt = new Date(
      now.getTime() + VERIFICATION_TOKEN_TTL_MS,
    );

    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: dto.email,
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName,
          status: 'PENDING_VERIFICATION',
          verificationToken,
          verificationTokenExpiresAt,
          verificationTokenSentAt: now,
        },
      });

      const brand = await tx.brand.create({
        data: {
          name: dto.brandName,
          slug: this.slugify(dto.brandName),
          owner: {
            connect: { id: user.id },
          },
        },
      });

      await tx.membership.create({
        data: {
          userId: user.id,
          brandId: brand.id,
          role: 'OWNER',
        },
      });

      return { user, brand };
    });

    await this.emailService.sendVerificationEmail(
      dto.email,
      dto.firstName,
      verificationToken,
    );

    return {
      message:
        'Registration successful. Please check your email to verify your account.',
      userId: result.user.id,
    };
  }

  async validateUser(email: string, password: string): Promise<any> {
    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      return null;
    }

    // Check if account is locked
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      return null;
    }

    // Check if account is locked/disabled
    if (user.status === 'LOCKED' || user.status === 'DISABLED') {
      return null;
    }

    const isPasswordValid =
      user.passwordHash &&
      (await this.hashService.compare(password, user.passwordHash));

    if (!isPasswordValid) {
      // Increment failed login attempts
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: {
            increment: 1,
          },
          lockedUntil:
            user.failedLoginAttempts + 1 >= MAX_FAILED_LOGIN_ATTEMPTS
              ? new Date(Date.now() + LOCKOUT_DURATION_MS)
              : user.lockedUntil,
        },
      });
      return null;
    }

    // Reset failed login attempts on successful login
    if (user.failedLoginAttempts > 0 || user.lockedUntil) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });
    }

    const { passwordHash: _passwordHash, ...result } = user;
    return result;
  }

  async validateUserById(userId: string): Promise<any> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return null;
    }

    if (user.status === 'LOCKED' || user.status === 'DISABLED') {
      return null;
    }

    const { passwordHash: _passwordHash, ...result } = user;
    return result;
  }

  async login(dto: LoginDto, _userAgent?: string, _ip?: string) {
    const user = await this.validateUser(dto.email, dto.password);

    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.emailVerifiedAt) {
      throw new UnauthorizedException('Email is not verified');
    }

    const tokens = this.tokenService.generateTokens(user.id);
    const refreshTokenHash = this.hashRefreshToken(tokens.refreshToken);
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

    const authenticatedUser: AuthenticatedUser = {
      id: user.id,
      email: user.email,
      role: user.memberships?.[0]?.role || 'MEMBER',
      isEmailVerified: !!user.emailVerifiedAt,
    };

    return {
      user: authenticatedUser,
      tokens,
    };
  }

  async refresh(refreshToken: string) {
    const payload = this.tokenService.verifyRefreshToken(refreshToken);

    if (payload.type !== 'refresh') {
      throw new UnauthorizedException('Invalid token type');
    }

    const session = await this.refreshSessionService.findValidSession(
      this.hashRefreshToken(refreshToken),
    );

    if (!session) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const user = await this.validateUserById(session.userId);

    if (!user) {
      await this.refreshSessionService.revokeSession(session.id);
      throw new UnauthorizedException('User not found or inactive');
    }

    await this.refreshSessionService.revokeSession(session.id);

    const tokens = this.tokenService.generateTokens(user.id);
    const newRefreshTokenHash = this.hashRefreshToken(tokens.refreshToken);
    const refreshExpiresAt = new Date(
      Date.now() + 7 * 24 * 60 * 60 * 1000,
    );

    await this.refreshSessionService.createSession(
      user.id,
      newRefreshTokenHash,
      refreshExpiresAt,
    );

    const authenticatedUser: AuthenticatedUser = {
      id: user.id,
      email: user.email,
      role: user.memberships?.[0]?.role || 'MEMBER',
      isEmailVerified: !!user.emailVerifiedAt,
    };

    return {
      user: authenticatedUser,
      tokens,
    };
  }

  async logout(refreshToken: string) {
    try {
      this.tokenService.verifyRefreshToken(refreshToken);
      const session = await this.prisma.refreshTokenSession.findFirst({
        where: {
          tokenHash: this.hashRefreshToken(refreshToken),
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

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        memberships: {
          include: {
            brand: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const { passwordHash: _passwordHash, verificationToken: _verificationToken, ...result } = user;
    return result;
  }

  async verifyEmail(dto: VerifyEmailDto) {
    const user = await this.prisma.user.findFirst({
      where: {
        verificationToken: dto.token,
        verificationTokenExpiresAt: {
          gt: new Date(),
        },
      },
    });

    if (!user) {
      throw new BadRequestException(
        'Invalid or expired verification token',
      );
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerifiedAt: new Date(),
        status: 'ACTIVE',
        verificationToken: null,
        verificationTokenExpiresAt: null,
        verificationTokenSentAt: null,
      },
    });

    return { message: 'Email verified successfully' };
  }

  async resendVerification(dto: ResendVerificationDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.emailVerifiedAt) {
      throw new BadRequestException('Email is already verified');
    }

    const now = new Date();
    if (
      user.verificationTokenSentAt &&
      now.getTime() - user.verificationTokenSentAt.getTime() <
        RESEND_RATE_LIMIT_MS
    ) {
      throw new BadRequestException(
        'Verification email was recently sent. Please wait before requesting a new one.',
      );
    }

    const verificationToken = randomBytes(32).toString('hex');
    const verificationTokenExpiresAt = new Date(
      now.getTime() + VERIFICATION_TOKEN_TTL_MS,
    );

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        verificationToken,
        verificationTokenExpiresAt,
        verificationTokenSentAt: now,
      },
    });

    await this.emailService.sendVerificationEmail(
      user.email,
      user.firstName,
      verificationToken,
    );

    return { message: 'Verification email sent' };
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const email = dto.email.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    // Always return the same generic response regardless of whether the user exists
    if (!user) {
      return {
        message:
          'If an account exists with this email, password reset instructions have been sent.',
      };
    }

    // Invalidate any previous outstanding reset tokens for this user
    await this.prisma.passwordResetToken.updateMany({
      where: {
        userId: user.id,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { usedAt: new Date() },
    });

    const resetToken = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(resetToken).digest('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TOKEN_TTL_MS);

    await this.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    await this.emailService.sendPasswordResetEmail(
      user.email,
      user.firstName,
      resetToken,
    );

    return {
      message:
        'If an account exists with this email, password reset instructions have been sent.',
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = createHash('sha256').update(dto.token).digest('hex');

    const resetToken = await this.prisma.passwordResetToken.findFirst({
      where: {
        tokenHash,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
    });

    if (!resetToken) {
      throw new BadRequestException('Invalid or expired reset token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: resetToken.userId },
    });

    if (!user) {
      throw new BadRequestException('Invalid or expired reset token');
    }

    // Password must not equal email
    if (dto.newPassword === user.email) {
      throw new BadRequestException('Password cannot be the same as email');
    }

    const passwordHash = await this.hashService.hash(dto.newPassword);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash },
      });

      await tx.passwordResetToken.update({
        where: { id: resetToken.id },
        data: { usedAt: new Date() },
      });

      await tx.passwordResetToken.updateMany({
        where: {
          userId: user.id,
          usedAt: null,
          id: { not: resetToken.id },
        },
        data: { usedAt: new Date() },
      });

      await tx.refreshTokenSession.updateMany({
        where: {
          userId: user.id,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
    });

    return {
      message: 'Password successfully reset. Please log in with your new password.',
    };
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Verify current password
    const isPasswordValid =
      user.passwordHash &&
      (await this.hashService.compare(currentPassword, user.passwordHash));

    if (!isPasswordValid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    // New password must not equal current password
    if (newPassword === currentPassword) {
      throw new BadRequestException('New password must be different from current password');
    }

    // New password must not equal email
    if (newPassword === user.email) {
      throw new BadRequestException('Password cannot be the same as email');
    }

    const passwordHash = await this.hashService.hash(newPassword);

    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    // Revoke all other refresh token sessions (force re-login on all devices)
    await this.refreshSessionService.revokeAllSessionsForUser(userId);

    return {
      message: 'Password successfully changed. Please log in again on all devices.',
    };
  }

  async googleLogin(profile: GoogleProfile) {
    // Authenticate Google users only by the exact combination of
    // provider and providerAccountId. Never fall back to email matching.
    const existingOAuthAccount = await this.oauthService.findOAuthAccount(
      'GOOGLE',
      profile.id,
    );

    if (existingOAuthAccount?.user) {
      const user = existingOAuthAccount.user;
      this.assertUserUsable(user);
      return this.issueTokensForUser(user);
    }

    // An account with this email already exists: do not authenticate via
    // email alone. Only accept it if it genuinely has this Google account.
    const existingUserByEmail = await this.prisma.user.findUnique({
      where: { email: profile.email },
      include: {
        accounts: true,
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

      this.assertUserUsable(existingUserByEmail);
      return this.issueTokensForUser(existingUserByEmail);
    }

    // Scenario B: New Google user - create user and OAuthAccount in a transaction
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
              include: {
                brand: true,
              },
            },
          },
        });

        return newUser;
      });

      this.assertUserUsable(user);
      return this.issueTokensForUser(user);
    } catch (error) {
      // Handle concurrent registration (P2002 unique constraint)
      const prismaError = error as { code?: string };
      if (prismaError.code === 'P2002') {
        // Retry lookup by the exact Google account ID
        const retryAccount = await this.oauthService.findOAuthAccount(
          'GOOGLE',
          profile.id,
        );

        if (retryAccount?.user) {
          const user = retryAccount.user;
          this.assertUserUsable(user);
          return this.issueTokensForUser(user);
        }
      }
      throw error;
    }
  }

  private assertUserUsable(user: any) {
    if (
      user.status === 'LOCKED' ||
      user.status === 'DISABLED' ||
      (user.lockedUntil && user.lockedUntil > new Date())
    ) {
      throw new UnauthorizedException('Account is inactive');
    }
  }

  private async issueTokensForUser(user: any) {
    const tokens = this.tokenService.generateTokens(user.id);
    const refreshTokenHash = this.hashRefreshToken(tokens.refreshToken);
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

    const authenticatedUser: AuthenticatedUser = {
      id: user.id,
      email: user.email,
      role: user.memberships?.[0]?.role || 'MEMBER',
      isEmailVerified: !!user.emailVerifiedAt,
    };

    return {
      user: authenticatedUser,
      tokens,
    };
  }

  private hashRefreshToken(token: string): string {
    return Buffer.from(token, 'utf8').toString('base64');
  }

  private slugify(name: string): string {
    return name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }
}
