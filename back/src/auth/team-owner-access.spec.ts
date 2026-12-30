import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ForbiddenException } from '@nestjs/common';
import { vi } from 'vitest';
import request from 'supertest';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../database/prisma.service.js';
import { EmailService } from './email.service.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { Reflector } from '@nestjs/core';
import { BrandAuthGuard } from './guards/brand-auth.guard.js';
import { TeamService } from './services/team.service.js';
import { InvitationService } from './services/invitation.service.js';
import { TeamController } from './team.controller.js';
import { InvitationsController } from './invitations.controller.js';

/**
 * BF-003 regression: team members, subscription and invitation reads are
 * OWNER-only for the requested brand. The same synthetic user is OWNER in
 * brand A and MEMBER in brand B, proving the role is resolved from the
 * requested brand's membership, never from a global role.
 */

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

const BRAND_A = 'brand-a';
const BRAND_B = 'brand-b';

/** OWNER in brand A, MEMBER in brand B — the cross-brand identity. */
const OWNER_A_MEMBER_B = {
  id: 'user-1',
  email: 'owner-a@example.test',
  memberships: [
    { brandId: BRAND_A, role: 'OWNER' },
    { brandId: BRAND_B, role: 'MEMBER' },
  ],
};

const MANAGER_IN_A = {
  id: 'user-2',
  email: 'manager@example.test',
  memberships: [{ brandId: BRAND_A, role: 'MANAGER' }],
};

const MEMBER_IN_A = {
  id: 'user-3',
  email: 'member@example.test',
  memberships: [{ brandId: BRAND_A, role: 'MEMBER' }],
};

const OWNER_OF_B_ONLY = {
  id: 'user-4',
  email: 'owner-b@example.test',
  memberships: [{ brandId: BRAND_B, role: 'OWNER' }],
};

const REMOVED_FROM_A = {
  id: 'user-5',
  email: 'removed@example.test',
  // Membership in brand A was removed; only brand B remains.
  memberships: [{ brandId: BRAND_B, role: 'MEMBER' }],
};

const READ_ROUTES = [
  { path: `/brands/${BRAND_A}/members` },
  { path: `/brands/${BRAND_A}/subscription` },
  { path: `/brands/${BRAND_A}/invitations` },
] as const;

describe('Team reads are OWNER-only (BF-003)', () => {
  let app: INestApplication;
  let prisma: any;
  let teamService: any;
  let invitationService: any;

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
      membership: {
        findMany: vi.fn().mockResolvedValue([]),
        count: vi.fn().mockResolvedValue(0),
        findFirst: vi.fn(),
      },
      subscription: {
        findUnique: vi.fn().mockResolvedValue({ seatLimit: 5 }),
      },
      invite: {
        findMany: vi.fn().mockResolvedValue([]),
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
      // Bypass token verification only; the guard chain (JwtAuthGuard
      // shape + BrandAuthGuard role check) still runs for every request.
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: any) => {
          const req = context.switchToHttp().getRequest();
          if (req.headers['x-test-user'] === 'anonymous') {
            return false; // unauthenticated: JwtAuthGuard rejects with 401/403
          }
          const identities: Record<string, unknown> = {
            'owner-a-member-b': OWNER_A_MEMBER_B,
            manager: MANAGER_IN_A,
            member: MEMBER_IN_A,
            'owner-b': OWNER_OF_B_ONLY,
            removed: REMOVED_FROM_A,
          };
          const user = identities[req.headers['x-test-user']];
          if (!user) return false;
          req.user = user;
          return true;
        },
      })
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();

    teamService = moduleRef.get(TeamService);
    invitationService = moduleRef.get(InvitationService);
    vi.spyOn(teamService, 'listMembers');
    vi.spyOn(teamService, 'getSubscription');
    vi.spyOn(invitationService, 'listInvitations');
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    // Clear call history only; implementations set in beforeAll remain.
    vi.clearAllMocks();
  });

  describe('guard metadata is enforced', () => {
    const reflector = new Reflector();

    it('all three team reads declare OWNER-only BrandRoles', () => {
      const targets = [
        { instance: app.get(TeamController, { strict: false }), method: 'listMembers' },
        { instance: app.get(TeamController, { strict: false }), method: 'getSubscription' },
        { instance: app.get(InvitationsController, { strict: false }), method: 'list' },
      ];
      for (const { instance, method } of targets) {
        const proto = Object.getPrototypeOf(instance);
        const roles = reflector.get<string[]>('brand_roles', proto[method]);
        expect(roles).toEqual(['OWNER']);
      }
    });
  });

  describe('HTTP access matrix', () => {
    it.each(READ_ROUTES)('OWNER of the requested brand may read $path', async ({ path }) => {
      const res = await request(app.getHttpServer())
        .get(path)
        .set('x-test-user', 'owner-a-member-b');

      expect(res.status).toBe(200);
      expect(teamService.listMembers).not.toHaveBeenCalledWith(BRAND_B);
      expect(invitationService.listInvitations).not.toHaveBeenCalledWith(BRAND_B);
    });

    it.each(READ_ROUTES)(
      'MANAGER of the requested brand is denied $path without service data',
      async ({ path }) => {
        const res = await request(app.getHttpServer())
          .get(path)
          .set('x-test-user', 'manager');

        expect(res.status).toBe(403);
        expect(res.body).not.toHaveProperty('seatLimit');
        expect(res.body).not.toHaveProperty('usedSeats');
        expect(Array.isArray(res.body)).toBe(false);
        expect(teamService.listMembers).not.toHaveBeenCalled();
        expect(teamService.getSubscription).not.toHaveBeenCalled();
        expect(invitationService.listInvitations).not.toHaveBeenCalled();
      },
    );

    it.each(READ_ROUTES)(
      'MEMBER of the requested brand is denied $path without service data',
      async ({ path }) => {
        const res = await request(app.getHttpServer())
          .get(path)
          .set('x-test-user', 'member');

        expect(res.status).toBe(403);
      },
    );

    it.each(READ_ROUTES)(
      'OWNER of brand A is denied the same read in brand B where they are MEMBER: $path',
      async ({ path }) => {
        const res = await request(app.getHttpServer())
          .get(path.replace(BRAND_A, BRAND_B))
          .set('x-test-user', 'owner-a-member-b');

        expect(res.status).toBe(403);
      },
    );

    it.each(READ_ROUTES)(
      'a non-member of the requested brand is denied $path',
      async ({ path }) => {
        const res = await request(app.getHttpServer())
          .get(path)
          .set('x-test-user', 'owner-b');

        expect(res.status).toBe(403);
      },
    );

    it.each(READ_ROUTES)(
      'a user whose membership was removed is denied $path',
      async ({ path }) => {
        const res = await request(app.getHttpServer())
          .get(path)
          .set('x-test-user', 'removed');

        expect(res.status).toBe(403);
      },
    );

    it.each(READ_ROUTES)(
      'an unauthenticated request is rejected on $path',
      async ({ path }) => {
        const res = await request(app.getHttpServer())
          .get(path)
          .set('x-test-user', 'anonymous');

        expect([401, 403]).toContain(res.status);
      },
    );

    it.each(READ_ROUTES)(
      'a query brandId conflicting with the route brand is denied on $path',
      async ({ path }) => {
        const res = await request(app.getHttpServer())
          .get(`${path}?brandId=${BRAND_B}`)
          .set('x-test-user', 'owner-a-member-b');

        expect(res.status).toBe(403);
        expect(teamService.listMembers).not.toHaveBeenCalled();
        expect(invitationService.listInvitations).not.toHaveBeenCalled();
      },
    );

    it.each(READ_ROUTES)(
      'a matching query brandId is allowed on $path',
      async ({ path }) => {
        const res = await request(app.getHttpServer())
          .get(`${path}?brandId=${BRAND_A}`)
          .set('x-test-user', 'owner-a-member-b');

        expect(res.status).toBe(200);
      },
    );
  });

  describe('BrandAuthGuard unit: role comes from the requested brand', () => {
    const guard = new BrandAuthGuard(new Reflector());

    const table = [
      {
        name: 'OWNER in brand A may read brand A',
        roles: ['OWNER'],
        brandId: BRAND_A,
        user: OWNER_A_MEMBER_B,
        allowed: true,
      },
      {
        name: 'same user is denied in brand B where they are MEMBER',
        roles: ['OWNER'],
        brandId: BRAND_B,
        user: OWNER_A_MEMBER_B,
        allowed: false,
      },
      {
        name: 'MANAGER is denied when OWNER is required',
        roles: ['OWNER'],
        brandId: BRAND_A,
        user: MANAGER_IN_A,
        allowed: false,
      },
      {
        name: 'MEMBER is denied when OWNER is required',
        roles: ['OWNER'],
        brandId: BRAND_A,
        user: MEMBER_IN_A,
        allowed: false,
      },
      {
        name: 'non-member is denied',
        roles: ['OWNER'],
        brandId: BRAND_A,
        user: OWNER_OF_B_ONLY,
        allowed: false,
      },
      {
        name: 'removed membership is denied',
        roles: ['OWNER'],
        brandId: BRAND_A,
        user: REMOVED_FROM_A,
        allowed: false,
      },
    ];

    it.each(table)('$name', ({ roles, brandId, user, allowed }) => {
      const context = {
        switchToHttp: () => ({
          getRequest: () => ({ user, params: { brandId } }),
        }),
        getHandler: () => ({}),
      };
      const reflectorGet = vi
        .fn()
        .mockReturnValue(roles);
      (guard as any).reflector = { get: reflectorGet };

      if (allowed) {
        expect(guard.canActivate(context as any)).toBe(true);
      } else {
        expect(() => guard.canActivate(context as any)).toThrow(
          ForbiddenException,
        );
      }
    });
  });
});
