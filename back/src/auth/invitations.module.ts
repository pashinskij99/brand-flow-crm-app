import { AppThrottlerModule } from '../common/security/throttler/throttler.module.js';
import { Module } from '@nestjs/common';
import { InvitationsController } from './invitations.controller.js';
import { InvitationsPreviewController } from './invitations-preview.controller.js';
import { InvitationsAcceptController } from './invitations-accept.controller.js';
import { InvitationsRegisterController } from './invitations-register.controller.js';
import { TeamController } from './team.controller.js';
import { TeamService } from './services/team.service.js';
import { InvitationService } from './services/invitation.service.js';
import { InvitationAcceptanceService } from './services/invitation-acceptance.service.js';
import { InvitationRegistrationService } from './services/invitation-registration.service.js';
import { SubscriptionService } from './services/subscription.service.js';
import { DatabaseModule } from '../database/database.module.js';
import { HashService } from './hash.service.js';
import { EmailService } from './email.service.js';
import { SessionService } from './session.service.js';
import { TokenService } from './token.service.js';
import { RefreshSessionService } from './refresh-session.service.js';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';

@Module({
  imports: [
    AppThrottlerModule,
    DatabaseModule,
    ConfigModule,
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
  controllers: [
    InvitationsController,
    InvitationsPreviewController,
    InvitationsAcceptController,
    InvitationsRegisterController,
    TeamController,
  ],
  providers: [
    InvitationService,
    InvitationAcceptanceService,
    InvitationRegistrationService,
    SubscriptionService,
    TeamService,
    HashService,
    EmailService,
    SessionService,
    TokenService,
    RefreshSessionService,
  ],
  exports: [InvitationService, InvitationAcceptanceService, InvitationRegistrationService],
})
export class InvitationsModule {}
