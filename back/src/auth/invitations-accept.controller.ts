import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  Req,
  UseGuards,
} from '@nestjs/common';
import { InvitationAcceptanceService } from './services/invitation-acceptance.service.js';
import { AcceptInvitationDto } from './dto/accept-invitation.dto.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { InvitationAcceptanceResponse } from './auth.types.js';
import type { Request } from 'express';

@Controller('invitations')
export class InvitationsAcceptController {
  constructor(
    private readonly invitationAcceptanceService: InvitationAcceptanceService,
  ) {}

  @Post('accept')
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
