import { AuthGuard } from '@nestjs/passport';

export class GoogleAuthGuard extends AuthGuard('google') {}

export class GoogleAuthCallbackGuard extends AuthGuard('google') {
  constructor() {
    super({
      failureRedirect: `${process.env.FRONTEND_URL}/auth/login?error=google_auth_failed`,
    });
  }
}
