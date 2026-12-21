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

describe('Authorization (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let http: () => any;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    http = () => request(app.getHttpServer());
  });

  afterAll(async () => {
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
    role?: string;
    extra?: Record<string, any>;
  }) {
    return prisma.invite.create({
      data: {
        email: data.email,
        brandId: data.brandId,
        role: (data.role ?? 'MEMBER') as any,
        tokenHash: hashInviteToken(data.token),
        invitedById: data.ownerId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        ...data.extra,
      },
    });
  }

  it('rejects anonymous users from managing invitations', async () => {
    const { brand } = await createUserAndBrand(prisma);
    await createSubscription(prisma, brand.id, 5);

    // Pass CSRF validation so a missing JWT is the only reason for denial.
    const csrf = extractCsrfToken(await http().get('/auth/csrf-token'));
    const headers = { Cookie: `csrf_token=${csrf}`, 'x-csrf-token': csrf };
    const createRes = await http()
      .post(`/brands/${brand.id}/invitations`)
      .set(headers)
      .send({ email: 'invitee@example.com', role: 'MEMBER' });
    expect(createRes.status).toBe(401);

    const listRes = await http().get(`/brands/${brand.id}/invitations`).set(headers);
    expect(listRes.status).toBe(401);

    const resendRes = await http()
      .post(`/brands/${brand.id}/invitations/some-id/resend`).set(headers);
    expect(resendRes.status).toBe(401);

    const revokeRes = await http()
      .delete(`/brands/${brand.id}/invitations/some-id`).set(headers);
    expect(revokeRes.status).toBe(401);
  });

  it('rejects non-owners from owner-only invitation actions', async () => {
    const { brand } = await createUserAndBrand(prisma);
    await createSubscription(prisma, brand.id, 5);

    const managerEmail = nextEmail('manager@example.com');
    const manager = await createUser(prisma, { email: managerEmail });
    await prisma.membership.create({
      data: { userId: manager.id, brandId: brand.id, role: 'MANAGER' },
    });

    const { token, csrf: csrf_token } = await loginAs(managerEmail);

    const createRes = await http()
      .post(`/brands/${brand.id}/invitations`)
      .set(auth(token, csrf_token))
      .send({ email: 'invitee@example.com', role: 'MEMBER' });
    expect(createRes.status).toBe(403);

    const resendRes = await http()
      .post(`/brands/${brand.id}/invitations/some-id/resend`)
      .set(auth(token, csrf_token));
    expect(resendRes.status).toBe(403);

    const revokeRes = await http()
      .delete(`/brands/${brand.id}/invitations/some-id`)
      .set(auth(token, csrf_token));
    expect(revokeRes.status).toBe(403);

    // Read access is allowed for members
    const listRes = await http()
      .get(`/brands/${brand.id}/invitations`)
      .set(auth(token, csrf_token));
    expect(listRes.status).toBe(200);
  });

  it('rejects owners from accessing another brand invitations', async () => {
    const { user: owner1, brand: brand1 } = await createUserAndBrand(prisma);
    const { user: owner2, brand: brand2 } = await createUserAndBrand(prisma);
    await createSubscription(prisma, brand1.id, 5);
    await createSubscription(prisma, brand2.id, 5);

    const owner1Email = owner1.email;
    const { token, csrf: csrf_token } = await loginAs(owner1Email);

    const listRes = await http()
      .get(`/brands/${brand2.id}/invitations`)
      .set(auth(token, csrf_token));
    expect(listRes.status).toBe(403);

    const createRes = await http()
      .post(`/brands/${brand2.id}/invitations`)
      .set(auth(token, csrf_token))
      .send({ email: 'invitee@example.com', role: 'MEMBER' });
    expect(createRes.status).toBe(403);

    // Owner2's invitation cannot be revoked or resent by owner1
    const invite = await mkInvite({
      email: 'someone@example.com',
      brandId: brand2.id,
      ownerId: owner2.id,
      token: 'cross-brand-token',
    });
    const revokeRes = await http()
      .delete(`/brands/${brand2.id}/invitations/${invite.id}`)
      .set(auth(token, csrf_token));
    expect(revokeRes.status).toBe(403);

    const resendRes = await http()
      .post(`/brands/${brand2.id}/invitations/${invite.id}/resend`)
      .set(auth(token, csrf_token));
    expect(resendRes.status).toBe(403);

    // A valid owner route must not authorize another brand's invitation ID.
    await http().delete(`/brands/${brand1.id}/invitations/${invite.id}`)
      .set(auth(token, csrf_token)).expect(403);
    await http().post(`/brands/${brand1.id}/invitations/${invite.id}/resend`)
      .set(auth(token, csrf_token)).expect(403);
    expect(await prisma.invite.findUniqueOrThrow({ where: { id: invite.id } }))
      .toMatchObject({ tokenHash: invite.tokenHash, revokedAt: null, acceptedAt: null });
  });

  it('assigns the invited role and rejects recipient role tampering', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { user: owner, brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });
    await createSubscription(prisma, brand.id, 5);

    const inviteeEmail = nextEmail('invitee@example.com');
    await createUser(prisma, { email: inviteeEmail });

    const rawToken = 'role-tamper-token';
    await mkInvite({
      email: inviteeEmail,
      brandId: brand.id,
      ownerId: owner.id,
      token: rawToken,
      role: 'MEMBER',
    });

    const { token, csrf: csrf_token } = await loginAs(inviteeEmail);

    await http().post('/invitations/accept').set(auth(token, csrf_token))
      .send({ token: rawToken, role: 'OWNER' }).expect(400);
    const acceptRes = await http().post('/invitations/accept').set(auth(token, csrf_token))
      .send({ token: rawToken });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.role).toBe('MEMBER');

    const invitee = await prisma.user.findUniqueOrThrow({
      where: { email: inviteeEmail },
    });
    const membership = await prisma.membership.findUniqueOrThrow({
      where: { userId_brandId: { userId: invitee.id, brandId: brand.id } },
    });
    expect(membership.role).toBe('MEMBER');
  });

  it('prevents joining a different brand with the same token', async () => {
    const { user: owner1, brand: brand1 } = await createUserAndBrand(prisma);
    const { brand: brand2 } = await createUserAndBrand(prisma);
    await createSubscription(prisma, brand1.id, 5);
    await createSubscription(prisma, brand2.id, 5);

    const inviteeEmail = nextEmail('invitee@example.com');
    await createUser(prisma, { email: inviteeEmail });

    // Invitation is for brand1 only
    const rawToken = 'brand1-only-token';
    await mkInvite({
      email: inviteeEmail,
      brandId: brand1.id,
      ownerId: owner1.id,
      token: rawToken,
    });

    const { token, csrf: csrf_token } = await loginAs(inviteeEmail);
    await http().post('/invitations/accept').set(auth(token, csrf_token))
      .send({ token: rawToken, brandId: brand2.id }).expect(400);
    const acceptRes = await http()
      .post('/invitations/accept')
      .set(auth(token, csrf_token))
      .send({ token: rawToken });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.brandId).toBe(brand1.id);

    // Membership exists only in brand1
    const invitee = await prisma.user.findUniqueOrThrow({
      where: { email: inviteeEmail },
    });
    expect(
      await prisma.membership.count({ where: { userId: invitee.id } }),
    ).toBe(1);
    expect(
      await prisma.membership.findFirst({
        where: { userId: invitee.id, brandId: brand2.id },
      }),
    ).toBeNull();
  });

  it('rejects acceptance by a user with a different email', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { user: owner, brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });
    await createSubscription(prisma, brand.id, 5);

    const invitedEmail = nextEmail('invited@example.com');
    const otherEmail = nextEmail('other@example.com');
    await createUser(prisma, { email: otherEmail });

    const rawToken = 'wrong-email-token';
    await mkInvite({
      email: invitedEmail,
      brandId: brand.id,
      ownerId: owner.id,
      token: rawToken,
    });

    const { token, csrf: csrf_token } = await loginAs(otherEmail);
    const acceptRes = await http()
      .post('/invitations/accept')
      .set(auth(token, csrf_token))
      .send({ token: rawToken });
    expect(acceptRes.status).toBe(400);
    expect(acceptRes.body.code).toBe('EMAIL_MISMATCH');

    // No membership created, invitation still pending
    const other = await prisma.user.findUniqueOrThrow({
      where: { email: otherEmail },
    });
    expect(
      await prisma.membership.findFirst({
        where: { userId: other.id, brandId: brand.id },
      }),
    ).toBeNull();
    const invite = await prisma.invite.findFirstOrThrow({
      where: { email: invitedEmail },
    });
    expect(invite.acceptedAt).toBeNull();
  });

  it('prevents removed members from restoring access with an accepted invitation', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { user: owner, brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });
    await createSubscription(prisma, brand.id, 5);

    const inviteeEmail = nextEmail('invitee@example.com');
    const invitee = await createUser(prisma, { email: inviteeEmail });

    const rawToken = 'removed-member-token';
    await mkInvite({
      email: inviteeEmail,
      brandId: brand.id,
      ownerId: owner.id,
      token: rawToken,
    });

    const { token, csrf: csrf_token } = await loginAs(inviteeEmail);
    const acceptRes = await http()
      .post('/invitations/accept')
      .set(auth(token, csrf_token))
      .send({ token: rawToken });
    expect(acceptRes.status).toBe(200);

    // Owner removes the member
    await prisma.membership.deleteMany({
      where: { userId: invitee.id, brandId: brand.id },
    });

    // Re-accepting the consumed invitation must not restore access
    const reAccept = await http()
      .post('/invitations/accept')
      .set(auth(token, csrf_token))
      .send({ token: rawToken });
    expect(reAccept.status).toBe(400);
    expect(reAccept.body.code).toBe('INVITATION_ALREADY_ACCEPTED');

    expect(
      await prisma.membership.findFirst({
        where: { userId: invitee.id, brandId: brand.id },
      }),
    ).toBeNull();
  });

  it('blocks disabled and locked accounts from accepting invitations', async () => {
    const ownerEmail = nextEmail('owner@example.com');
    const { user: owner, brand } = await createUserAndBrand(prisma, {
      email: ownerEmail,
    });
    await createSubscription(prisma, brand.id, 5);

    const disabledEmail = nextEmail('disabled@example.com');
    const disabledUser = await createUser(prisma, {
      email: disabledEmail,
    });
    await mkInvite({
      email: disabledEmail,
      brandId: brand.id,
      ownerId: owner.id,
      token: 'disabled-token',
    });

    const lockedEmail = nextEmail('locked@example.com');
    const lockedUser = await createUser(prisma, {
      email: lockedEmail,
    });
    await mkInvite({
      email: lockedEmail,
      brandId: brand.id,
      ownerId: owner.id,
      token: 'locked-token',
    });

    const tempLockEmail = nextEmail('templock@example.com');
    const tempLockedUser = await createUser(prisma, {
      email: tempLockEmail,
    });
    await mkInvite({
      email: tempLockEmail,
      brandId: brand.id,
      ownerId: owner.id,
      token: 'templock-token',
    });

    for (const [email, rawToken, userId] of [
      [disabledEmail, 'disabled-token', disabledUser.id],
      [lockedEmail, 'locked-token', lockedUser.id],
      [tempLockEmail, 'templock-token', tempLockedUser.id],
    ] as const) {
      const { token, csrf } = await loginAs(email);
      await prisma.user.update({
        where: { id: userId },
        data: email === tempLockEmail
          ? { lockedUntil: new Date(Date.now() + 3600000) }
          : { status: email === disabledEmail ? 'DISABLED' : 'LOCKED' },
      });
      const res = await http().post('/invitations/accept')
        .set(auth(token, csrf)).send({ token: rawToken });
      expect([400, 401, 403]).toContain(res.status);
      expect(await prisma.membership.count({ where: { userId, brandId: brand.id } })).toBe(0);
      expect(await prisma.invite.findUniqueOrThrow({
        where: { tokenHash: hashInviteToken(rawToken) },
      })).toMatchObject({ acceptedAt: null, acceptedById: null });
    }
  });
});
