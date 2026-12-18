import {
  Injectable,
  Logger,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { HashService } from '../hash.service.js';
import { EmailVerificationService } from './email-verification.service.js';
import { EmailService } from '../email.service.js';
import { RegisterDto } from '../dto/register.dto.js';

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

@Injectable()
export class RegistrationService {
  private readonly logger = new Logger(RegistrationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly hashService: HashService,
    private readonly emailVerificationService: EmailVerificationService,
    private readonly emailService: EmailService,
  ) {}

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();

    // Password must not equal email
    if (dto.password === email) {
      throw new ConflictException('Password cannot be the same as email');
    }

    const slug = slugify(dto.brandName);
    if (!slug) {
      throw new ConflictException('Invalid brand name');
    }

    // Check email availability
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    // Check brand slug availability
    const existingBrand = await this.prisma.brand.findUnique({
      where: { slug },
    });

    if (existingBrand) {
      throw new ConflictException('Brand with this name already exists');
    }

    const passwordHash = await this.hashService.hash(dto.password);
    const { token, tokenHash, expiresAt } =
      this.emailVerificationService.prepareVerificationData();
    const now = new Date();

    // Create user, brand, and OWNER membership atomically.
    // Handle Prisma unique constraint violations for concurrent registrations.
    let result;
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            passwordHash,
            firstName: dto.firstName,
            lastName: dto.lastName,
            status: 'PENDING_VERIFICATION',
            verificationToken: tokenHash,
            verificationTokenExpiresAt: expiresAt,
            verificationTokenSentAt: now,
          },
        });

        const brand = await tx.brand.create({
          data: {
            name: dto.brandName,
            slug,
            owner: {
              connect: { id: user.id },
            },
          },
        });

        await tx.membership.create({
          data: {
            userId: user.id,
            brandId: brand.id,
            role: 'OWNER',
          },
        });

        return { user, brand };
      });
    } catch (error) {
      const prismaError = error as { code?: string };
      if (prismaError.code === 'P2002') {
        throw new ConflictException(
          'User with this email already exists or brand name is already taken',
        );
      }
      throw error;
    }

    // Send verification email outside of the database transaction.
    // If delivery fails, the user can recover through the resend workflow.
    try {
      await this.emailService.sendVerificationEmail(
        email,
        dto.firstName,
        token,
      );
    } catch (error) {
      this.logger.error('Failed to send verification email after registration', error);
    }

    return {
      message:
        'Registration successful. Please check your email to verify your account.',
      userId: result.user.id,
    };
  }
}
