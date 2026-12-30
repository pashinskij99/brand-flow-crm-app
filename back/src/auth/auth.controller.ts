import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  Get,
  Header,
  Req,
  Res,
  UseGuards,
  UnauthorizedException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { VerifyEmailDto } from './dto/verify-email.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { ConfirmLinkingDto } from './dto/link-google.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { Public } from './decorators/public.decorator.js';
import { LocalAuthGuard } from './guards/local-auth.guard.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { GoogleAuthGuard } from './guards/google-auth.guard.js';
import { GoogleAuthCallbackGuard } from './guards/google-auth.guard.js';
import { GoogleOverlapGuard } from './guards/google-overlap.guard.js';
import { VerificationAuthGuard } from './guards/verification-auth.guard.js';
import { ValidatedUser } from './auth.types.js';
import { UsersService } from '../users/users.service.js';
import { AccountLinkingService } from './services/account-linking.service.js';
import { OauthContinuationService } from './services/oauth-continuation.service.js';
import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import {
  REFRESH_TOKEN_COOKIE,
  REFRESH_COOKIE_PATH,
  setSessionCookies,
  setVerificationCookie,
  clearSessionCookies,
  getClearCookieOptions,
} from '../common/security/cookies/auth-session-cookies.js';
import { buildSessionLifetimePolicy } from './session-lifetime.policy.js';

const CSRF_TOKEN_COOKIE = 'csrf_token';
const LINKING_SECRET_COOKIE = 'google_link_secret';
const LINKING_FINGERPRINT_COOKIE = 'google_link_fp';

const LINKING_COOKIE_TTL_MS = 10 * 60 * 1000; // matches intent TTL

const CONTINUATION_SECRET_COOKIE = 'invite_continuation_secret';
const CONTINUATION_FINGERPRINT_COOKIE = 'invite_continuation_fp';
const CONTINUATION_COOKIE_PATH = '/api/invitations';

type SameSite = boolean | 'none' | 'lax' | 'strict';

/**
 * Server-generated browser binding for the linking flow. The fingerprint
 * cookie is HttpOnly and opaque; the intent stores its hash. Neither IP nor
 * User-Agent is used, per the approved binding policy.
 */
function resolveLinkingFingerprint(req: Request): string {
  let fp = req.cookies?.[LINKING_FINGERPRINT_COOKIE] as string | undefined;
  if (!fp || typeof fp !== 'string' || fp.length < 32) {
    fp = randomBytes(32).toString('hex');
  }
  return fp;
}

/**
 * Server-generated browser binding for the invitation continuation flow.
 * The fingerprint cookie is HttpOnly and opaque; the continuation stores
 * its hash. Neither IP nor User-Agent is used, per the approved binding
 * policy.
 */
function resolveContinuationFingerprint(req: Request): string {
  let fp = req.cookies?.[CONTINUATION_FINGERPRINT_COOKIE] as string | undefined;
  if (!fp || typeof fp !== 'string' || fp.length < 32) {
    fp = randomBytes(32).toString('hex');
  }
  return fp;
}

@Controller('auth')
// Class-level ThrottlerGuard runs before every method guard, so the
// declared @Throttle limits (login, refresh, register, verification,
// recovery, linking) are enforced before credentials are even checked.
@UseGuards(ThrottlerGuard)
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  // Shared validated lifetime policy: every session cookie maxAge is
  // derived from the configured JWT TTLs, never hardcoded.
  private readonly sessionLifetimes = {
    accessMaxAgeMs: 0,
    refreshMaxAgeMs: 0,
  };

  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
    private readonly accountLinkingService: AccountLinkingService,
    private readonly oauthContinuationService: OauthContinuationService,
    configService: ConfigService,
  ) {
    const policy = buildSessionLifetimePolicy(configService);
    this.sessionLifetimes = {
      accessMaxAgeMs: policy.accessCookieMaxAgeMs,
      refreshMaxAgeMs: policy.refreshCookieMaxAgeMs,
    };
  }

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 3, ttl: 3600_000 } })
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.register(dto);

    // Immediately establish the restricted verification session so the
    // user can verify without logging in again. The verification email
    // has already been sent by the registration service.
    const { token, expiresAt } =
      await this.authService.issueVerificationSession(result.userId);
    setVerificationCookie(
      res,
      token,
      expiresAt.getTime() - Date.now(),
    );

    return {
      outcome: 'EMAIL_VERIFICATION_REQUIRED',
      message: result.message,
      userId: result.userId,
    };
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(LocalAuthGuard)
  @Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const validatedUser = req.user as ValidatedUser;

    const result = await this.authService.login(
      validatedUser,
      dto,
      req.headers['user-agent'],
      req.ip,
    );

    if (result.outcome === 'EMAIL_VERIFICATION_REQUIRED') {
      // Pending users get only the restricted verification session in
      // its own HttpOnly cookie; no regular access or refresh tokens.
      setVerificationCookie(
        res,
        result.verificationToken,
        result.expiresAt.getTime() - Date.now(),
      );
      return {
        outcome: result.outcome,
        user: result.user,
      };
    }

    setSessionCookies(res, result.tokens, this.sessionLifetimes);

    return {
      outcome: result.outcome,
      user: result.user,
    };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const refreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE];

    if (!refreshToken) {
      res.clearCookie(
        REFRESH_TOKEN_COOKIE,
        getClearCookieOptions(REFRESH_COOKIE_PATH),
      );
      throw new UnauthorizedException('Missing refresh token');
    }

    const result = await this.authService.refresh(refreshToken);

    setSessionCookies(res, result.tokens, this.sessionLifetimes);

    return { user: result.user };
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const refreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE];

    let revoked = false;
    if (refreshToken) {
      // Await revocation. Credential-level problems (malformed,
      // expired, unknown token) resolve to a no-op; infrastructure
      // failures propagate through the safe error handler so the
      // response can never claim a revocation that did not happen.
      await this.authService.logout(refreshToken);
      revoked = true;
    }

    // Cookies are cleared for current and legacy paths regardless, so
    // the browser never keeps credentials after logout. With no
    // refresh credential the logout is local cleanup only.
    clearSessionCookies(res);

    return {
      message: revoked
        ? 'Logged out successfully'
        : 'Logged out locally; no session credential was presented',
      revoked,
    };
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  async logoutAll(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = req.user as any;
    await this.authService.logoutAll(user.id);

    clearSessionCookies(res);

    return { message: 'Logged out from all devices' };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  @HttpCode(HttpStatus.OK)
  async me(@Req() req: Request) {
    const user = req.user as ValidatedUser;
    return this.usersService.getProfile(user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @Req() req: Request,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = req.user as any;
    const result = await this.authService.changePassword(
      user.id,
      dto.currentPassword,
      dto.newPassword,
    );

    // All refresh sessions were revoked in the same transaction; clear
    // the browser's session cookies so the user must sign in again.
    clearSessionCookies(res);

    return result;
  }

  @UseGuards(VerificationAuthGuard)
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async verifyEmail(@Req() req: Request, @Body() dto: VerifyEmailDto) {
    const user = req.user as any;
    return this.authService.completeVerification(user.id, dto.token);
  }

  @UseGuards(VerificationAuthGuard)
  @Get('verification-status')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  async verificationStatus(@Req() req: Request) {
    const user = req.user as any;
    return this.authService.getVerificationStatus(user.id);
  }

  @UseGuards(VerificationAuthGuard)
  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 3, ttl: 3600_000 } })
  async resendVerification(@Req() req: Request) {
    const user = req.user as any;
    return this.authService.resendVerification(user.id);
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 3, ttl: 3600_000 } })
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 3600_000 } })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @Public()
  @Get('google')
  @UseGuards(GoogleOverlapGuard, GoogleAuthGuard)
  async googleAuth(@Req() _req: Request) {
  }

  /**
   * BF-061: dedicated Google start for an invited user with an active
   * continuation. Requires a valid continuation secret cookie; otherwise
   * falls through to ordinary Google login.
   */
  @Public()
  @Get('google/invitation')
  @UseGuards(GoogleOverlapGuard, GoogleAuthGuard)
  async googleAuthInvitation(@Req() _req: Request) {
  }

  @Public()
  @Get('csrf-token')
  @HttpCode(HttpStatus.OK)
  async csrfToken(@Res({ passthrough: true }) res: Response) {
    const token = randomBytes(32).toString('hex');
    res.cookie(CSRF_TOKEN_COOKIE, token, {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: (process.env.NODE_ENV === 'production'
        ? 'none'
        : 'lax') as SameSite,
      path: '/',
      maxAge: 60 * 60 * 1000, // 1 hour
    });
    return { csrfToken: token };
  }
  @Public()
  @Get('google/callback')
  @UseGuards(GoogleAuthCallbackGuard)
  async googleAuthCallback(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const profile = req.user as any;
    let result;
    try {
      result = await this.authService.googleLogin(profile);
    } catch (error) {
      // Email conflict: an existing password account matches the Google
      // email but the Google identity is not linked. Start the explicit
      // linking flow instead of failing generically.
      if (error instanceof ConflictException) {
        return this.startLinkingFlow(req, res, profile);
      }
      // Log only a safe event name; never log raw exception details.
      this.logger.error('google_callback_failed');
      return res.redirect(
        `${process.env.FRONTEND_URL}/auth/login?error=google_auth_failed`,
      );
    }

    // BF-061: if an invitation continuation is in progress, redeem it
    // and redirect to the fixed review page. Otherwise proceed with the
    // ordinary post-auth resolver.
    const secret = req.cookies?.[CONTINUATION_SECRET_COOKIE] as string | undefined;
    if (secret) {
      const fingerprint = resolveContinuationFingerprint(req);
      try {
        await this.oauthContinuationService.consumeContinuation(
          secret,
          fingerprint,
        );
        // Clear continuation cookies on terminal redemption.
        res.clearCookie(CONTINUATION_SECRET_COOKIE, {
          path: CONTINUATION_COOKIE_PATH,
        });
        res.clearCookie(CONTINUATION_FINGERPRINT_COOKIE, {
          path: CONTINUATION_COOKIE_PATH,
        });
        return res.redirect(`${process.env.FRONTEND_URL}/invite/review`);
      } catch {
        // Invalid/expired/replayed continuation: fail closed, fall
        // through to ordinary login without granting membership.
        this.logger.error('invitation_continuation_redeem_failed');
      }
    }

    setSessionCookies(res, result.tokens, this.sessionLifetimes);

    return res.redirect(`${process.env.FRONTEND_URL}/auth/callback`);
  }

  /**
   * Creates a single-use linking intent bound to the verified Google
   * identity, the intended user and the originating browser session, then
   * redirects to the password confirmation page. No session is issued.
   */
  private async startLinkingFlow(
    req: Request,
    res: Response,
    profile: { id: string; email: string },
  ) {
    const user = await this.authService.findUserByEmailForLinking(
      profile.email,
    );
    if (!user) {
      this.logger.error('google_linking_user_not_found');
      return res.redirect(
        `${process.env.FRONTEND_URL}/auth/login?error=google_auth_failed`,
      );
    }

    const sessionFingerprint = resolveLinkingFingerprint(req);
    const { secret } = await this.accountLinkingService.createIntent({
      userId: user.id,
      provider: 'GOOGLE',
      providerAccountId: profile.id,
      sessionFingerprint,
    });

    res.cookie(LINKING_SECRET_COOKIE, secret, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: (process.env.NODE_ENV === 'production'
        ? 'none'
        : 'lax') as SameSite,
      path: '/auth/google/link',
      maxAge: LINKING_COOKIE_TTL_MS,
    });
    res.cookie(LINKING_FINGERPRINT_COOKIE, sessionFingerprint, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: (process.env.NODE_ENV === 'production'
        ? 'none'
        : 'lax') as SameSite,
      path: '/auth/google/link',
      maxAge: LINKING_COOKIE_TTL_MS,
    });

    return res.redirect(`${process.env.FRONTEND_URL}/auth/link-google`);
  }

  @Public()
  @Get('google/link/status')
  @HttpCode(HttpStatus.OK)
  async linkingStatus(@Req() req: Request) {
    const secret = req.cookies?.[LINKING_SECRET_COOKIE] as string | undefined;
    if (!secret) {
      throw new UnauthorizedException('No linking intent in progress');
    }
    const fingerprint = resolveLinkingFingerprint(req);
    const intent = await this.accountLinkingService.peekIntent(
      secret,
      fingerprint,
    );
    // Expose only non-sensitive fields for rendering the confirmation page.
    const user = await this.usersService.getProfile(intent.userId);
    return {
      email: user.email,
      provider: intent.provider,
    };
  }

  @Public()
  @Post('google/link/confirm')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
  async confirmLinking(
    @Req() req: Request,
    @Body() dto: ConfirmLinkingDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const secret = req.cookies?.[LINKING_SECRET_COOKIE] as string | undefined;
    if (!secret) {
      throw new UnauthorizedException('No linking intent in progress');
    }
    const fingerprint = resolveLinkingFingerprint(req);

    // Validate the intent and session binding before touching credentials.
    const intent = await this.accountLinkingService.peekIntent(
      secret,
      fingerprint,
    );

    // Verify the existing BrandFlow password using the shared credential
    // validation (inherits lockout policy). No session is issued yet.
    const validatedUser = await this.authService.validateUserPasswordById(
      intent.userId,
      dto.password,
    );
    if (!validatedUser) {
      throw new UnauthorizedException('Invalid password');
    }

    // Consume the intent and create the OAuthAccount atomically.
    const consumed = await this.accountLinkingService.consumeIntentAndLink(
      secret,
      fingerprint,
    );

    // Issue the normal session for the linked user.
    const result = await this.authService.issueSessionForUser(
      consumed.userId,
    );

    // Clear linking cookies on terminal success.
    res.clearCookie(LINKING_SECRET_COOKIE, { path: '/auth/google/link' });
    res.clearCookie(LINKING_FINGERPRINT_COOKIE, {
      path: '/auth/google/link',
    });

    setSessionCookies(res, result.tokens, this.sessionLifetimes);

    return { user: result.user };
  }

  @Public()
  @Post('google/link/cancel')
  @HttpCode(HttpStatus.OK)
  async cancelLinking(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const secret = req.cookies?.[LINKING_SECRET_COOKIE] as string | undefined;
    if (secret) {
      const fingerprint = resolveLinkingFingerprint(req);
      await this.accountLinkingService.cancelIntent(secret, fingerprint);
    }
    res.clearCookie(LINKING_SECRET_COOKIE, { path: '/auth/google/link' });
    res.clearCookie(LINKING_FINGERPRINT_COOKIE, {
      path: '/auth/google/link',
    });
    return { message: 'Linking cancelled' };
  }
}
