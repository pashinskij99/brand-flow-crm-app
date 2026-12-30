import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthService } from '../auth.service.js';
import { VerificationTokenPayload } from '../auth.types.js';

/**
 * Restricted email verification session strategy. Extracts the
 * verification token from its dedicated HttpOnly cookie and validates it
 * with the separate verification secret. Only users still in
 * PENDING_VERIFICATION pass; the token type check ensures verification
 * tokens can never be used as regular access tokens (and vice versa).
 */
@Injectable()
export class VerificationStrategy extends PassportStrategy(
  Strategy,
  'verification',
) {
  private readonly logger = new Logger(VerificationStrategy.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly authService: AuthService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        (req) => {
          return req?.cookies?.verification_token;
        },
      ]),
      secretOrKey: configService.getOrThrow<string>('JWT_VERIFICATION_SECRET'),
      passReqToCallback: false,
    });
  }

  async validate(payload: VerificationTokenPayload) {
    if (payload.type !== 'verification') {
      throw new UnauthorizedException();
    }

    const user = await this.authService.findUserByIdForVerification(payload.sub);
    if (!user) {
      throw new UnauthorizedException();
    }

    return user;
  }
}
