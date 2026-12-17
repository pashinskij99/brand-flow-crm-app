import { IsEmail, IsNotEmpty, IsString, MinLength, Matches } from 'class-validator';
import { PasswordNotEqualEmail } from '../../common/decorators/password-not-equal-email.decorator.js';

export class RegisterDto {
  @IsString()
  @IsNotEmpty()
  firstName: string;

  @IsString()
  @IsNotEmpty()
  lastName: string;

  @IsString()
  @IsEmail()
  @IsNotEmpty()
  email: string;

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
  password: string;

  @IsString()
  @IsNotEmpty()
  brandName: string;
}
