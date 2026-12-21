import { InvitationDatabaseFilter } from './invitation-database.filter.js';
import { ThrottlerGuard } from '@nestjs/throttler';
import {
  Controller,
  Header,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  Get,
  Param,
  Delete,
  UseFilters,
  UseGuards,
  Req,
} from '@nestjs/common';
import { InvitationService } from './services/invitation.service.js';
import { CreateInvitationDto } from './dto/create-invitation.dto.js';
import { InvitationResponse } from './services/invitation.service.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { BrandAuthGuard } from './guards/brand-auth.guard.js';
import { BrandRoles } from './guards/brand-auth.guard.js';
import type { Request } from 'express';

@Controller('brands/:brandId/invitations')
@UseFilters(InvitationDatabaseFilter)
@UseGuards(ThrottlerGuard)
export class InvitationsController {
  constructor(private readonly invitationService: InvitationService) {}

  @Post()
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(JwtAuthGuard, BrandAuthGuard)
  @BrandRoles('OWNER')
  async create(
    @Param('brandId') brandId: string,
    @Req() req: Request,
    @Body() dto: CreateInvitationDto,
  ): Promise<InvitationResponse> {
    const user = req.user as { id: string };
    return this.invitationService.createInvitation(brandId, user.id, dto);
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, BrandAuthGuard)
  @BrandRoles('OWNER', 'MANAGER', 'MEMBER')
  async list(
    @Param('brandId') brandId: string,
  ): Promise<InvitationResponse[]> {
    return this.invitationService.listInvitations(brandId);
  }

  @Post(':invitationId/resend')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, BrandAuthGuard)
  @BrandRoles('OWNER')
  async resend(
    @Param('brandId') brandId: string,
    @Param('invitationId') invitationId: string,
  ): Promise<InvitationResponse> {
    return this.invitationService.resendInvitation(brandId, invitationId);
  }

  @Delete(':invitationId')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, BrandAuthGuard)
  @BrandRoles('OWNER')
  async revoke(
    @Param('brandId') brandId: string,
    @Param('invitationId') invitationId: string,
  ): Promise<InvitationResponse> {
    return this.invitationService.revokeInvitation(brandId, invitationId);
  }
}
