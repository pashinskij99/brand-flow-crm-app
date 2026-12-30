import { describe, expect, it, vi } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import type { Response } from 'express';
import { InvitationsContinuationController } from './invitations-continuation.controller.js';
import { OauthContinuationService } from './services/oauth-continuation.service.js';
import { InvitationService } from './services/invitation.service.js';
import { InvitationAcceptanceService } from './services/invitation-acceptance.service.js';
import { hashInviteToken } from './services/invite-token.util.js';

/**
 * BF-061 regression tests for the continuation controller endpoints.
 * Services are mocked; the controller's eligibility checks, cookie
 * handling and acceptance wiring are asserted.
 */

const FP = 'f'.repeat(64);

const makeController = (overrides: {
  preview?: unknown;
  peek?: unknown;
  consume?: unknown;
  accept?: unknown;
} = {}) => {
  const oauthContinuationService = {
    createContinuation: vi.fn().mockResolvedValue({
      secret: 'fixture-secret',
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    }),
    peekContinuation: vi.fn().mockResolvedValue(
      overrides.peek ?? {
        invitationTokenHash: 'inv-hash',
        sessionFingerprint: FP,
      },
    ),
    consumeContinuation: vi.fn().mockResolvedValue(
      overrides.consume ?? { invitationTokenHash: 'inv-hash' },
    ),
    cancelContinuation: vi.fn(),
    cleanupExpiredContinuations: vi.fn(),
  } as unknown as OauthContinuationService;

  const invitationService = {
    previewInvitation: vi.fn().mockResolvedValue(
      overrides.preview ?? {
        state: 'LOGIN_REQUIRED',
        brandId: 'b1',
        brandName: 'Fixture',
        role: 'MEMBER',
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        email: 'invitee@example.test',
      },
    ),
    previewInvitationByTokenHash: vi.fn().mockResolvedValue({
      state: 'READY_TO_ACCEPT',
      brandId: 'b1',
      brandName: 'Fixture',
      role: 'MEMBER',
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      email: 'invitee@example.test',
    }),
  } as unknown as InvitationService;

  const invitationAcceptanceService = {
    acceptInvitationByTokenHash: vi.fn().mockResolvedValue(
      overrides.accept ?? {
        brandId: 'b1',
        membershipId: 'm-1',
        role: 'MEMBER',
      },
    ),
  } as unknown as InvitationAcceptanceService;

  const controller = new InvitationsContinuationController(
    oauthContinuationService,
    invitationService,
    invitationAcceptanceService,
  );

  return {
    controller,
    oauthContinuationService,
    invitationService,
    invitationAcceptanceService,
  };
};

const makeReq = (cookies: Record<string, string> = {}, user: any = { id: 'u1', email: 'e@example.test' }) =>
  ({ cookies, user }) as never;

const makeRes = () =>
  ({
    cookie: vi.fn(),
    clearCookie: vi.fn(),
    redirect: vi.fn(),
  }) as unknown as Response;

describe('InvitationsContinuationController.prepareGoogle', () => {
  it('prepares a continuation for an eligible LOGIN_REQUIRED invitation', async () => {
    const { controller, oauthContinuationService } = makeController();
    const res = makeRes();

    const result = await controller.prepareGoogle(
      { token: 'fixture-invite-token' },
      makeReq(),
      res,
    );

    expect(result.secret).toBe('fixture-secret');
    const create = (oauthContinuationService as unknown as {
      createContinuation: ReturnType<typeof vi.fn>;
    }).createContinuation;
    expect(create).toHaveBeenCalledWith(
      {
        invitationTokenHash: hashInviteToken('fixture-invite-token'),
        sessionFingerprint: expect.any(String),
      },
      expect.any(Date),
    );
    // Browser-bound HttpOnly cookies are set.
    const cookie = (res as unknown as { cookie: ReturnType<typeof vi.fn> }).cookie;
    expect(cookie).toHaveBeenCalledTimes(2);
  });

  it('rejects an ineligible invitation state', async () => {
    const { controller } = makeController({
      preview: {
        state: 'EXPIRED',
        brandId: 'b1',
        brandName: 'Fixture',
        role: 'MEMBER',
        expiresAt: null,
        email: 'invitee@example.test',
      },
    });

    await expect(
      controller.prepareGoogle(
        { token: 'fixture-invite-token' },
        makeReq(),
        makeRes(),
      ),
    ).rejects.toThrow(UnauthorizedException);
  });
});

describe('InvitationsContinuationController.review', () => {
  it('returns the revalidated preview for a valid continuation', async () => {
    const { controller, invitationService } = makeController();

    const preview = await controller.review(
      makeReq({ invite_continuation_secret: 'fixture-secret' }),
    );

    expect(preview.state).toBe('READY_TO_ACCEPT');
    const previewByHash = (invitationService as unknown as {
      previewInvitationByTokenHash: ReturnType<typeof vi.fn>;
    }).previewInvitationByTokenHash;
    expect(previewByHash).toHaveBeenCalledWith('inv-hash', {
      id: 'u1',
      email: 'e@example.test',
    });
  });

  it('rejects review without a continuation cookie', async () => {
    const { controller } = makeController();

    await expect(controller.review(makeReq({}))).rejects.toThrow(
      UnauthorizedException,
    );
  });
});

describe('InvitationsContinuationController.acceptReview', () => {
  it('consumes the continuation and accepts via the existing transaction', async () => {
    const { controller, oauthContinuationService, invitationAcceptanceService } =
      makeController();

    const result = await controller.acceptReview(
      { invitationTokenHash: 'inv-hash' },
      makeReq({ invite_continuation_secret: 'fixture-secret' }),
    );

    expect(result).toEqual({ brandId: 'b1', membershipId: 'm-1', role: 'MEMBER' });
    const consume = (oauthContinuationService as unknown as {
      consumeContinuation: ReturnType<typeof vi.fn>;
    }).consumeContinuation;
    expect(consume).toHaveBeenCalled();
    const accept = (invitationAcceptanceService as unknown as {
      acceptInvitationByTokenHash: ReturnType<typeof vi.fn>;
    }).acceptInvitationByTokenHash;
    expect(accept).toHaveBeenCalledWith('inv-hash', 'u1');
  });

  it('rejects acceptance without a continuation cookie', async () => {
    const { controller } = makeController();

    await expect(
      controller.acceptReview(
        { invitationTokenHash: 'inv-hash' },
        makeReq({}),
      ),
    ).rejects.toThrow(UnauthorizedException);
  });
});
