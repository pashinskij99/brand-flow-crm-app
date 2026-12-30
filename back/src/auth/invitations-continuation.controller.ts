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
  Get,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { randomBytes } from 'node:crypto';
import { InvitationDatabaseFilter } from './invitation-database.filter.js';
import { OauthContinuationService } from './services/oauth-continuation.service.js';
import { InvitationService } from './services/invitation.service.js';
import { InvitationAcceptanceService } from './services/invitation-acceptance.service.js';
import { PrepareGoogleDto } from './dto/prepare-google.dto.js';
import { AcceptReviewDto } from './dto/accept-review.dto.js';
import { OptionalJwtAuthGuard } from './guards/optional-jwt-auth.guard.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { Public } from './decorators/public.decorator.js';
import { InvitePreviewResponse, InvitationAcceptanceResponse } from './auth.types.js';
import { hashInviteToken } from './services/invite-token.util.js';
import type { Request, Response } from 'express';

const CONTINUATION_SECRET_COOKIE = 'invite_continuation_secret';
const CONTINUATION_FINGERPRINT_COOKIE = 'invite_continuation_fp';
const CONTINUATION_COOKIE_PATH = '/api/invitations';

type SameSite = boolean | 'none' | 'lax' | 'strict';

function resolveContinuationFingerprint(req: Request): string {
  let fp = req.cookies?.[CONTINUATION_FINGERPRINT_COOKIE] as string | undefined;
  if (!fp || typeof fp !== 'string' || fp.length < 32) {
    fp = randomBytes(32).toString('hex');
  }
  return fp;
}

/**
 * Sets the browser-bound HttpOnly continuation cookies. The secret
 * travels only in the cookie; the server stores only its SHA-256 hash.
 * The path matches the actual consumers: the continuation endpoints
 * under /api/invitations (rewritten by the Next proxy from the Nest
 * path /invitations).
 */
function setContinuationCookies(
  res: Response,
  secret: string,
  fingerprint: string,
  expiresAt: Date,
): void {
  const isProduction = process.env.NODE_ENV === 'production';
  const maxAge = Math.max(0, expiresAt.getTime() - Date.now());
  const options = {
    httpOnly: true,
    secure: isProduction,
    sameSite: (isProduction ? 'none' : 'lax') as SameSite,
    path: CONTINUATION_COOKIE_PATH,
    maxAge,
  };
  res.cookie(CONTINUATION_SECRET_COOKIE, secret, options);
  res.cookie(CONTINUATION_FINGERPRINT_COOKIE, fingerprint, options);
}

/**
 * BF-061: invitation continuation after Google sign-in.
 *
 * Approved browser-visible contract (all same-origin via the Next /api
 * proxy; Nest routes do NOT duplicate the /api prefix):
 *
 *   POST /api/invitations/prepare-google   { token } -> { secret, expiresAt }
 *   GET  /api/auth/google/invitation       -> { invitationTokenHash }
 *   GET  /api/invitations/review           -> InvitePreviewResponse
 *   POST /api/invitations/accept-review    { invitationTokenHash } -> InvitationAcceptanceResponse
 *
 * The raw email-link token is never placed in OAuth state, redirect URLs,
 * logs, analytics, or browser storage. The server holds only the stored
 * digest (invitationTokenHash).
 */
@Controller('invitations')
@UseFilters(InvitationDatabaseFilter)
@UseGuards(ThrottlerGuard)
export class InvitationsContinuationController {
  private readonly logger = new Logger(InvitationsContinuationController.name);

  constructor(
    private readonly oauthContinuationService: OauthContinuationService,
    private readonly invitationService: InvitationService,
    private readonly invitationAcceptanceService: InvitationAcceptanceService,
  ) {}

  @Public()
  @Post('prepare-google')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseGuards(OptionalJwtAuthGuard)
  async prepareGoogle(
    @Body() dto: PrepareGoogleDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ secret: string; expiresAt: Date }> {
    const authenticatedUser = (req.user as { id: string; email: string } | null) ?? null;
    const preview = await this.invitationService.previewInvitation(
      dto.token,
      authenticatedUser,
    );

    if (
      preview.state !== 'REGISTER_REQUIRED' &&
      preview.state !== 'LOGIN_REQUIRED'
    ) {
      throw new UnauthorizedException(
        'Invitation is not eligible for Google continuation',
      );
    }

    const sessionFingerprint = resolveContinuationFingerprint(req);
    const { secret, expiresAt } =
      await this.oauthContinuationService.createContinuation(
        {
          invitationTokenHash: hashInviteToken(dto.token),
          sessionFingerprint,
        },
        // Eligible previews always carry a concrete expiry; the guard
        // above rejected every state without one.
        preview.expiresAt ?? new Date(Date.now() + 10 * 60 * 1000),
      );

    // Browser-bound HttpOnly cookies. The secret travels only here; the
    // server stores only its SHA-256 hash. Cookie paths match their
    // actual consumers: /api/invitations for the continuation endpoints.
    setContinuationCookies(res, secret, sessionFingerprint, expiresAt);

    return { secret, expiresAt };
  }

  @Get('review')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  async review(
    @Req() req: Request,
  ): Promise<InvitePreviewResponse> {
    const user = req.user as { id: string; email: string };
    const secret = req.cookies?.[CONTINUATION_SECRET_COOKIE] as string | undefined;
    if (!secret) {
      throw new UnauthorizedException('No invitation continuation in progress');
    }

    const fingerprint = resolveContinuationFingerprint(req);
    const continuation = await this.oauthContinuationService.peekContinuation(
      secret,
      fingerprint,
    );

    // Revalidate the invitation by its stored digest: brand, status,
    // expiry, recipient email and account eligibility.
    return this.invitationService.previewInvitationByTokenHash(
      continuation.invitationTokenHash,
      user,
    );
  }

  @Post('accept-review')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  async acceptReview(
    @Body() dto: AcceptReviewDto,
    @Req() req: Request,
  ): Promise<InvitationAcceptanceResponse> {
    const user = req.user as { id: string; email: string };
    const secret = req.cookies?.[CONTINUATION_SECRET_COOKIE] as string | undefined;
    if (!secret) {
      throw new UnauthorizedException('No invitation continuation in progress');
    }

    const fingerprint = resolveContinuationFingerprint(req);
    await this.oauthContinuationService.consumeContinuation(
      secret,
      fingerprint,
    );

    // Reuse the existing transactional acceptance path with seat validation.
    return this.invitationAcceptanceService.acceptInvitationByTokenHash(
      dto.invitationTokenHash,
      user.id,
    );
  }
}
