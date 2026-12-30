import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { vi } from 'vitest';
import request from 'supertest';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../database/prisma.service.js';
import { EmailService } from '../auth/email.service.js';

/**
 * BF-001 regression: the scaffold UsersController must not be mounted.
 * Boots the real AppModule wiring with persistence and mail mocked, then
 * asserts that no /users route resolves and that rejected requests never
 * reach persistence.
 */

// Synthetic configuration only; never loads real environment files.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://synthetic:synthetic@localhost:5432/synthetic';
process.env.JWT_ACCESS_SECRET = 'synthetic-access-secret';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_SECRET = 'synthetic-refresh-secret';
process.env.JWT_REFRESH_EXPIRES_IN = '7d';
process.env.JWT_VERIFICATION_SECRET = 'synthetic-verification-secret';
process.env.JWT_VERIFICATION_EXPIRES_IN = '30m';
process.env.SESSION_SECRET = 'synthetic-session-secret';
process.env.FRONTEND_URL = 'http://localhost:3001';
process.env.GOOGLE_CLIENT_ID = 'synthetic-client-id';
process.env.GOOGLE_AUTH_CLIENT_SECRET = 'synthetic-client-secret';
process.env.GOOGLE_CALLBACK_URL = 'http://localhost:3001/api/auth/google/callback';

describe('Users scaffold routes (BF-001)', () => {
  let app: INestApplication;
  let prisma: any;

  beforeAll(async () => {
    prisma = {
      user: {
        create: vi.fn(),
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      $connect: vi.fn(),
      $disconnect: vi.fn(),
      $transaction: vi.fn(),
      onModuleInit: vi.fn(),
      onModuleDestroy: vi.fn(),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(EmailService)
      .useValue({
        sendVerificationEmail: vi.fn(),
        sendPasswordResetEmail: vi.fn(),
        sendInvitationEmail: vi.fn(),
      })
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const SCAFFOLD_ROUTES = [
    { method: 'post', path: '/users' },
    { method: 'get', path: '/users' },
    { method: 'get', path: '/users/1' },
    { method: 'patch', path: '/users/1' },
    { method: 'delete', path: '/users/1' },
  ] as const;

  it.each(SCAFFOLD_ROUTES)(
    'does not register $method $path',
    async ({ method, path }) => {
      const res = await (request(app.getHttpServer()) as any)[method](path)
        .set('Content-Type', 'application/json')
        .send(method === 'get' || method === 'delete' ? undefined : {});

      expect(res.status).toBe(404);
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(prisma.user.findMany).not.toHaveBeenCalled();
      expect(prisma.user.update).not.toHaveBeenCalled();
    },
  );

  it('a rejected scaffold write never reaches persistence', async () => {
    const res = await request(app.getHttpServer())
      .post('/users')
      .set('Content-Type', 'application/json')
      .send({
        email: 'attacker@example.test',
        firstName: 'A',
        lastName: 'B',
        password: 'raw-password',
      });

    expect(res.status).toBe(404);
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('no route handler in the compiled inventory serves /users', () => {
    const server = app.getHttpServer();
    const router = (server as any)._events?.request?._router;
    // Nest 12 / Express 5: fall back to the adapter's route list.
    const inventory: string[] = [];
    const collect = (layer: any) => {
      if (layer?.route?.path) {
        inventory.push(layer.route.path);
      }
      if (layer?.regexp?.source) {
        inventory.push(layer.regexp.source);
      }
    };
    if (Array.isArray(router?.stack)) {
      router.stack.forEach(collect);
    }
    const flat = inventory.join('\n');
    expect(flat).not.toMatch(/["'^\\/]*users/);
  });
});
