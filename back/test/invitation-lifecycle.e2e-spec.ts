import { createHash } from 'node:crypto';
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

describe('Invitation lifecycle (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let http: () => any;

  let deliveries: Awaited<ReturnType<typeof createTestApp>>['deliveries'];
  beforeEach(async () => {
    ({ app, prisma, deliveries } = await createTestApp());
    http = () => request(app.getHttpServer());
  });

  afterEach(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await cleanupDatabase(prisma);
  });

  async function getCsrf() {
    const res = await http().get('/auth/csrf-token');
    return extractCsrfToken(res);
  }

  async function loginAs(email: string, password = 'Password123!') {
    const csrf = await getCsrf();
    const res = await http()
      .post('/auth/login')
      .set('Cookie', `csrf_token=${csrf}`)
      .set('x-csrf-token', csrf)
      .send({ email, password });
    expect(res.status).toBe(200);
    const token = extractAccessToken(res);
    expect(token).toBeTruthy();
    return { token, csrf };
  }

  function auth(token: string, csrf?: string) {
    const req: Record<string, string> = { Cookie: `access_token=${token}` };
    if (csrf) {
      req.Cookie += `; csrf_token=${csrf}`;
      req['x-csrf-token'] = csrf;
    }
    return req;
  }

  // Headers for anonymous state-changing requests (preview/register)
  async function anonCsrf() {
    const csrf = await getCsrf();
    return { Cookie: `csrf_token=${csrf}`, 'x-csrf-token': csrf };
  }

  it('completes the full lifecycle: create -> preview -> register -> membership -> consumed', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
      brandName: 'Acme Corp',
    });
    await createSubscription(prisma, brand.id, 5);

    const { token, csrf: csrf_token } = await loginAs(ownerEmail);

    // 1. Owner creates an invitation
    const createRes = await http()
      .post(`/brands/${brand.id}/invitations`)
      .set(auth(token, csrf_token))
      .send({ email: 'invitee@example.com', role: 'MANAGER' });
    expect(createRes.status).toBe(201);
    const invitation = createRes.body;
    expect(invitation.email).toBe('invitee@example.com');
    expect(invitation.role).toBe('MANAGER');
    expect(invitation.status).toBe('PENDING');
    expect(invitation.tokenHash).toBeUndefined();
    expect(invitation.token).toBeUndefined();

    expect(deliveries).toHaveLength(1);
    const [{ token: rawToken, to, brand: name }] = deliveries;
    expect(to).toBe(invitation.email);
    expect(name).toBe('Acme Corp');
    expect(rawToken).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(invitation)).not.toContain(rawToken);

    // 2-3. Recipient opens the invitation - anonymous preview
    const previewRes = await http()
      .post('/invitations/preview')
      .set(await anonCsrf())
      .send({ token: rawToken });
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.state).toBe('REGISTER_REQUIRED');
    expect(previewRes.body.email).toBe('invitee@example.com');
    expect(previewRes.body.brandName).toBe('Acme Corp');
    expect(previewRes.body.role).toBe('MANAGER');

    // 4. Recipient registers through the invitation
    const registerRes = await http().post('/invitations/register').set(await anonCsrf()).send({
      token: rawToken,
      firstName: 'Flow',
      lastName: 'User',
      password: 'Password123!',
    });
    expect(registerRes.status).toBe(201);
    expect(registerRes.body.brandId).toBe(brand.id);
    expect(registerRes.body.role).toBe('MANAGER');
    expect(registerRes.body.membershipId).toBeDefined();
    expect(registerRes.body.userId).toBeDefined();

    // 5-6. Membership created with correct brand and role
    const membership = await prisma.membership.findUniqueOrThrow({
      where: {
        userId_brandId: {
          userId: registerRes.body.userId,
          brandId: brand.id,
        },
      },
    });
    expect(membership.role).toBe('MANAGER');

    // 7. Invitation is consumed
    const invite = await prisma.invite.findFirstOrThrow({
      where: { email: 'invitee@example.com', brandId: brand.id },
    });
    expect(invite.id).toBe(invitation.id);
    expect(invite.tokenHash).toBe(createHash('sha256').update(rawToken).digest('hex'));
    expect(Object.keys(registerRes.body).sort()).toEqual(['brandId', 'membershipId', 'role', 'userId']);
    await http().get('/auth/me').set(auth(extractAccessToken(registerRes))).expect(200);
    expect(invite.acceptedAt).not.toBeNull();
    expect(invite.acceptedById).toBe(registerRes.body.userId);

    // 8. Recipient cannot reuse the invitation
    const reuseRes = await http().post('/invitations/register').set(await anonCsrf()).send({
      token: rawToken,
      firstName: 'Again',
      lastName: 'User',
      password: 'Password123!',
    });
    expect(reuseRes.status).toBe(400);
    expect(reuseRes.body.code).toBe('INVITATION_ALREADY_ACCEPTED');

    // Preview now reports ALREADY_ACCEPTED
    const previewAfter = await http()
      .post('/invitations/preview')
      .set(await anonCsrf())
      .send({ token: rawToken });
    expect(previewAfter.body.state).toBe('ALREADY_ACCEPTED');
  });

  it('completes the lifecycle for an existing user via login + accept', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { user: owner, brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
      brandName: 'Acme Corp',
    });
    await createSubscription(prisma, brand.id, 5);

    const inviteeEmail = nextEmail('invitee@example.com');
    await createUser(prisma, { email: inviteeEmail });

    const rawToken = 'accept-flow-token';
    await prisma.invite.create({
      data: {
        email: inviteeEmail,
        brandId: brand.id,
        role: 'MANAGER',
        tokenHash: hashInviteToken(rawToken),
        invitedById: owner.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    // Anonymous preview: account exists -> LOGIN_REQUIRED
    const anonPreview = await http()
      .post('/invitations/preview')
      .set(await anonCsrf())
      .send({ token: rawToken });
    expect(anonPreview.body.state).toBe('LOGIN_REQUIRED');

    // Recipient logs in
    const { token: inviteeToken, csrf: csrf_inviteeToken } = await loginAs(inviteeEmail);

    // Authenticated preview: READY_TO_ACCEPT
    const authPreview = await http()
      .post('/invitations/preview')
      .set(auth(inviteeToken, csrf_inviteeToken))
      .send({ token: rawToken });
    expect(authPreview.body.state).toBe('READY_TO_ACCEPT');

    // Accept
    const acceptRes = await http()
      .post('/invitations/accept')
      .set(auth(inviteeToken, csrf_inviteeToken))
      .send({ token: rawToken });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.brandId).toBe(brand.id);
    expect(acceptRes.body.role).toBe('MANAGER');

    // Membership persisted with invited role
    const invitee = await prisma.user.findUniqueOrThrow({
      where: { email: inviteeEmail },
    });
    const membership = await prisma.membership.findUniqueOrThrow({
      where: { userId_brandId: { userId: invitee.id, brandId: brand.id } },
    });
    expect(membership.role).toBe('MANAGER');

    // Invitation consumed; second acceptance rejected
    const secondAccept = await http()
      .post('/invitations/accept')
      .set(auth(inviteeToken, csrf_inviteeToken))
      .send({ token: rawToken });
    expect(secondAccept.status).toBe(400);
    expect(secondAccept.body.code).toBe('INVITATION_ALREADY_ACCEPTED');
  });

  it('returns every preview state for the corresponding invitation state', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { user: owner, brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });

    const mkInvite = async (data: Record<string, any>) =>
      prisma.invite.create({
        data: {
          email: data.email,
          brandId: brand.id,
          role: 'MEMBER',
          tokenHash: hashInviteToken(data.token),
          invitedById: owner.id,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          ...data.extra,
        },
      });

    // INVALID: unknown token
    const unknown = await http()
      .post('/invitations/preview')
      .set(await anonCsrf())
      .send({ token: 'totally-unknown-token' });
    expect(unknown.body.state).toBe('INVALID');
    expect(unknown.body.email).toBeNull();

    // EXPIRED
    await mkInvite({
      email: 'expired@example.com',
      token: 'expired-token',
      extra: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expired = await http()
      .post('/invitations/preview')
      .set(await anonCsrf())
      .send({ token: 'expired-token' });
    expect(expired.body.state).toBe('EXPIRED');

    // REVOKED
    await mkInvite({
      email: 'revoked@example.com',
      token: 'revoked-token',
      extra: { revokedAt: new Date() },
    });
    const revoked = await http()
      .post('/invitations/preview')
      .set(await anonCsrf())
      .send({ token: 'revoked-token' });
    expect(revoked.body.state).toBe('REVOKED');

    // ALREADY_ACCEPTED
    await mkInvite({
      email: 'accepted@example.com',
      token: 'accepted-token',
      extra: { acceptedAt: new Date(), acceptedById: owner.id },
    });
    const accepted = await http()
      .post('/invitations/preview')
      .set(await anonCsrf())
      .send({ token: 'accepted-token' });
    expect(accepted.body.state).toBe('ALREADY_ACCEPTED');

    // SEAT_LIMIT_REACHED
    await createSubscription(prisma, brand.id, 1); // owner occupies the only seat
    await mkInvite({
      email: 'seat@example.com',
      token: 'seat-token',
    });
    const seat = await http()
      .post('/invitations/preview')
      .set(await anonCsrf())
      .send({ token: 'seat-token' });
    expect(seat.body.state).toBe('SEAT_LIMIT_REACHED');

    // REGISTER_REQUIRED (no subscription row -> unlimited seats)
    const brand2 = await prisma.brand.create({
      data: {
        name: 'No Sub Brand',
        slug: `no-sub-${Math.random().toString(36).slice(2, 8)}`,
        ownerId: owner.id,
      },
    });
    await prisma.invite.create({
      data: {
        email: 'fresh@example.com',
        brandId: brand2.id,
        role: 'MEMBER',
        tokenHash: hashInviteToken('fresh-token'),
        invitedById: owner.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });
    const fresh = await http()
      .post('/invitations/preview')
      .set(await anonCsrf())
      .send({ token: 'fresh-token' });
    expect(fresh.body.state).toBe('REGISTER_REQUIRED');

    // LOGIN_REQUIRED: account exists, anonymous request
    const existingEmail = nextEmail('existing@example.com');
    await createUser(prisma, { email: existingEmail });
    await prisma.invite.create({
      data: {
        email: existingEmail,
        brandId: brand2.id,
        role: 'MEMBER',
        tokenHash: hashInviteToken('login-token'),
        invitedById: owner.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });
    const loginRequired = await http()
      .post('/invitations/preview')
      .set(await anonCsrf())
      .send({ token: 'login-token' });
    expect(loginRequired.body.state).toBe('LOGIN_REQUIRED');

    // ACCOUNT_VERIFICATION_REQUIRED: unverified account
    const unverifiedEmail = nextEmail('unverified@example.com');
    await createUser(prisma, {
      email: unverifiedEmail,
      emailVerifiedAt: null,
    });
    await prisma.invite.create({
      data: {
        email: unverifiedEmail,
        brandId: brand2.id,
        role: 'MEMBER',
        tokenHash: hashInviteToken('unverified-token'),
        invitedById: owner.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });
    const unverified = await http()
      .post('/invitations/preview')
      .set(await anonCsrf())
      .send({ token: 'unverified-token' });
    expect(unverified.body.state).toBe('ACCOUNT_VERIFICATION_REQUIRED');

    // EMAIL_MISMATCH: authenticated as a different user
    const otherEmail = nextEmail('other@example.com');
    await createUser(prisma, { email: otherEmail });
    const { token: otherToken, csrf: csrf_otherToken } = await loginAs(otherEmail);
    const mismatch = await http()
      .post('/invitations/preview')
      .set(auth(otherToken, csrf_otherToken))
      .send({ token: 'login-token' });
    expect(mismatch.body.state).toBe('EMAIL_MISMATCH');
    expect(mismatch.body.authenticatedEmail).toBe(otherEmail);

    // READY_TO_ACCEPT: authenticated as the invited user
    const { token: existingToken, csrf: csrf_existingToken } = await loginAs(existingEmail);
    const ready = await http()
      .post('/invitations/preview')
      .set(auth(existingToken, csrf_existingToken))
      .send({ token: 'login-token' });
    expect(ready.body.state).toBe('READY_TO_ACCEPT');
  });

  it.each(['User', 'Membership', 'Invite'] as const)(
    'rolls back registration and permits retry after a failed %s write',
    async (table) => {
      const { user, brand } = await createUserAndBrand(prisma);
      await createSubscription(prisma, brand.id, 5);
      const token = 'f'.repeat(64);
      const email = nextEmail('recipient@example.com');
      const invite = await prisma.invite.create({ data: {
        email, brandId: brand.id, invitedById: user.id, role: 'MEMBER',
        tokenHash: hashInviteToken(token), expiresAt: new Date(Date.now() + 60000),
      } });
      const headers = await anonCsrf();
      const register = () => http().post('/invitations/register').set(headers).send({
        token, firstName: 'Roll', lastName: 'Back', password: 'Password123!',
      });

      // NOT VALID exempts existing fixtures. PostgreSQL still checks every new write.
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "${table}" ADD CONSTRAINT fail_invite_write CHECK (false) NOT VALID`,
      );
      try {
        await register().expect(500, { statusCode: 500, message: 'Internal server error' });
      } finally {
        await prisma.$executeRawUnsafe(`ALTER TABLE "${table}" DROP CONSTRAINT fail_invite_write`);
      }
      expect(await prisma.user.count({ where: { email } })).toBe(0);
      expect(await prisma.membership.count({ where: { brandId: brand.id } })).toBe(1);
      expect(await prisma.invite.findUniqueOrThrow({ where: { id: invite.id } }))
        .toMatchObject({ acceptedById: null, acceptedAt: null, revokedAt: null, tokenHash: invite.tokenHash });
      await register().expect(201);
    },
  );

  it('leaves registration retryable when subscription validation fails', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { user: owner, brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });
    // Seat limit 1: the owner occupies the only seat
    await createSubscription(prisma, brand.id, 1);

    const rawToken = 'rollback-seat-token';
    await prisma.invite.create({
      data: {
        email: 'rollback@example.com',
        brandId: brand.id,
        role: 'MEMBER',
        tokenHash: hashInviteToken(rawToken),
        invitedById: owner.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    const res = await http().post('/invitations/register').set(await anonCsrf()).send({
      token: rawToken,
      firstName: 'Roll',
      lastName: 'Back',
      password: 'Password123!',
    });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SEAT_LIMIT_REACHED');

    // No user, membership, or consumption persisted
    expect(
      await prisma.user.findUnique({ where: { email: 'rollback@example.com' } }),
    ).toBeNull();
    expect(await prisma.membership.count({ where: { brandId: brand.id } })).toBe(1);
    const invite = await prisma.invite.findFirstOrThrow({
      where: { email: 'rollback@example.com' },
    });
    expect(invite.acceptedAt).toBeNull();

    // The invitation remains valid and usable once a seat frees up
    await prisma.subscription.update({
      where: { brandId: brand.id },
      data: { seatLimit: 5 },
    });
    const retry = await http().post('/invitations/register').set(await anonCsrf()).send({
      token: rawToken,
      firstName: 'Roll',
      lastName: 'Back',
      password: 'Password123!',
    });
    expect(retry.status).toBe(201);
  });

  it('rolls back an existing user membership if consumption fails and allows retry', async () => {
    const { user, brand } = await createUserAndBrand(prisma);
    await createSubscription(prisma, brand.id, 3);
    const recipient = await createUser(prisma);
    const raw = 'd'.repeat(64);
    const invite = await prisma.invite.create({ data: {
      email: recipient.email, brandId: brand.id, invitedById: user.id, role: 'MANAGER',
      tokenHash: hashInviteToken(raw), expiresAt: new Date(Date.now() + 60000),
    } });
    const { token, csrf } = await loginAs(recipient.email);
    const accept = () => http().post('/invitations/accept').set(auth(token, csrf)).send({ token: raw });
    await prisma.$executeRaw`ALTER TABLE "Invite" ADD CONSTRAINT fail_consumption CHECK ("acceptedAt" IS NULL)`;
    try {
      await accept().expect(500);
    } finally {
      await prisma.$executeRaw`ALTER TABLE "Invite" DROP CONSTRAINT fail_consumption`;
    }
    expect(await prisma.membership.count({ where: { userId: recipient.id } })).toBe(0);
    expect(await prisma.invite.findUniqueOrThrow({ where: { id: invite.id } }))
      .toMatchObject({ acceptedAt: null, acceptedById: null, revokedAt: null });
    await accept().expect(200);
    expect(await prisma.membership.findMany({ where: { userId: recipient.id } }))
      .toMatchObject([{ brandId: brand.id, role: 'MANAGER' }]);
  });

  it('rolls back membership when seat validation fails at acceptance', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { user: owner, brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });
    // Seat limit 1: the owner occupies the only seat
    await createSubscription(prisma, brand.id, 1);

    const inviteeEmail = nextEmail('invitee@example.com');
    const invitee = await createUser(prisma, { email: inviteeEmail });

    const rawToken = 'rollback-consume-token';
    await prisma.invite.create({
      data: {
        email: inviteeEmail,
        brandId: brand.id,
        role: 'MEMBER',
        tokenHash: hashInviteToken(rawToken),
        invitedById: owner.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    const { token: inviteeToken, csrf: csrf_inviteeToken } = await loginAs(inviteeEmail);
    const res = await http()
      .post('/invitations/accept')
      .set(auth(inviteeToken, csrf_inviteeToken))
      .send({ token: rawToken });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SEAT_LIMIT_REACHED');

    // No membership persisted, invitation still pending
    expect(
      await prisma.membership.findFirst({
        where: { userId: invitee.id, brandId: brand.id },
      }),
    ).toBeNull();
    const invite = await prisma.invite.findFirstOrThrow({
      where: { email: inviteeEmail },
    });
    expect(invite.acceptedAt).toBeNull();

    // Invitation remains valid once a seat frees up
    await prisma.subscription.update({
      where: { brandId: brand.id },
      data: { seatLimit: 5 },
    });
    const retry = await http()
      .post('/invitations/accept')
      .set(auth(inviteeToken, csrf_inviteeToken))
      .send({ token: rawToken });
    expect(retry.status).toBe(200);
  });

  it('lists and revokes invitations, excluding sensitive fields', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });
    await createSubscription(prisma, brand.id, 5);

    const { token, csrf: csrf_token } = await loginAs(ownerEmail);

    const createRes = await http()
      .post(`/brands/${brand.id}/invitations`)
      .set(auth(token, csrf_token))
      .send({ email: 'invitee@example.com', role: 'MEMBER' });
    expect(createRes.status).toBe(201);
    expect(createRes.body.tokenHash).toBeUndefined();
    expect(createRes.body.token).toBeUndefined();

    const listRes = await http()
      .get(`/brands/${brand.id}/invitations`)
      .set(auth(token, csrf_token));
    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(1);
    expect(listRes.body[0].tokenHash).toBeUndefined();
    expect(listRes.body[0].invitedBy.email).toBe(ownerEmail);

    const revokeRes = await http()
      .delete(`/brands/${brand.id}/invitations/${createRes.body.id}`)
      .set(auth(token, csrf_token));
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.status).toBe('REVOKED');

    const listRes2 = await http()
      .get(`/brands/${brand.id}/invitations`)
      .set(auth(token, csrf_token));
    expect(listRes2.body[0].status).toBe('REVOKED');
  });
});
