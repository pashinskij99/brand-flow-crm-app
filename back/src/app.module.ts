import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { DatabaseModule } from './database/database.module.js';
import { UsersModule } from './users/users.module.js';
import { BrandsModule } from './brands/brands.module.js';
import { OnboardingModule } from './onboarding/onboarding.module.js';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module.js';
import { AppThrottlerModule } from './common/security/throttler/throttler.module.js';
import { OauthSessionModule } from './common/security/session/oauth-session.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    UsersModule,
    BrandsModule,
    OnboardingModule,
    AuthModule,
    AppThrottlerModule,
    OauthSessionModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
