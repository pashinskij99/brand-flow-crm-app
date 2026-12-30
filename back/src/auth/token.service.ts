import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomBytes, createHash } from 'node:crypto';
import { TokenPayload, Tokens, VerificationTokenPayload } from './auth.types.js';

@Injectable()
export class TokenService {
  private readonly logger = new Logger(TokenService.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  generateTokens(userId: string): Tokens {
    const accessPayload: TokenPayload = {
      sub: userId,
      type: 'access',
    };

    const refreshPayload: TokenPayload = {
      sub: userId,
      type: 'refresh',
      jti: randomBytes(16).toString('hex'),
    };

    const accessToken = this.jwtService.sign(accessPayload, {
      secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: this.configService.getOrThrow<string>('JWT_ACCESS_EXPIRES_IN') as any,
    });

    const refreshToken = this.jwtService.sign(refreshPayload, {
      secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      expiresIn: this.configService.getOrThrow<string>('JWT_REFRESH_EXPIRES_IN') as any,
    });

    return { accessToken, refreshToken };
  }

  verifyAccessToken(token: string): TokenPayload {
    return this.jwtService.verify<TokenPayload>(token, {
      secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  verifyRefreshToken(token: string): TokenPayload {
    return this.jwtService.verify<TokenPayload>(token, {
      secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
    });
  }

  /**
   * Generates a restricted email verification session token. Uses a
   * dedicated secret and the `verification` type so it can never be
   * accepted as an access or refresh token.
   */
  generateVerificationToken(userId: string): string {
    const payload: VerificationTokenPayload = {
      sub: userId,
      type: 'verification',
      jti: randomBytes(16).toString('hex'),
    };

    return this.jwtService.sign(payload, {
      secret: this.configService.getOrThrow<string>('JWT_VERIFICATION_SECRET'),
      expiresIn: this.configService.getOrThrow<string>(
        'JWT_VERIFICATION_EXPIRES_IN',
      ) as any,
    });
  }

  /**
   * Verifies a restricted email verification session token. Rejects any
   * token that is not of type `verification`.
   */
  verifyVerificationToken(token: string): VerificationTokenPayload {
    return this.jwtService.verify<VerificationTokenPayload>(token, {
      secret: this.configService.getOrThrow<string>('JWT_VERIFICATION_SECRET'),
    });
  }

  hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
