import { Strategy } from 'passport-google-oauth20';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleProfile } from '../interfaces/google-profile.interface.js';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  private readonly logger = new Logger(GoogleStrategy.name);

  authenticate(req: any, options: any) {
    console.log('[GoogleStrategy] authenticate called', { url: req?.url, query: req?.query });
    return super.authenticate(req, options);
  }

  constructor(private readonly configService: ConfigService) {
    super({
      clientID: configService.getOrThrow<string>('GOOGLE_CLIENT_ID'),
      clientSecret: configService.getOrThrow<string>('GOOGLE_AUTH_CLIENT_SECRET'),
      callbackURL: configService.getOrThrow<string>('GOOGLE_CALLBACK_URL'),
      scope: ['email', 'profile'],
      state: true,
    });
  }

  async validate(
    accessToken: string,
    refreshToken: string,
    profile: any,
    done: (err: Error | null, user?: GoogleProfile | null) => void,
  ): Promise<void> {
    console.log('[GoogleStrategy] validate called', { accessToken, refreshToken, profile });
    try {
      const googleId = profile.id;
      const email = profile.emails?.[0]?.value;
      const verifiedEmail = profile.emails?.[0]?.verified ?? false;
      const firstName = profile.name?.givenName ?? '';
      const lastName = profile.name?.familyName ?? '';
      const picture = profile.photos?.[0]?.value;

      if (!googleId) {
        return done(new UnauthorizedException('Missing Google account ID'));
      }

      if (!email) {
        return done(new UnauthorizedException('Missing email from Google profile'));
      }

      if (!verifiedEmail) {
        return done(new UnauthorizedException('Google email is not verified'));
      }

      const googleProfile: GoogleProfile = {
        id: googleId,
        email: email.toLowerCase().trim(),
        verifiedEmail,
        firstName,
        lastName,
        picture,
      };

      console.log('[GoogleStrategy] validate success', googleProfile);
      done(null, googleProfile);
    } catch (error) {
      console.log('[GoogleStrategy] validate failed', error);
      this.logger.error('Google strategy validation failed', error);
      done(error as Error);
    }
  }
}
