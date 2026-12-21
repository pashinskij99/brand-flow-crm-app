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
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { InvitationService } from './services/invitation.service.js';
import { PreviewInvitationDto } from './dto/preview-invitation.dto.js';
import { OptionalJwtAuthGuard } from './guards/optional-jwt-auth.guard.js';
import { Public } from './decorators/public.decorator.js';
import { InvitePreviewResponse } from './auth.types.js';
import type { Request } from 'express';

@Controller('invitations')
@UseFilters(InvitationDatabaseFilter)
@UseGuards(ThrottlerGuard)
export class InvitationsPreviewController {
  constructor(private readonly invitationService: InvitationService) {}

  @Public()
  @Post('preview')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseGuards(OptionalJwtAuthGuard)
  async preview(
    @Body() dto: PreviewInvitationDto,
    @Req() req: Request,
  ): Promise<InvitePreviewResponse> {
    const authenticatedUser = (req.user as { id: string; email: string } | null) ?? null;
    return this.invitationService.previewInvitation(dto.token, authenticatedUser);
  }
}
