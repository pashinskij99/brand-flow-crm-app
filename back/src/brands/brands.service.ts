import {
  Injectable,
  Logger,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { CreateBrandDto } from './dto/create-brand.dto.js';
import { BrandResponse } from './brand.types.js';
import { slugifyBrandName, isValidBrandSlug } from './brand-slug.util.js';

@Injectable()
export class BrandsService {
  private readonly logger = new Logger(BrandsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Creates a brand owned by the authenticated user, with an OWNER
   * membership and a default five-seat subscription, atomically.
   *
   * Duplicate/concurrent submissions with the same name fail on the slug
   * unique constraint; users may legitimately own multiple brands.
   */
  async createBrand(userId: string, dto: CreateBrandDto): Promise<BrandResponse> {
    const slug = this.validateBrandName(dto.name);

    // Only verified users can create brands.
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, emailVerifiedAt: true, onboardingCompletedAt: true },
    });

    if (!user || !user.emailVerifiedAt) {
      throw new BadRequestException('Email must be verified to create a brand');
    }

    // Fast duplicate check for a friendlier error on repeated submissions.
    const existingBrand = await this.prisma.brand.findUnique({
      where: { slug },
      select: { id: true },
    });

    if (existingBrand) {
      throw new ConflictException('Brand with this name already exists');
    }

    try {
      const brand = await this.prisma.$transaction(async (tx) => {
        const createdBrand = await tx.brand.create({
          data: {
            name: dto.name,
            slug,
            owner: { connect: { id: userId } },
            // Brand onboarding starts incomplete (onboardingCompletedAt null).
          },
        });

        await tx.membership.create({
          data: {
            userId,
            brandId: createdBrand.id,
            role: 'OWNER',
          },
        });

        // Reuse the existing subscription initialization rule:
        // five seats total, including the owner (schema default).
        await tx.subscription.create({
          data: { brandId: createdBrand.id },
        });

        // Mark the user's onboarding complete only once; existing
        // progress is never overwritten.
        if (!user.onboardingCompletedAt) {
          await tx.user.update({
            where: { id: userId },
            data: { onboardingCompletedAt: new Date() },
          });
        }

        return createdBrand;
      });

      return {
        id: brand.id,
        name: brand.name,
        slug: brand.slug,
        role: 'OWNER',
      };
    } catch (error) {
      const prismaError = error as { code?: string };
      if (prismaError.code === 'P2002') {
        throw new ConflictException('Brand with this name already exists');
      }
      throw error;
    }
  }

  /** Validates a brand name against the existing business rules. */
  validateBrandName(name: string): string {
    const slug = slugifyBrandName(name);
    if (!isValidBrandSlug(slug)) {
      throw new BadRequestException('Invalid brand name');
    }
    return slug;
  }
}
