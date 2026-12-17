import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';

@Module({
  imports: [
    ThrottlerModule.forRoot({
      throttlers: [
        {
          name: 'default',
          ttl: 60_000, // 1 minute
          limit: 300, // 300 requests per minute
          blockDuration: 60_000,
        },
      ],
      errorMessage: 'Too many requests. Please try again later.',
    }),
  ],
  exports: [ThrottlerModule],
})
export class AppThrottlerModule {}
