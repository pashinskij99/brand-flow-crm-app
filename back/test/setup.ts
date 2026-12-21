import { ValidationPipe } from '@nestjs/common';

import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import cookieParser from 'cookie-parser';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter.js';
import { EmailService } from '../src/auth/email.service.js';
import { CsrfMiddleware } from '../src/common/security/csrf/csrf.middleware.js';
import type { Request, Response, NextFunction } from 'express';

export function nextEmail(base: string): string {
  const [local, domain] = base.split('@');
  const suffix = Math.random().toString(36).slice(2, 12);
  return `${local}+${suffix}@${domain}`;
}

export async function createTestApp() {
  const deliveries: { to: string; token: string; brand: string }[] = [];
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  })
    // Never send real emails from tests
    .overrideProvider(EmailService)
    .useValue({
      sendVerificationEmail: async () => undefined,
      sendPasswordResetEmail: async () => undefined,
      sendInvitationEmail: async (to: string, _name: string, brand: string, _role: string, token: string) => {
        deliveries.push({ to, brand, token });
      },
    })
    .compile();

  const app = moduleFixture.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true, forbidNonWhitelisted: true, transform: true,
  }));
  app.useGlobalFilters(new HttpExceptionFilter());
  app.use(cookieParser());
  // Mirror main.ts: CSRF validation applies to state-changing requests
  const csrfMiddleware = new CsrfMiddleware();
  app.use((req: Request, res: Response, next: NextFunction) =>
    csrfMiddleware.use(req, res, next),
  );
  const prisma = app.get(PrismaService);
  await prisma.$connect();
  await app.init();
  return { app, prisma, deliveries };
}

// Files sharing the disposable test database run sequentially.
export async function cleanupDatabase(prisma: PrismaService) {
  const [db] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  if (!db || !/[-_]test$/.test(db.name) || db.name !== new URL(process.env.TEST_DATABASE_URL ?? '').pathname.slice(1)) {
    throw new Error('Refusing cleanup outside the selected test database');
  }
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE
      "Session", "RefreshTokenSession", "PasswordResetToken", "OAuthAccount",
      "Invite", "Membership", "Subscription", "Brand", "User"
    RESTART IDENTITY CASCADE`,
  );
}

export async function createUserAndBrand(
  prisma: PrismaService,
  overrides: Record<string, any> = {},
) {
  const bcrypt = require('bcrypt');
  const passwordHash = await bcrypt.hash('Password123!', 12);

  const email = overrides.email ?? nextEmail('owner@example.com');

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      firstName: overrides.firstName ?? 'Owner',
      lastName: overrides.lastName ?? 'User',
      status: 'ACTIVE',
      emailVerifiedAt: new Date(),
    },
  });

  const brand = await prisma.brand.create({
    data: {
      name: overrides.brandName ?? 'Test Brand',
      slug:
        overrides.brandSlug ??
        `test-brand-${Math.random().toString(36).slice(2, 10)}`,
      ownerId: user.id,
    },
  });

  await prisma.membership.create({
    data: {
      userId: user.id,
      brandId: brand.id,
      role: overrides.role ?? 'OWNER',
    },
  });

  return { user, brand };
}

export async function createSubscription(
  prisma: PrismaService,
  brandId: string,
  seatLimit: number = 5,
) {
  return prisma.subscription.create({
    data: {
      brandId,
      seatLimit,
    },
  });
}

export async function createUser(
  prisma: PrismaService,
  overrides: Record<string, any> = {},
) {
  const bcrypt = require('bcrypt');
  return prisma.user.create({
    data: {
      email: overrides.email ?? nextEmail('user@example.com'),
      passwordHash: await bcrypt.hash(
        overrides.password ?? 'Password123!',
        12,
      ),
      firstName: overrides.firstName ?? 'Test',
      lastName: overrides.lastName ?? 'User',
      status: overrides.status ?? 'ACTIVE',
      emailVerifiedAt:
        overrides.emailVerifiedAt === null
          ? null
          : (overrides.emailVerifiedAt ?? new Date()),
      lockedUntil: overrides.lockedUntil ?? null,
    },
  });
}

export function extractAccessToken(res: any): string {
  const cookies = res.headers['set-cookie'] as string[] | undefined;
  if (!cookies) return '';
  const accessCookie = cookies.find((c) => c.startsWith('access_token='));
  if (!accessCookie) return '';
  return accessCookie.split(';')[0].split('=')[1] ?? '';
}

export function extractCsrfToken(res: any): string {
  const cookies = res.headers['set-cookie'] as string[] | undefined;
  if (!cookies) return '';
  const csrfCookie = cookies.find((c) => c.startsWith('csrf_token='));
  if (!csrfCookie) return '';
  return csrfCookie.split(';')[0].split('=')[1] ?? '';
}
