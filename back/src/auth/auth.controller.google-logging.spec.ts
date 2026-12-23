import { Test } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { UsersService } from '../users/users.service.js';
import { GoogleProfile } from './interfaces/google-profile.interface.js';

describe('AuthController — no sensitive Google logging', () => {
  let controller: AuthController;
  let authService: { googleLogin: ReturnType<typeof vi.fn> };
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  const profile: GoogleProfile = {
    id: 'google-123',
    email: 'user@example.com',
    verifiedEmail: true,
    firstName: 'Test',
    lastName: 'User',
  };

  const mockRes = () => {
    const res: any = {};
    res.cookie = vi.fn().mockReturnValue(res);
    res.redirect = vi.fn().mockReturnValue(res);
    res.clearCookie = vi.fn().mockReturnValue(res);
    return res;
  };

  beforeEach(async () => {
    authService = { googleLogin: vi.fn() };

    const module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: UsersService, useValue: {} },
      ],
    }).compile();

    controller = module.get(AuthController);
    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function assertNoConsoleLogging() {
    expect(consoleLogSpy).not.toHaveBeenCalled();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  }

  it('googleAuth does not log request data', async () => {
    const req = {
      query: { code: 'secret-code', state: 'secret-state' },
      user: { id: 'user-1', email: 'user@example.com' },
    } as any;

    await controller.googleAuth(req);

    assertNoConsoleLogging();
  });

  it('googleAuthCallback success does not log query, user or profile', async () => {
    authService.googleLogin.mockResolvedValue({
      user: { id: 'user-1', email: 'user@example.com' },
      tokens: { accessToken: 'access', refreshToken: 'refresh' },
    });
    const req = {
      query: { code: 'secret-code', state: 'secret-state' },
      user: profile,
    } as any;
    const res = mockRes();

    await controller.googleAuthCallback(req, res);

    expect(authService.googleLogin).toHaveBeenCalledWith(profile);
    expect(res.redirect).toHaveBeenCalledWith(
      expect.stringContaining('/auth/callback'),
    );
    assertNoConsoleLogging();
  });

  it('googleAuthCallback rejection does not log raw error', async () => {
    const nestedError = new Error('nested failure');
    nestedError.stack = 'Error: nested failure\n    at Object.<anonymous> (...)';
    authService.googleLogin.mockRejectedValue(nestedError);
    const req = {
      query: { code: 'secret-code' },
      user: profile,
    } as any;
    const res = mockRes();

    await controller.googleAuthCallback(req, res);

    expect(res.redirect).toHaveBeenCalledWith(
      expect.stringContaining('/login?error=google_auth_failed'),
    );
    assertNoConsoleLogging();
  });

  it('googleAuthCallback UnauthorizedException does not log error details', async () => {
    authService.googleLogin.mockRejectedValue(
      new UnauthorizedException('Google email is not verified'),
    );
    const req = {
      query: { code: 'secret-code' },
      user: profile,
    } as any;
    const res = mockRes();

    await controller.googleAuthCallback(req, res);

    expect(res.redirect).toHaveBeenCalledWith(
      expect.stringContaining('/login?error=google_auth_failed'),
    );
    assertNoConsoleLogging();
  });
});
