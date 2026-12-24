import {
  Injectable,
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
import { TokenService } from './token.service.js';
import { SessionService } from './session.service.js';
import { HashService } from './hash.service.js';
import { CredentialsService } from './services/credentials.service.js';
import { EmailVerificationService } from './services/email-verification.service.js';
import { RegistrationService } from './services/registration.service.js';
import { PasswordService } from './services/password.service.js';
import { OAuthService } from './services/oauth.service.js';
import { ValidatedUser, isAccountUsable } from './auth.types.js';
import { GoogleProfile } from './interfaces/google-profile.interface.js';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    private readonly tokenService: TokenService,
    private readonly sessionService: SessionService,
    private readonly hashService: HashService,
    private readonly credentialsService: CredentialsService,
    private readonly emailVerificationService: EmailVerificationService,
    private readonly registrationService: RegistrationService,
    private readonly passwordService: PasswordService,
    private readonly oauthService: OAuthService,
  ) {}

  async register(dto: RegisterDto) {
    return this.registrationService.register(dto);
  }

  async validateUser(email: string, password: string): Promise<ValidatedUser | null> {
    return this.credentialsService.validateCredentials(email, password);
  }

  /**
   * Verifies the existing BrandFlow password for the user bound to a linking
   * intent. Reuses the shared credential validation so lockout policy and
   * failed-attempt accounting apply identically. Never issues a session.
   */
  async validateUserPasswordById(
    userId: string,
    password: string,
  ): Promise<ValidatedUser | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        status: true,
        emailVerifiedAt: true,
        lockedUntil: true,
        failedLoginAttempts: true,
        passwordHash: true,
        memberships: {
          select: {
            role: true,
            brandId: true,
          },
        },
      },
    });

    if (!user || !user.passwordHash) {
      return null;
    }

    const isPasswordValid = await this.hashService.compare(
      password,
      user.passwordHash,
    );
    if (!isPasswordValid) {
      return null;
    }

    return user;
  }

  /**
   * Finds the existing password-based user for the Google linking flow.
   * Returns null when no user with this email exists.
   */
  async findUserByEmailForLinking(
    email: string,
  ): Promise<{ id: string } | null> {
    const user = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      select: { id: true, passwordHash: true },
    });
    // Only password-based accounts can confirm ownership via password.
    if (!user || !user.passwordHash) {
      return null;
    }
    return { id: user.id };
  }

  /**
   * Issues the canonical session for a user after a completed action such as
   * account linking. Reuses SessionService so refresh rotation, last-login
   * tracking and response shape stay identical to normal login.
   */
  async issueSessionForUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        memberships: {
          select: {
            role: true,
            brandId: true,
            brand: { select: { name: true, slug: true } },
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    return this.sessionService.issueSession(user);
  }

  async validateUserById(userId: string): Promise<ValidatedUser | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        status: true,
        emailVerifiedAt: true,
        lockedUntil: true,
        failedLoginAttempts: true,
        passwordHash: true,
        memberships: {
          select: {
            role: true,
            brandId: true,
          },
        },
      },
    });

    if (!user) {
      return null;
    }

    if (!isAccountUsable(user)) {
      return null;
    }

    return user;
  }

  async login(
    validatedUser: ValidatedUser,
    _dto?: LoginDto,
    _userAgent?: string,
    _ip?: string,
  ) {
    if (!validatedUser.emailVerifiedAt) {
      throw new UnauthorizedException('Email is not verified');
    }

    return this.sessionService.issueSession(validatedUser);
  }

  async refresh(refreshToken: string) {
    return this.sessionService.rotateRefreshToken(refreshToken);
  }

  async logout(refreshToken: string) {
    return this.sessionService.logout(refreshToken);
  }

  async logoutAll(userId: string) {
    return this.sessionService.logoutAll(userId);
  }

  async verifyEmail(dto: VerifyEmailDto) {
    return this.emailVerificationService.verifyEmail(dto.token);
  }

  async resendVerification(dto: ResendVerificationDto) {
    return this.emailVerificationService.resendVerification(dto.email);
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    return this.passwordService.forgotPassword(dto);
  }

  async resetPassword(dto: ResetPasswordDto) {
    return this.passwordService.resetPassword(dto);
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    return this.passwordService.changePassword(
      userId,
      currentPassword,
      newPassword,
    );
  }

  async googleLogin(profile: GoogleProfile) {
    const user = await this.oauthService.authenticateGoogle(profile);
    return this.sessionService.issueSession(user);
  }
}
