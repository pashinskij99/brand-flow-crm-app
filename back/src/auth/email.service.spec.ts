import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { EmailService } from './email.service.js';
import { ConfigService } from '@nestjs/config';

describe('EmailService', () => {
  let service: EmailService;
  let configService: any;

  beforeEach(async () => {
    configService = {
      get: vi.fn().mockImplementation((key: string) => {
        if (key === 'RESEND_API_KEY') return 're_test_key';
        return undefined;
      }),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmailService,
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();
    service = module.get<EmailService>(EmailService);
  });

  it('builds the reset URL from the trusted frontend origin with an encoded token', async () => {
    configService.get.mockImplementation((key: string) => {
      if (key === 'RESEND_API_KEY') return 're_test_key';
      if (key === 'FRONTEND_URL') return 'https://app.example.com';
      return undefined;
    });
    const sendSpy = vi.fn().mockResolvedValue({});
    const originalResend = (service as any).resend;
    (service as any).resend = { emails: { send: sendSpy } };

    await service.sendPasswordResetEmail(
      'user@example.test',
      'Test',
      'tok-with/special%chars',
    );

    const call = sendSpy.mock.calls[0][0];
    expect(call.html).toContain(
      'https://app.example.com/auth/reset-password?token=tok-with%2Fspecial%25chars',
    );
  });

  it('strips trailing slashes from the frontend origin', async () => {
    configService.get.mockImplementation((key: string) => {
      if (key === 'RESEND_API_KEY') return 're_test_key';
      if (key === 'FRONTEND_URL') return 'https://app.example.com///';
      return undefined;
    });
    const sendSpy = vi.fn().mockResolvedValue({});
    (service as any).resend = { emails: { send: sendSpy } };

    await service.sendPasswordResetEmail('u@t.test', 'T', 'tok');

    const call = sendSpy.mock.calls[0][0];
    expect(call.html).toContain(
      'https://app.example.com/auth/reset-password?token=tok',
    );
    expect(call.html).not.toContain('///');
  });

  it('falls back to localhost when FRONTEND_URL is unset', async () => {
    configService.get.mockImplementation((key: string) => {
      if (key === 'RESEND_API_KEY') return 're_test_key';
      return undefined;
    });
    const sendSpy = vi.fn().mockResolvedValue({});
    (service as any).resend = { emails: { send: sendSpy } };

    await service.sendPasswordResetEmail('u@t.test', 'T', 'tok');

    const call = sendSpy.mock.calls[0][0];
    expect(call.html).toContain(
      'http://localhost:3001/auth/reset-password?token=tok',
    );
  });

  it('throws in production when FRONTEND_URL is missing', async () => {
    const previousEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      configService.get.mockImplementation((key: string) => {
        if (key === 'RESEND_API_KEY') return 're_test_key';
        return undefined;
      });
      const sendSpy = vi.fn().mockResolvedValue({});
      (service as any).resend = { emails: { send: sendSpy } };

      await expect(
        service.sendPasswordResetEmail('u@t.test', 'T', 'tok'),
      ).rejects.toThrow('FRONTEND_URL is not configured');
      expect(sendSpy).not.toHaveBeenCalled();
    } finally {
      process.env.NODE_ENV = previousEnv;
    }
  });

  it('builds the verification link from the trusted frontend origin', async () => {
    configService.get.mockImplementation((key: string) => {
      if (key === 'RESEND_API_KEY') return 're_test_key';
      if (key === 'FRONTEND_URL') return 'https://app.example.com';
      return undefined;
    });
    const sendSpy = vi.fn().mockResolvedValue({});
    (service as any).resend = { emails: { send: sendSpy } };

    await service.sendVerificationEmail(
      'user@example.test',
      'Test',
      'tok-with/special%chars',
    );

    const call = sendSpy.mock.calls[0][0];
    expect(call.html).toContain(
      'https://app.example.com/auth/verify-email?token=tok-with%2Fspecial%25chars',
    );
  });

  it('uses the local development port when FRONTEND_URL is unset', async () => {
    configService.get.mockImplementation((key: string) => {
      if (key === 'RESEND_API_KEY') return 're_test_key';
      return undefined;
    });
    const sendSpy = vi.fn().mockResolvedValue({});
    (service as any).resend = { emails: { send: sendSpy } };

    await service.sendVerificationEmail('u@t.test', 'T', 'tok');

    const call = sendSpy.mock.calls[0][0];
    expect(call.html).toContain(
      'http://localhost:3001/auth/verify-email?token=tok',
    );
  });
});
