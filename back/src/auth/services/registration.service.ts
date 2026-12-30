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

    // Check email availability
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    const passwordHash = await this.hashService.hash(dto.password);
    const { token, tokenHash, expiresAt } =
      this.emailVerificationService.prepareVerificationData();
    const now = new Date();

    // Create user only. Brand and membership are created separately during
    // brand onboarding; registration does not provision a brand.
    // Handle Prisma unique constraint violations for concurrent registrations.
    let user;
    try {
      user = await this.prisma.user.create({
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
    } catch (error) {
      const prismaError = error as { code?: string };
      if (prismaError.code === 'P2002') {
        throw new ConflictException('User with this email already exists');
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
      userId: user.id,
      email: user.email,
    };
  }
}
