import {
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { EmailService } from './email.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { VerifyEmailDto } from './dto/verify-email.dto.js';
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
import { ValidatedUser, isAccountUsable, AuthenticationOutcome } from './auth.types.js';
import { GoogleProfile } from './interfaces/google-profile.interface.js';
import { createHash } from 'node:crypto';

const VERIFICATION_SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes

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

  /**
   * Resolves the structured authentication outcome for a user whose
   * password has been validated:
   *
   * - Verified users → AUTHENTICATED with regular access/refresh tokens.
   * - Pending users → EMAIL_VERIFICATION_REQUIRED with a restricted
   *   30-minute verification session; no regular tokens are issued.
   *
   * Locked and disabled users never reach this method: credential
   * validation already rejects them.
   */
  async login(
    validatedUser: ValidatedUser,
    _dto?: LoginDto,
    _userAgent?: string,
    _ip?: string,
  ): Promise<AuthenticationOutcome> {
    if (!validatedUser.emailVerifiedAt) {
      const { token, expiresAt } =
        await this.issueVerificationSession(validatedUser.id);
      return {
        outcome: 'EMAIL_VERIFICATION_REQUIRED',
        user: this.sessionService.buildAuthenticatedUser(validatedUser),
        verificationToken: token,
        expiresAt,
      };
    }

    const result = await this.sessionService.issueSession(validatedUser);
    return {
      outcome: 'AUTHENTICATED',
      user: result.user,
      tokens: result.tokens,
    };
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

  async resendVerification(userId: string) {
    return this.emailVerificationService.resendVerification(userId);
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

  /**
   * Finds a user eligible for the restricted verification session. Only
   * users still in PENDING_VERIFICATION may obtain a verification token.
   */
  async findUserByIdForVerification(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        status: true,
        emailVerifiedAt: true,
        lockedUntil: true,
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

    if (
      user.status === 'LOCKED' ||
      user.status === 'DISABLED' ||
      (user.lockedUntil && user.lockedUntil > new Date())
    ) {
      return null;
    }

    // Only pending accounts need verification; verified accounts use the
    // regular session instead.
    if (user.status !== 'PENDING_VERIFICATION') {
      return null;
    }

    return user;
  }

  /**
   * Issues a restricted verification session token for a pending user.
   * The token is signed with the dedicated verification secret and
   * carries the `verification` type, so it cannot be used as an access
   * or refresh token. Session lifetime is 30 minutes.
   */
  async issueVerificationSession(userId: string) {
    const token = this.tokenService.generateVerificationToken(userId);
    const expiresAt = new Date(Date.now() + VERIFICATION_SESSION_TTL_MS);

    return { token, expiresAt };
  }

  /**
   * Completes email verification for a pending user identified by the
   * restricted verification session. Atomically consumes the flow:
   * sets emailVerifiedAt, transitions the account to ACTIVE, and
   * invalidates any remaining verification tokens — all in one
   * transaction with a re-read to guard against concurrent requests.
   * Idempotent for already-verified accounts.
   *
   * Email confirmation alone never issues an unrestricted session: the
   * caller must authenticate (login) to obtain regular tokens.
   *
   * When a token is supplied (email-link verification), it is validated
   * against the user's stored verification token hash before completing.
   */
  async completeVerification(userId: string, token?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        status: true,
        emailVerifiedAt: true,
        lockedUntil: true,
        verificationToken: true,
        verificationTokenExpiresAt: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    if (
      user.status === 'LOCKED' ||
      user.status === 'DISABLED' ||
      (user.lockedUntil && user.lockedUntil > new Date())
    ) {
      throw new UnauthorizedException('Account is inactive');
    }

    if (user.emailVerifiedAt) {
      return { message: 'Email already verified' };
    }

    // Only pending accounts can transition to ACTIVE.
    if (user.status !== 'PENDING_VERIFICATION') {
      throw new UnauthorizedException(
        'Account is not eligible for verification',
      );
    }

    // When a token is supplied (email-link verification), validate it
    // against the user's stored verification token hash before completing.
    if (token) {
      const tokenHash = createHash('sha256').update(token).digest('hex');
      if (
        !user.verificationToken ||
        user.verificationToken !== tokenHash ||
        !user.verificationTokenExpiresAt ||
        user.verificationTokenExpiresAt <= new Date()
      ) {
        throw new UnauthorizedException(
          'Invalid or expired verification token',
        );
      }
    }

    // Atomic consumption: re-read inside the transaction so concurrent
    // requests cannot both transition the account, and invalidate all
    // remaining verification tokens in the same write.
    await this.prisma.$transaction(async (tx) => {
      const currentUser = await tx.user.findUnique({
        where: { id: userId },
        select: {
          status: true,
          emailVerifiedAt: true,
          lockedUntil: true,
          verificationToken: true,
          verificationTokenExpiresAt: true,
        },
      });

      if (!currentUser) {
        throw new UnauthorizedException('User not found');
      }

      if (
        currentUser.status === 'LOCKED' ||
        currentUser.status === 'DISABLED' ||
        (currentUser.lockedUntil && currentUser.lockedUntil > new Date())
      ) {
        throw new UnauthorizedException('Account is inactive');
      }

      // Already verified by a concurrent request: nothing left to do.
      if (currentUser.emailVerifiedAt) {
        return;
      }

      if (currentUser.status !== 'PENDING_VERIFICATION') {
        throw new UnauthorizedException(
          'Account is not eligible for verification',
        );
      }

      // When a token is supplied, re-validate it inside the transaction.
      if (token) {
        const currentTokenHash = createHash('sha256').update(token).digest('hex');
        if (
          !currentUser.verificationToken ||
          currentUser.verificationToken !== currentTokenHash ||
          !currentUser.verificationTokenExpiresAt ||
          currentUser.verificationTokenExpiresAt <= new Date()
        ) {
          throw new UnauthorizedException(
            'Invalid or expired verification token',
          );
        }
      }

      // Conditional activation at the write boundary: the update only
      // matches a still-pending, unverified account. When an email-link
      // token was supplied, the write additionally requires the exact
      // current, unexpired token identity, so a concurrent resend that
      // replaced the token, a second activation, or an administrative
      // status change makes the write affect zero rows and the
      // transaction rolls back with a safe error.
      const tokenHashForUpdate = token
        ? createHash('sha256').update(token).digest('hex')
        : null;

      const activated = await tx.user.updateMany({
        where: {
          id: userId,
          status: 'PENDING_VERIFICATION',
          emailVerifiedAt: null,
          ...(tokenHashForUpdate
            ? {
                verificationToken: tokenHashForUpdate,
                verificationTokenExpiresAt: { gt: new Date() },
              }
            : {}),
        },
        data: {
          emailVerifiedAt: new Date(),
          status: 'ACTIVE',
          verificationToken: null,
          verificationTokenExpiresAt: null,
          verificationTokenSentAt: null,
        },
      });

      if (activated.count === 0) {
        throw new UnauthorizedException(
          'Verification state changed; please retry',
        );
      }
    });

    return { message: 'Email verified successfully' };
  }

  /**
   * Resolves the email verification status for the restricted
   * verification session. Used by GET /auth/verification-status.
   */
  async getVerificationStatus(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        status: true,
        emailVerifiedAt: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    return {
      email: user.email,
      status: user.status,
      isEmailVerified: !!user.emailVerifiedAt,
      emailVerifiedAt: user.emailVerifiedAt,
    };
  }
}
