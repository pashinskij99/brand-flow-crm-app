import {
  CanActivate,
  ExecutionContext,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { OauthSessionStore } from '../../common/security/session/oauth-session-store.js';

/**
 * BF-058 approved overlap policy: reject an overlapping OAuth start in
 * the same browser session with HTTP 409, without overwriting the
 * existing valid attempt. The installed Passport state store has one
 * outstanding state slot per provider per browser session; a second
 * start would silently replace the first. This guard runs BEFORE the
 * Passport guard, so a rejected start never touches Passport state.
 *
 * The check is advisory against the shared store: an outstanding,
 * unexpired session row for this browser's session id means an OAuth
 * attempt is already in flight. Store outages fail closed (no valid
 * state visible → the start proceeds and Passport's own state
 * verification remains the authority).
 */
@Injectable()
export class GoogleOverlapGuard implements CanActivate {
  constructor(private readonly oauthSessionStore: OauthSessionStore) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const sid = req.cookies?.['oauth_session'] as string | undefined;

    if (!sid) {
      // No session cookie yet: nothing to overlap.
      return true;
    }

    const existing = await this.oauthSessionStore.peekSession(sid);
    if (existing && 'oauth:google' in existing) {
      throw new ConflictException(
        'A Google sign-in attempt is already in progress in this browser session',
      );
    }

    return true;
  }
}
