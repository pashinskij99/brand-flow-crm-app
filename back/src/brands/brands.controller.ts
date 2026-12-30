import {
  Controller,
  Post,
  Body,
  Get,
  Param,
  Header,
  HttpCode,
  HttpStatus,
  UseGuards,
  Req,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { BrandAuthGuard, BrandRoles } from '../auth/guards/brand-auth.guard.js';
import { BrandsService } from './brands.service.js';
import { OnboardingService } from '../onboarding/onboarding.service.js';
import { CreateBrandDto } from './dto/create-brand.dto.js';
import type { Request } from 'express';

@Controller('brands')
@UseGuards(ThrottlerGuard)
export class BrandsController {
  constructor(
    private readonly brandsService: BrandsService,
    private readonly onboardingService: OnboardingService,
  ) {}

  /**
   * Brand creation endpoint. The service does not implement creation yet;
   * the route is registered so the contract is stable when it lands.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(JwtAuthGuard)
  async create(@Req() req: Request, @Body() dto: CreateBrandDto) {
    const user = req.user as { id: string };
    return this.brandsService.createBrand(user.id, dto);
  }

  /**
   * Brand-level onboarding progress, resolved independently per brand.
   * BrandAuthGuard verifies membership of the selected brand.
   */
  @Get(':brandId/onboarding')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, BrandAuthGuard)
  async getOnboarding(@Param('brandId') brandId: string) {
    return this.onboardingService.getBrandOnboarding(brandId);
  }

  /**
   * Onboarding mutations are restricted to the brand's OWNER.
   * BrandAuthGuard verifies membership; BrandRoles enforces the role.
   */
  @Post(':brandId/onboarding/skip-nova-poshta')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, BrandAuthGuard)
  @BrandRoles('OWNER')
  async skipNovaPoshta(@Param('brandId') brandId: string) {
    return this.onboardingService.skipNovaPoshta(brandId);
  }

  @Post(':brandId/onboarding/skip-instagram')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, BrandAuthGuard)
  @BrandRoles('OWNER')
  async skipInstagram(@Param('brandId') brandId: string) {
    return this.onboardingService.skipInstagram(brandId);
  }

  @Post(':brandId/onboarding/complete')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, BrandAuthGuard)
  @BrandRoles('OWNER')
  async completeOnboarding(@Param('brandId') brandId: string) {
    return this.onboardingService.completeBrandOnboarding(brandId);
  }
}
