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
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { VerifyEmailDto } from './dto/verify-email.dto.js';
import { ResendVerificationDto } from './dto/resend-verification.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { Public } from './decorators/public.decorator.js';
import { LocalAuthGuard } from './guards/local-auth.guard.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { GoogleAuthGuard } from './guards/google-auth.guard.js';
import { GoogleAuthCallbackGuard } from './guards/google-auth.guard.js';
import { ValidatedUser } from './auth.types.js';
import { UsersService } from '../users/users.service.js';
import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';

const ACCESS_TOKEN_COOKIE = 'access_token';
const REFRESH_TOKEN_COOKIE = 'refresh_token';
const CSRF_TOKEN_COOKIE = 'csrf_token';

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

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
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
    console.log('Login !');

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
      return res.status(HttpStatus.UNAUTHORIZED).json({
        message: 'Missing refresh token',
      });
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
    console.log('[AuthController] GET /auth/google reached');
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
    console.log('[AuthController] GET /auth/google/callback reached', {
      query: req.query,
      user: req.user,
    });
    try {
      const profile = req.user as any;
      console.log('[AuthController] googleLogin called', profile);
      const result = await this.authService.googleLogin(profile);
      console.log('[AuthController] googleLogin succeeded');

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
    } catch (error) {
      console.log('[AuthController] googleLogin failed', error);
      // Redirect to frontend error page for account linking conflicts etc.
      return res.redirect(
        `${process.env.FRONTEND_URL}/login?error=google_auth_failed`,
      );
    }
  }
}
