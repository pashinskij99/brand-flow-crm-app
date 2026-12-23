import { ThrottlerGuard } from '@nestjs/throttler';
import {
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  UseGuards,
} from '@nestjs/common';
import { TeamService } from './services/team.service.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { BrandAuthGuard } from './guards/brand-auth.guard.js';
import { BrandRoles } from './guards/brand-auth.guard.js';

@Controller('brands/:brandId')
@UseGuards(ThrottlerGuard)
export class TeamController {
  constructor(private readonly teamService: TeamService) {}

  @Get('members')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, BrandAuthGuard)
  @BrandRoles('OWNER', 'MANAGER', 'MEMBER')
  async listMembers(@Param('brandId') brandId: string) {
    return this.teamService.listMembers(brandId);
  }

  @Get('subscription')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, BrandAuthGuard)
  @BrandRoles('OWNER', 'MANAGER', 'MEMBER')
  async getSubscription(@Param('brandId') brandId: string) {
    return this.teamService.getSubscription(brandId);
  }
}
