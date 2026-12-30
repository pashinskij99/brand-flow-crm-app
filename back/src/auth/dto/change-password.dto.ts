import { IsString, IsNotEmpty, MinLength, Matches } from 'class-validator';
import { PasswordNotEqualEmail } from '../../common/decorators/password-not-equal-email.decorator.js';

export class ChangePasswordDto {
  /** The current password is only checked for presence and correctness
   *  against the stored hash; the new-password policy is not applied to
   *  old credentials. */
  @IsString()
  @IsNotEmpty()
  currentPassword: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*(),.?":{}|<>]).{10,}$/, {
    message:
      'Password must be at least 10 characters and include uppercase, lowercase, digit, and special character',
  })
  @PasswordNotEqualEmail({
    message: 'Password cannot be the same as email',
  })
  newPassword: string;
}
