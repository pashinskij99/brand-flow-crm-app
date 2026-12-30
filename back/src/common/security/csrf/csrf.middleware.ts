import {
  Injectable,
  NestMiddleware,
  ForbiddenException,
} from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { randomBytes } from 'node:crypto';

const CSRF_TOKEN_COOKIE = 'csrf_token';
const CSRF_TOKEN_HEADER = 'x-csrf-token';

/** Stable machine-readable code for CSRF failures, serialized by the
 *  global HttpExceptionFilter as body.code. Distinct from ordinary
 *  permission (403) errors, which carry no code. */
export const CSRF_ERROR_CODE = 'CSRF_TOKEN_INVALID';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const PUBLIC_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/resend-verification',
  '/auth/verify-email',
  '/auth/google',
  '/auth/google/callback',
]);

@Injectable()
export class CsrfMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const path = req.path;

    // Skip CSRF for GET/HEAD/OPTIONS and public paths
    if (!STATE_CHANGING_METHODS.has(req.method)) {
      next();
      return;
    }

    if (PUBLIC_PATHS.has(path)) {
      next();
      return;
    }

    const cookieToken = req.cookies?.[CSRF_TOKEN_COOKIE];
    const headerToken = req.headers[CSRF_TOKEN_HEADER.toLowerCase()] as string;

    if (!cookieToken || !headerToken || cookieToken !== headerToken) {
      const error = new ForbiddenException('CSRF token validation failed');
      (error as ForbiddenException & { code: string }).code = CSRF_ERROR_CODE;
      throw error;
    }

    next();
  }

  generateCsrfToken(): string {
    return randomBytes(32).toString('hex');
  }
}
