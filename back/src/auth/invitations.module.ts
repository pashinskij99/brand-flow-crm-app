import { Module } from '@nestjs/common';
import { InvitationsController } from './invitations.controller.js';
import { InvitationsPreviewController } from './invitations-preview.controller.js';
import { InvitationsAcceptController } from './invitations-accept.controller.js';
import { InvitationsRegisterController } from './invitations-register.controller.js';
import { InvitationService } from './services/invitation.service.js';
import { InvitationAcceptanceService } from './services/invitation-acceptance.service.js';
import { InvitationRegistrationService } from './services/invitation-registration.service.js';
import { SubscriptionService } from './services/subscription.service.js';
import { DatabaseModule } from '../database/database.module.js';
import { HashService } from './hash.service.js';
import { EmailService } from './email.service.js';
import { SessionService } from './session.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [
    InvitationsController,
    InvitationsPreviewController,
    InvitationsAcceptController,
    InvitationsRegisterController,
  ],
  providers: [
    InvitationService,
    InvitationAcceptanceService,
    InvitationRegistrationService,
    SubscriptionService,
    HashService,
    EmailService,
    SessionService,
  ],
  exports: [InvitationService, InvitationAcceptanceService, InvitationRegistrationService],
})
export class InvitationsModule {}
