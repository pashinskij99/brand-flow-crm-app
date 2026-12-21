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

describe('Token security (integration)', () => {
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

  it('treats malformed and unknown tokens as INVALID for preview', async () => {
    const { brand } = await createUserAndBrand(prisma);
    await createSubscription(prisma, brand.id, 5);

    await http().post('/invitations/preview').set(await anonCsrf()).send({ token: '' }).expect(400);
    for (const token of ['a'.repeat(64), 'x', 'not-a-valid-token', 'a'.repeat(1000)]) {
      const res = await http()
        .post('/invitations/preview')
        .set(await anonCsrf())
        .send({ token });
      expect(res.status).toBe(200);
      expect(res.body.state).toBe('INVALID');
      expect(res.body.email).toBeNull();
      expect(res.body.brandId).toBeNull();
    }
  });

  it('rejects expired, revoked and accepted tokens for acceptance and registration', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { user: owner, brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });
    await createSubscription(prisma, brand.id, 5);

    const inviteeEmail = nextEmail('invitee@example.com');
    const invitee = await createUser(prisma, { email: inviteeEmail });

    await mkInvite({
      email: inviteeEmail,
      brandId: brand.id,
      ownerId: owner.id,
      token: 'expired-token',
      extra: { expiresAt: new Date(Date.now() - 1000) },
    });
    await mkInvite({
      email: inviteeEmail,
      brandId: brand.id,
      ownerId: owner.id,
      token: 'revoked-token',
      extra: { revokedAt: new Date() },
    });
    await mkInvite({
      email: inviteeEmail,
      brandId: brand.id,
      ownerId: owner.id,
      token: 'accepted-token',
      extra: { acceptedAt: new Date(), acceptedById: invitee.id },
    });

    const { token, csrf: csrf_token } = await loginAs(inviteeEmail);

    const expired = await http()
      .post('/invitations/accept')
      .set(auth(token, csrf_token))
      .send({ token: 'expired-token' });
    expect(expired.status).toBe(400);
    expect(expired.body.code).toBe('INVITATION_EXPIRED');

    const revoked = await http()
      .post('/invitations/accept')
      .set(auth(token, csrf_token))
      .send({ token: 'revoked-token' });
    expect(revoked.status).toBe(400);
    expect(revoked.body.code).toBe('INVITATION_REVOKED');

    const accepted = await http()
      .post('/invitations/accept')
      .set(auth(token, csrf_token))
      .send({ token: 'accepted-token' });
    expect(accepted.status).toBe(400);
    expect(accepted.body.code).toBe('INVITATION_ALREADY_ACCEPTED');

    const unknown = await http()
      .post('/invitations/accept')
      .set(auth(token, csrf_token))
      .send({ token: 'never-existed-token' });
    expect(unknown.status).toBe(404);
    expect(unknown.body.code).toBe('INVITATION_NOT_FOUND');

    // Registration flow rejects the same states
    const regExpired = await http().post('/invitations/register').set(await anonCsrf()).send({
      token: 'expired-token',
      firstName: 'A',
      lastName: 'B',
      password: 'Password123!',
    });
    expect(regExpired.status).toBe(400);
    expect(regExpired.body.code).toBe('INVITATION_EXPIRED');

    const regRevoked = await http().post('/invitations/register').set(await anonCsrf()).send({
      token: 'revoked-token',
      firstName: 'A',
      lastName: 'B',
      password: 'Password123!',
    });
    expect(regRevoked.status).toBe(400);
    expect(regRevoked.body.code).toBe('INVITATION_REVOKED');

    const regAccepted = await http().post('/invitations/register').set(await anonCsrf()).send({
      token: 'accepted-token',
      firstName: 'A',
      lastName: 'B',
      password: 'Password123!',
    });
    expect(regAccepted.status).toBe(400);
    expect(regAccepted.body.code).toBe('INVITATION_ALREADY_ACCEPTED');
  });

  it('replaces the token after resend and invalidates the old one', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { user: owner, brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });
    await createSubscription(prisma, brand.id, 5);

    const oldRawToken = 'old-resend-token';
    const invite = await mkInvite({
      email: 'resend@example.com',
      brandId: brand.id,
      ownerId: owner.id,
      token: oldRawToken,
    });

    // Bypass the resend cooldown by backdating updatedAt
    await prisma.invite.update({
      where: { id: invite.id },
      data: { updatedAt: new Date(Date.now() - 10 * 60 * 1000) },
    });

    const { token, csrf: csrf_token } = await loginAs(ownerEmail);
    const resendRes = await http()
      .post(`/brands/${brand.id}/invitations/${invite.id}/resend`)
      .set(auth(token, csrf_token));
    expect(resendRes.status).toBe(200);
    expect(resendRes.body.status).toBe('PENDING');

    // The stored hash changed - the old raw token no longer matches
    const updated = await prisma.invite.findUniqueOrThrow({
      where: { id: invite.id },
    });
    expect(updated.tokenHash).not.toBe(invite.tokenHash);
    expect(updated.tokenHash).not.toBe(oldRawToken);

    // Old token is now invalid for preview and acceptance
    const oldPreview = await http()
      .post('/invitations/preview')
      .set(await anonCsrf())
      .send({ token: oldRawToken });
    expect(oldPreview.body.state).toBe('INVALID');

    const oldAccept = await http()
      .post('/invitations/accept')
      .set(auth(token, csrf_token))
      .send({ token: oldRawToken });
    expect(oldAccept.status).toBe(404);
    expect(oldAccept.body.code).toBe('INVITATION_NOT_FOUND');
  });

  it('stores only a SHA-256 hash of the token and never returns it', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { user: owner, brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });
    await createSubscription(prisma, brand.id, 5);

    const rawToken = 'hash-check-token';
    await mkInvite({
      email: 'hash@example.com',
      brandId: brand.id,
      ownerId: owner.id,
      token: rawToken,
    });

    const invite = await prisma.invite.findFirstOrThrow({
      where: { email: 'hash@example.com' },
    });
    expect(invite.tokenHash).toBe(hashInviteToken(rawToken));
    expect(invite.tokenHash).not.toBe(rawToken);
    expect(invite.tokenHash).toHaveLength(64); // sha256 hex

    // Preview response contains no token material
    const preview = await http()
      .post('/invitations/preview')
      .set(await anonCsrf())
      .send({ token: rawToken });
    expect(JSON.stringify(preview.body)).not.toContain(rawToken);
    expect(JSON.stringify(preview.body)).not.toContain(invite.tokenHash);
  });

  it('excludes tokenHash from all management API responses', async () => {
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
    expect(listRes.body[0].tokenHash).toBeUndefined();

    const inviteId = createRes.body.id;
    await prisma.invite.update({
      where: { id: inviteId },
      data: { updatedAt: new Date(Date.now() - 10 * 60 * 1000) },
    });

    const resendRes = await http()
      .post(`/brands/${brand.id}/invitations/${inviteId}/resend`)
      .set(auth(token, csrf_token));
    expect(resendRes.body.tokenHash).toBeUndefined();

    const revokeRes = await http()
      .delete(`/brands/${brand.id}/invitations/${inviteId}`)
      .set(auth(token, csrf_token));
    expect(revokeRes.body.tokenHash).toBeUndefined();
  });

  it('sets httpOnly auth cookies on invitation registration', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { user: owner, brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });
    await createSubscription(prisma, brand.id, 5);

    const rawToken = 'cookie-check-token';
    await mkInvite({
      email: 'cookie@example.com',
      brandId: brand.id,
      ownerId: owner.id,
      token: rawToken,
    });

    const res = await http().post('/invitations/register').set(await anonCsrf()).send({
      token: rawToken,
      firstName: 'Cookie',
      lastName: 'Check',
      password: 'Password123!',
    });
    expect(res.status).toBe(201);

    const cookies = (res.headers['set-cookie'] as string[]) ?? [];
    const access = cookies.find((c) => c.startsWith('access_token='));
    const refresh = cookies.find((c) => c.startsWith('refresh_token='));
    expect(access).toBeDefined();
    expect(refresh).toBeDefined();
    expect(access).toMatch(/HttpOnly/i);
    expect(refresh).toMatch(/HttpOnly/i);
    // No invite token material in cookies or body
    expect(JSON.stringify(res.body)).not.toContain(rawToken);
  });

  it('limits repeated previews and prevents caching', async () => {
    const headers = await anonCsrf();
    for (let i = 0; i < 10; i++) {
      await http().post('/invitations/preview').set(headers)
        .send({ token: 'b'.repeat(64) }).expect(200).expect('Cache-Control', /no-store/);
    }
    await http().post('/invitations/preview').set(headers)
      .send({ token: 'b'.repeat(64) }).expect(429);
  });

  it('enforces CSRF protection on invitation endpoints', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });
    await createSubscription(prisma, brand.id, 5);

    const { token, csrf: csrf_token } = await loginAs(ownerEmail);

    // Missing CSRF header -> rejected
    const noHeader = await http()
      .post(`/brands/${brand.id}/invitations`)
      .set('Cookie', `access_token=${token}`)
      .send({ email: 'csrf@example.com', role: 'MEMBER' });
    expect(noHeader.status).toBe(401);

    // Mismatched CSRF header -> rejected
    const badHeader = await http()
      .post(`/brands/${brand.id}/invitations`)
      .set('Cookie', `access_token=${token}; csrf_token=${csrf_token}`)
      .set('x-csrf-token', 'wrong-csrf-value')
      .send({ email: 'csrf@example.com', role: 'MEMBER' });
    expect(badHeader.status).toBe(401);

    // Correct CSRF -> accepted
    const ok = await http()
      .post(`/brands/${brand.id}/invitations`)
      .set(auth(token, csrf_token))
      .send({ email: 'csrf@example.com', role: 'MEMBER' });
    expect(ok.status).toBe(201);
  });
});
