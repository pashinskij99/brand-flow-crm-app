import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  Get,
  Req,
  Res,
  UseGuards,
  UnauthorizedException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { VerifyEmailDto } from './dto/verify-email.dto.js';
import { ResendVerificationDto } from './dto/resend-verification.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { ConfirmLinkingDto } from './dto/link-google.dto.js';
import { Public } from './decorators/public.decorator.js';
import { LocalAuthGuard } from './guards/local-auth.guard.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { GoogleAuthGuard } from './guards/google-auth.guard.js';
import { GoogleAuthCallbackGuard } from './guards/google-auth.guard.js';
import { ValidatedUser } from './auth.types.js';
import { UsersService } from '../users/users.service.js';
import { AccountLinkingService } from './services/account-linking.service.js';
import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';

const ACCESS_TOKEN_COOKIE = 'access_token';
const REFRESH_TOKEN_COOKIE = 'refresh_token';
const CSRF_TOKEN_COOKIE = 'csrf_token';
const LINKING_SECRET_COOKIE = 'google_link_secret';
const LINKING_FINGERPRINT_COOKIE = 'google_link_fp';

const LINKING_COOKIE_TTL_MS = 10 * 60 * 1000; // matches intent TTL

type SameSite = boolean | 'none' | 'lax' | 'strict';

function getCookieConfig(maxAge: number, path: string) {
  const isProduction = process.env.NODE_ENV === 'production';
  const domain = process.env.COOKIE_DOMAIN || undefined;

  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: (isProduction ? 'none' : 'lax') as SameSite,
    path,
    maxAge,
    ...(domain ? { domain } : {}),
  };
}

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

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
    private readonly accountLinkingService: AccountLinkingService,
  ) {}

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 3, ttl: 3600_000 } })
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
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

    const accessMaxAge = 15 * 60 * 1000; // 15 minutes
    const refreshMaxAge = 7 * 24 * 60 * 60 * 1000; // 7 days

    res.cookie(
      ACCESS_TOKEN_COOKIE,
      result.tokens.accessToken,
      getCookieConfig(accessMaxAge, '/'),
    );
    res.cookie(
      REFRESH_TOKEN_COOKIE,
      result.tokens.refreshToken,
      getCookieConfig(refreshMaxAge, '/auth/refresh'),
    );

    return { user: result.user };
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
      res.clearCookie(REFRESH_TOKEN_COOKIE, {
        path: '/auth/refresh',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: (process.env.NODE_ENV === 'production'
          ? 'none'
          : 'lax') as SameSite,
      });
      throw new UnauthorizedException('Missing refresh token');
    }

    const result = await this.authService.refresh(refreshToken);

    const accessMaxAge = 15 * 60 * 1000;
    const refreshMaxAge = 7 * 24 * 60 * 60 * 1000;

    res.cookie(
      ACCESS_TOKEN_COOKIE,
      result.tokens.accessToken,
      getCookieConfig(accessMaxAge, '/'),
    );
    res.cookie(
      REFRESH_TOKEN_COOKIE,
      result.tokens.refreshToken,
      getCookieConfig(refreshMaxAge, '/auth/refresh'),
    );

    return { user: result.user };
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const refreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE];
    if (refreshToken) {
      await this.authService.logout(refreshToken);
    }

    res.clearCookie(ACCESS_TOKEN_COOKIE, {
      path: '/',
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: (process.env.NODE_ENV === 'production'
        ? 'none'
        : 'lax') as SameSite,
    });
    res.clearCookie(REFRESH_TOKEN_COOKIE, {
      path: '/auth/refresh',
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: (process.env.NODE_ENV === 'production'
        ? 'none'
        : 'lax') as SameSite,
    });

    return { message: 'Logged out successfully' };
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

    res.clearCookie(ACCESS_TOKEN_COOKIE, {
      path: '/',
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: (process.env.NODE_ENV === 'production'
        ? 'none'
        : 'lax') as SameSite,
    });
    res.clearCookie(REFRESH_TOKEN_COOKIE, {
      path: '/auth/refresh',
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: (process.env.NODE_ENV === 'production'
        ? 'none'
        : 'lax') as SameSite,
    });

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
    @Body() dto: { currentPassword: string; newPassword: string },
  ) {
    const user = req.user as any;
    return this.authService.changePassword(
      user.id,
      dto.currentPassword,
      dto.newPassword,
    );
  }

  @Public()
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.authService.verifyEmail(dto);
  }

  @Public()
  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 3, ttl: 3600_000 } })
  async resendVerification(@Body() dto: ResendVerificationDto) {
    return this.authService.resendVerification(dto);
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
  @UseGuards(GoogleAuthGuard)
  async googleAuth(@Req() _req: Request) {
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

    const accessMaxAge = 15 * 60 * 1000; // 15 minutes
    const refreshMaxAge = 7 * 24 * 60 * 60 * 1000; // 7 days

    res.cookie(
      ACCESS_TOKEN_COOKIE,
      result.tokens.accessToken,
      getCookieConfig(accessMaxAge, '/'),
    );
    res.cookie(
      REFRESH_TOKEN_COOKIE,
      result.tokens.refreshToken,
      getCookieConfig(refreshMaxAge, '/auth/refresh'),
    );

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

    const accessMaxAge = 15 * 60 * 1000;
    const refreshMaxAge = 7 * 24 * 60 * 60 * 1000;
    res.cookie(
      ACCESS_TOKEN_COOKIE,
      result.tokens.accessToken,
      getCookieConfig(accessMaxAge, '/'),
    );
    res.cookie(
      REFRESH_TOKEN_COOKIE,
      result.tokens.refreshToken,
      getCookieConfig(refreshMaxAge, '/auth/refresh'),
    );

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
