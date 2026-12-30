import {
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { OnboardingService } from './onboarding.service.js';
import type { Request } from 'express';

@Controller('onboarding')
@UseGuards(ThrottlerGuard)
export class OnboardingController {
  constructor(private readonly onboardingService: OnboardingService) {}

  @Get('status')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  async getStatus(@Req() req: Request) {
    const user = req.user as { id: string };
    return this.onboardingService.getUserOnboardingStatus(user.id);
  }

  @Post('skip-brand')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  async skipBrand(@Req() req: Request) {
    const user = req.user as { id: string };
    return this.onboardingService.skipBrandCreation(user.id);
  }
}
