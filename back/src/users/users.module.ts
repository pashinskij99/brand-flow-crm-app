import { Module } from '@nestjs/common';
import { UsersService } from './users.service.js';

// No HTTP controller is mounted for users: profile reads go through
// /auth/me and the linking status route, both guarded by JwtAuthGuard.
// BF-001 retired the unguarded scaffold controller.
@Module({
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
