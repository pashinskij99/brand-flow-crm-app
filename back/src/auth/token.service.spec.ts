import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { TokenService } from './token.service.js';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';

describe('TokenService verification tokens', () => {
  let service: TokenService;
  let jwtService: any;
  let configService: any;

  beforeEach(async () => {
    jwtService = {
      sign: vi.fn().mockReturnValue('signed-token'),
      verify: vi.fn(),
    };
    configService = {
      getOrThrow: vi.fn().mockImplementation((key: string) => {
        const values: Record<string, string> = {
          JWT_ACCESS_SECRET: 'access-secret',
          JWT_REFRESH_SECRET: 'refresh-secret',
          JWT_VERIFICATION_SECRET: 'verification-secret',
          JWT_ACCESS_EXPIRES_IN: '15m',
          JWT_REFRESH_EXPIRES_IN: '7d',
          JWT_VERIFICATION_EXPIRES_IN: '30m',
        };
        return values[key];
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TokenService,
        { provide: JwtService, useValue: jwtService },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    service = module.get<TokenService>(TokenService);
  });

  it('signs the verification token with the dedicated secret', () => {
    service.generateVerificationToken('user-1');

    expect(jwtService.sign).toHaveBeenCalledWith(
      expect.objectContaining({
        sub: 'user-1',
        type: 'verification',
      }),
      {
        secret: 'verification-secret',
        expiresIn: '30m',
      },
    );
  });

  it('verifies the verification token with the dedicated secret', () => {
    jwtService.verify.mockReturnValue({ sub: 'user-1', type: 'verification' });

    const payload = service.verifyVerificationToken('token');

    expect(jwtService.verify).toHaveBeenCalledWith('token', {
      secret: 'verification-secret',
    });
    expect(payload.type).toBe('verification');
  });

  it('signs access tokens with the access secret, not the verification secret', () => {
    service.generateTokens('user-1');

    const accessCall = jwtService.sign.mock.calls.find(
      (call: any[]) => call[0]?.type === 'access',
    );
    expect(accessCall).toBeDefined();
    expect(accessCall[1]).toEqual(
      expect.objectContaining({ secret: 'access-secret' }),
    );
  });
});
