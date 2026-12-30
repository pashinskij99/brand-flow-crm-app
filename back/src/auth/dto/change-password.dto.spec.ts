import { describe, expect, it } from 'vitest';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { ChangePasswordDto } from './change-password.dto.js';

const valid = (overrides: Record<string, string> = {}) => ({
  currentPassword: 'OldPassword123!',
  newPassword: 'NewPassword123!',
  ...overrides,
});

describe('ChangePasswordDto', () => {
  it('accepts a valid payload', async () => {
    const errors = await validate(plainToInstance(ChangePasswordDto, valid()));
    expect(errors).toHaveLength(0);
  });

  it('does not enforce the new-password policy on the current password', async () => {
    const errors = await validate(
      plainToInstance(ChangePasswordDto, valid({ currentPassword: 'weak' })),
    );
    expect(errors).toHaveLength(0);
  });

  it('rejects a weak new password', async () => {
    const errors = await validate(
      plainToInstance(ChangePasswordDto, valid({ newPassword: 'weak' })),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe('newPassword');
  });

  it('rejects a missing current password', async () => {
    const errors = await validate(
      plainToInstance(ChangePasswordDto, {
        newPassword: 'NewPassword123!',
      }),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe('currentPassword');
  });

  it('rejects a new password equal to the email', async () => {
    const errors = await validate(
      plainToInstance(ChangePasswordDto, valid({ newPassword: 'user@example.com' })),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe('newPassword');
  });
});
