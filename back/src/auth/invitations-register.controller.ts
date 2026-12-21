import { InvitationDatabaseFilter } from './invitation-database.filter.js';
import { ThrottlerGuard } from '@nestjs/throttler';
import {
  Controller,
  Header,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  Req,
  Res,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { InvitationRegistrationService } from './services/invitation-registration.service.js';
import { RegisterInvitationDto } from './dto/register-invitation.dto.js';
import { OptionalJwtAuthGuard } from './guards/optional-jwt-auth.guard.js';
import type { Request, Response } from 'express';

const ACCESS_TOKEN_COOKIE = 'access_token';
const REFRESH_TOKEN_COOKIE = 'refresh_token';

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

@Controller('invitations')
@UseFilters(InvitationDatabaseFilter)
@UseGuards(ThrottlerGuard)
export class InvitationsRegisterController {
  constructor(
    private readonly invitationRegistrationService: InvitationRegistrationService,
  ) {}

  @Post('register')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 3, ttl: 3600_000 } })
  @UseGuards(OptionalJwtAuthGuard)
  async register(
    @Body() dto: RegisterInvitationDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const authenticatedUserId = (req.user as { id: string } | null)?.id ?? null;

    const result = await this.invitationRegistrationService.registerInvitation(
      dto,
      authenticatedUserId,
    );

    // Set access and refresh tokens using existing cookie handling
    if (result.tokens.accessToken && result.tokens.refreshToken) {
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
    }

    return {
      brandId: result.brandId,
      membershipId: result.membershipId,
      role: result.role,
      userId: result.userId,
    };
  }
}
