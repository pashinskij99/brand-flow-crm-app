import { Strategy } from 'passport-google-oauth20';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleProfile } from '../interfaces/google-profile.interface.js';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(private readonly configService: ConfigService) {
    super({
      clientID: configService.getOrThrow<string>('GOOGLE_CLIENT_ID'),
      clientSecret: configService.getOrThrow<string>('GOOGLE_AUTH_CLIENT_SECRET'),
      callbackURL: configService.getOrThrow<string>('GOOGLE_CALLBACK_URL'),
      scope: ['email', 'profile'],
      state: true,
    });
  }

  // The @nestjs/passport wrapper completes the strategy with the value
  // returned here (done(null, result)) or with a thrown error
  // (done(err, null)). Never call done manually to avoid double completion.
  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: any,
  ): Promise<GoogleProfile> {
    const googleId = profile.id;
    const email = profile.emails?.[0]?.value;
    const verifiedEmail = profile.emails?.[0]?.verified ?? false;
    const firstName = profile.name?.givenName ?? '';
    const lastName = profile.name?.familyName ?? '';
    const picture = profile.photos?.[0]?.value;

    if (!googleId) {
      throw new UnauthorizedException('Missing Google account ID');
    }

    if (!email) {
      throw new UnauthorizedException('Missing email from Google profile');
    }

    if (!verifiedEmail) {
      throw new UnauthorizedException('Google email is not verified');
    }

    return {
      id: googleId,
      email: email.toLowerCase().trim(),
      verifiedEmail,
      firstName,
      lastName,
      picture,
    };
  }
}
