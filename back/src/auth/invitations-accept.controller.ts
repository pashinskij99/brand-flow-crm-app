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
import { InvitationAcceptanceService } from './services/invitation-acceptance.service.js';
import { AcceptInvitationDto } from './dto/accept-invitation.dto.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { InvitationAcceptanceResponse } from './auth.types.js';
import type { Request } from 'express';

@Controller('invitations')
@UseFilters(InvitationDatabaseFilter)
@UseGuards(ThrottlerGuard)
export class InvitationsAcceptController {
  constructor(
    private readonly invitationAcceptanceService: InvitationAcceptanceService,
  ) {}

  @Post('accept')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  async accept(
    @Body() dto: AcceptInvitationDto,
    @Req() req: Request,
  ): Promise<InvitationAcceptanceResponse> {
    const user = req.user as { id: string; email: string };
    return this.invitationAcceptanceService.acceptInvitation(
      dto.token,
      user.id,
    );
  }
}
