import { Module } from '@nestjs/common';
import { InvitationsController } from './invitations.controller.js';
import { InvitationsPreviewController } from './invitations-preview.controller.js';
import { InvitationService } from './services/invitation.service.js';
import { SubscriptionService } from './services/subscription.service.js';
import { DatabaseModule } from '../database/database.module.js';
import { HashService } from './hash.service.js';
import { EmailService } from './email.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [InvitationsController, InvitationsPreviewController],
  providers: [InvitationService, SubscriptionService, HashService, EmailService],
  exports: [InvitationService],
})
export class InvitationsModule {}
