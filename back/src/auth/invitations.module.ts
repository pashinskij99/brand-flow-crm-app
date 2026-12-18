import { Module } from '@nestjs/common';
import { InvitationsController } from './invitations.controller.js';
import { InvitationService } from './services/invitation.service.js';
import { DatabaseModule } from '../database/database.module.js';
import { HashService } from './hash.service.js';
import { EmailService } from './email.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [InvitationsController],
  providers: [InvitationService, HashService, EmailService],
  exports: [InvitationService],
})
export class InvitationsModule {}
