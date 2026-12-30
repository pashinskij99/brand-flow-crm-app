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
import { setSessionCookies } from '../common/security/cookies/auth-session-cookies.js';
import { ConfigService } from '@nestjs/config';
import { buildSessionLifetimePolicy } from './session-lifetime.policy.js';

@Controller('invitations')
@UseFilters(InvitationDatabaseFilter)
@UseGuards(ThrottlerGuard)
export class InvitationsRegisterController {
  // Shared validated lifetime policy: cookie maxAge derived from the
  // configured JWT TTLs, never hardcoded.
  private readonly sessionLifetimes = {
    accessMaxAgeMs: 0,
    refreshMaxAgeMs: 0,
  };

  constructor(
    private readonly invitationRegistrationService: InvitationRegistrationService,
    configService: ConfigService,
  ) {
    const policy = buildSessionLifetimePolicy(configService);
    this.sessionLifetimes = {
      accessMaxAgeMs: policy.accessCookieMaxAgeMs,
      refreshMaxAgeMs: policy.refreshCookieMaxAgeMs,
    };
  }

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
      setSessionCookies(res, result.tokens, this.sessionLifetimes);
    }

    return {
      brandId: result.brandId,
      membershipId: result.membershipId,
      role: result.role,
      userId: result.userId,
    };
  }
}
