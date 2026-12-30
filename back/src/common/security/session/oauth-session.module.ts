import { Module, Global } from '@nestjs/common';
import { OauthSessionStore } from './oauth-session-store.js';

/**
 * BF-058: provides the shared PostgreSQL OAuth session store. Global so
 * main.ts can resolve it during bootstrap and AuthController can inject
 * it for the overlap guard.
 */
@Global()
@Module({
  providers: [OauthSessionStore],
  exports: [OauthSessionStore],
})
export class OauthSessionModule {}
