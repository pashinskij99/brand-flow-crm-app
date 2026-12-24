import { Module } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';
import { EmailService } from './email.service.js';
import { HashService } from './hash.service.js';
import { TokenService } from './token.service.js';
import { RefreshSessionService } from './refresh-session.service.js';
import { SessionService } from './session.service.js';
import { CredentialsService } from './services/credentials.service.js';
import { EmailVerificationService } from './services/email-verification.service.js';
import { RegistrationService } from './services/registration.service.js';
import { PasswordService } from './services/password.service.js';
import { OAuthService } from './services/oauth.service.js';
import { AccountLinkingService } from './services/account-linking.service.js';
import { DatabaseModule } from '../database/database.module.js';
import { UsersModule } from '../users/users.module.js';
import { InvitationsModule } from './invitations.module.js';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LocalStrategy } from './strategies/local.strategy.js';
import { JwtStrategy } from './strategies/jwt.strategy.js';
import { GoogleStrategy } from './strategies/google.strategy.js';
import { LocalAuthGuard } from './guards/local-auth.guard.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { GoogleAuthGuard } from './guards/google-auth.guard.js';
import { GoogleAuthCallbackGuard } from './guards/google-auth.guard.js';
import { BrandAuthGuard } from './guards/brand-auth.guard.js';

@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    UsersModule,
    InvitationsModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
        signOptions: {
          expiresIn: configService.getOrThrow<string>('JWT_ACCESS_EXPIRES_IN') as any,
        },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    EmailService,
    HashService,
    TokenService,
    RefreshSessionService,
    SessionService,
    CredentialsService,
    EmailVerificationService,
    RegistrationService,
    PasswordService,
    OAuthService,
    AccountLinkingService,
    LocalStrategy,
    JwtStrategy,
    GoogleStrategy,
    LocalAuthGuard,
    JwtAuthGuard,
    GoogleAuthGuard,
    GoogleAuthCallbackGuard,
    BrandAuthGuard,
  ],
})
export class AuthModule {}
