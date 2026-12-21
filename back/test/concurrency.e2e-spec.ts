import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service.js';
import { hashInviteToken } from '../src/auth/services/invite-token.util.js';
import {
  cleanupDatabase,
  createTestApp,
  createUser,
  createUserAndBrand,
  createSubscription,
  extractAccessToken,
  extractCsrfToken,
  nextEmail,
} from './setup.js';

/**
 * Concurrency tests run against a real PostgreSQL test database.
 * Final database state is asserted, not only HTTP responses.
 */
describe('Concurrency (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let http: () => any;

  beforeEach(async () => {
    ({ app, prisma } = await createTestApp());
    http = () => request(app.getHttpServer());
  });

  afterEach(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await cleanupDatabase(prisma);
  });

  async function loginAs(email: string, password = 'Password123!') {
    const csrfRes = await http().get('/auth/csrf-token');
    const csrf = extractCsrfToken(csrfRes);
    const res = await http()
      .post('/auth/login')
      .set('Cookie', `csrf_token=${csrf}`)
      .set('x-csrf-token', csrf)
      .send({ email, password });
    expect(res.status).toBe(200);
    return { token: extractAccessToken(res), csrf };
  }

  async function getCsrf() {
    const res = await http().get('/auth/csrf-token');
    return extractCsrfToken(res);
  }

  async function anonCsrf() {
    const csrf = await getCsrf();
    return { Cookie: `csrf_token=${csrf}`, 'x-csrf-token': csrf };
  }

  function auth(token: string, csrf?: string) {
    const req: Record<string, string> = { Cookie: `access_token=${token}` };
    if (csrf) {
      req.Cookie += `; csrf_token=${csrf}`;
      req['x-csrf-token'] = csrf;
    }
    return req;
  }

  async function mkInvite(data: {
    email: string;
    brandId: string;
    ownerId: string;
    token: string;
    extra?: Record<string, any>;
  }) {
    return prisma.invite.create({
      data: {
        email: data.email,
        brandId: data.brandId,
        role: 'MEMBER',
        tokenHash: hashInviteToken(data.token),
        invitedById: data.ownerId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        ...data.extra,
      },
    });
  }

  it('allows exactly one acceptance when two requests race on the same invitation', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { user: owner, brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });
    await createSubscription(prisma, brand.id, 5);

    const inviteeEmail = nextEmail('invitee@example.com');
    const invitee = await createUser(prisma, { email: inviteeEmail });

    const rawToken = 'race-accept-token';
    await mkInvite({
      email: inviteeEmail,
      brandId: brand.id,
      ownerId: owner.id,
      token: rawToken,
    });

    const { token, csrf: csrf_token } = await loginAs(inviteeEmail);

    const [res1, res2] = await Promise.all([
      http()
        .post('/invitations/accept')
        .set(auth(token, csrf_token))
        .send({ token: rawToken }),
      http()
        .post('/invitations/accept')
        .set(auth(token, csrf_token))
        .send({ token: rawToken }),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 400]);

    // Final DB state: exactly one membership, invitation consumed once
    expect(
      await prisma.membership.count({
        where: { userId: invitee.id, brandId: brand.id },
      }),
    ).toBe(1);
    const invite = await prisma.invite.findFirstOrThrow({
      where: { email: inviteeEmail, brandId: brand.id },
    });
    expect(invite.acceptedAt).not.toBeNull();
    expect(invite.acceptedById).toBe(invitee.id);
  });

  it('awards the final seat to exactly one of two competing invitations', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { user: owner, brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });
    // Owner occupies 1 seat; 1 seat remains
    await createSubscription(prisma, brand.id, 2);

    const invitee1Email = nextEmail('invitee1@example.com');
    const invitee2Email = nextEmail('invitee2@example.com');
    const invitee1 = await createUser(prisma, { email: invitee1Email });
    const invitee2 = await createUser(prisma, { email: invitee2Email });

    await mkInvite({
      email: invitee1Email,
      brandId: brand.id,
      ownerId: owner.id,
      token: 'seat-race-1',
    });
    await mkInvite({
      email: invitee2Email,
      brandId: brand.id,
      ownerId: owner.id,
      token: 'seat-race-2',
    });

    const { token: token1, csrf: csrf_token1 } = await loginAs(invitee1Email);
    const { token: token2, csrf: csrf_token2 } = await loginAs(invitee2Email);

    const [res1, res2] = await Promise.all([
      http()
        .post('/invitations/accept')
        .set(auth(token1, csrf_token1))
        .send({ token: 'seat-race-1' }),
      http()
        .post('/invitations/accept')
        .set(auth(token2, csrf_token2))
        .send({ token: 'seat-race-2' }),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);
    expect([res1.body.code, res2.body.code]).toContain('SEAT_LIMIT_REACHED');

    // Final DB state: owner + exactly one invitee
    expect(await prisma.membership.count({ where: { brandId: brand.id } })).toBe(2);

    const winner = res1.status === 200 ? invitee1 : invitee2;
    expect(await prisma.membership.count({ where: { brandId: brand.id, userId: winner.id } })).toBe(1);
    expect(await prisma.invite.count({ where: { brandId: brand.id, acceptedById: winner.id } })).toBe(1);

    // The losing invitation remains pending and usable
    const loserToken =
      res1.status === 200 ? 'seat-race-2' : 'seat-race-1';
    const loser = await prisma.invite.findFirstOrThrow({
      where: { tokenHash: hashInviteToken(loserToken) },
    });
    expect(loser.acceptedAt).toBeNull();
  });

  it('creates exactly one invitation for concurrent create requests', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });
    await createSubscription(prisma, brand.id, 5);

    const { token, csrf: csrf_token } = await loginAs(ownerEmail);
    const email = nextEmail('dup@example.com');

    const [res1, res2] = await Promise.all([
      http()
        .post(`/brands/${brand.id}/invitations`)
        .set(auth(token, csrf_token))
        .send({ email, role: 'MEMBER' }),
      http()
        .post(`/brands/${brand.id}/invitations`)
        .set(auth(token, csrf_token))
        .send({ email, role: 'MEMBER' }),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 400]);

    expect(
      await prisma.invite.count({
        where: { email, brandId: brand.id, revokedAt: null, acceptedAt: null },
      }),
    ).toBe(1);
  });

  it('registers exactly one account for concurrent invitation registrations', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { user: owner, brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });
    await createSubscription(prisma, brand.id, 5);

    const rawToken = 'race-register-token';
    const regEmail = 'race-register@example.com';
    await mkInvite({
      email: regEmail,
      brandId: brand.id,
      ownerId: owner.id,
      token: rawToken,
    });

    const anonHeaders = await anonCsrf();
    const [res1, res2] = await Promise.all([
      http().post('/invitations/register').set(anonHeaders).send({
        token: rawToken,
        firstName: 'Race',
        lastName: 'One',
        password: 'Password123!',
      }),
      http().post('/invitations/register').set(anonHeaders).send({
        token: rawToken,
        firstName: 'Race',
        lastName: 'Two',
        password: 'Password123!',
      }),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 400]);

    // Final DB state: one user, one membership, invitation consumed once
    expect(await prisma.user.count({ where: { email: regEmail } })).toBe(1);
    expect(await prisma.membership.count({ where: { brandId: brand.id } })).toBe(2);
    const invite = await prisma.invite.findFirstOrThrow({
      where: { email: regEmail },
    });
    expect(invite.acceptedAt).not.toBeNull();
  });

  it('registers one account when different brands invite the same email', async () => {
    const email = nextEmail('shared@example.com');
    const headers = await anonCsrf();
    const invites = await Promise.all(['a', 'b'].map(async (letter) => {
      const { user, brand } = await createUserAndBrand(prisma);
      await createSubscription(prisma, brand.id, 3);
      const token = letter.repeat(64);
      await mkInvite({ email, brandId: brand.id, ownerId: user.id, token });
      return token;
    }));
    const responses = await Promise.all(invites.map(token =>
      http().post('/invitations/register').set(headers).send({
        token, firstName: 'Shared', lastName: 'User', password: 'Password123!',
      }),
    ));
    expect(responses.map(r => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
    const account = await prisma.user.findUniqueOrThrow({ where: { email } });
    const memberships = await prisma.membership.findMany({ where: { userId: account.id } });
    expect(memberships).toHaveLength(1);
    const rows = await prisma.invite.findMany({ where: { email } });
    expect(rows.filter(row => row.acceptedAt)).toMatchObject([
      { acceptedById: account.id, brandId: memberships[0].brandId },
    ]);
    expect(rows.filter(row => !row.acceptedAt && !row.revokedAt)).toHaveLength(1);
  });

  it('serializes concurrent revocation and acceptance to a consistent state', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { user: owner, brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });
    await createSubscription(prisma, brand.id, 5);

    const inviteeEmail = nextEmail('invitee@example.com');
    const invitee = await createUser(prisma, { email: inviteeEmail });

    const rawToken = 'revoke-accept-race';
    const invite = await mkInvite({
      email: inviteeEmail,
      brandId: brand.id,
      ownerId: owner.id,
      token: rawToken,
    });

    const { token: ownerToken, csrf: csrf_ownerToken } = await loginAs(ownerEmail);
    const { token: inviteeToken, csrf: csrf_inviteeToken } = await loginAs(inviteeEmail);

    const [revokeRes, acceptRes] = await Promise.all([
      http()
        .delete(`/brands/${brand.id}/invitations/${invite.id}`)
        .set(auth(ownerToken, csrf_ownerToken)),
      http()
        .post('/invitations/accept')
        .set(auth(inviteeToken, csrf_inviteeToken))
        .send({ token: rawToken }),
    ]);

    expect([acceptRes.status, revokeRes.status].sort((a, b) => a - b)).toEqual([200, 400]);

    // Final DB state is consistent: never both revoked and accepted
    const finalInvite = await prisma.invite.findUniqueOrThrow({
      where: { id: invite.id },
    });
    if (finalInvite.revokedAt) {
      expect(finalInvite.acceptedAt).toBeNull();
      expect(
        await prisma.membership.count({
          where: { userId: invitee.id, brandId: brand.id },
        }),
      ).toBe(0);
    } else {
      expect(finalInvite.acceptedAt).not.toBeNull();
      expect(
        await prisma.membership.count({
          where: { userId: invitee.id, brandId: brand.id },
        }),
      ).toBe(1);
    }
  });

  it('keeps the invitation valid when resend races with acceptance', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { user: owner, brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });
    await createSubscription(prisma, brand.id, 5);

    const inviteeEmail = nextEmail('invitee@example.com');
    const invitee = await createUser(prisma, { email: inviteeEmail });

    const rawToken = 'resend-accept-race';
    const invite = await mkInvite({
      email: inviteeEmail,
      brandId: brand.id,
      ownerId: owner.id,
      token: rawToken,
    });
    // Backdate to bypass the resend cooldown
    await prisma.invite.update({
      where: { id: invite.id },
      data: { updatedAt: new Date(Date.now() - 10 * 60 * 1000) },
    });

    const { token: ownerToken, csrf: csrf_ownerToken } = await loginAs(ownerEmail);
    const { token: inviteeToken, csrf: csrf_inviteeToken } = await loginAs(inviteeEmail);

    const [resendRes, acceptRes] = await Promise.all([
      http()
        .post(`/brands/${brand.id}/invitations/${invite.id}/resend`)
        .set(auth(ownerToken, csrf_ownerToken)),
      http()
        .post('/invitations/accept')
        .set(auth(inviteeToken, csrf_inviteeToken))
        .send({ token: rawToken }),
    ]);

    // Final DB state must be consistent regardless of interleaving
    const finalInvite = await prisma.invite.findUniqueOrThrow({
      where: { id: invite.id },
    });

    if (acceptRes.status === 200) {
      // Acceptance won: membership exists and invitation is consumed
      expect(finalInvite.acceptedAt).not.toBeNull();
      expect(
        await prisma.membership.count({
          where: { userId: invitee.id, brandId: brand.id },
        }),
      ).toBe(1);
    } else {
      // Acceptance lost (e.g. resend replaced the token first):
      // no membership, invitation not consumed
      expect(
        await prisma.membership.count({
          where: { userId: invitee.id, brandId: brand.id },
        }),
      ).toBe(0);
      expect(finalInvite.acceptedAt).toBeNull();
    }

    if (acceptRes.status === 200) {
      expect(resendRes.status).toBe(400);
    } else {
      expect(resendRes.status).toBe(200);
      // A rotated token is unknown at lookup, or stale at the conditional write.
      expect([400, 404]).toContain(acceptRes.status);
    }
    expect(finalInvite.tokenHash === hashInviteToken(rawToken)).toBe(acceptRes.status === 200);
    expect(finalInvite.acceptedById).toBe(acceptRes.status === 200 ? invitee.id : null);
  });
});
