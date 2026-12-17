import { Injectable, NestMiddleware, UnauthorizedException } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { randomBytes } from 'node:crypto';

const CSRF_TOKEN_COOKIE = 'csrf_token';
const CSRF_TOKEN_HEADER = 'x-csrf-token';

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
      throw new UnauthorizedException('CSRF token validation failed');
    }

    next();
  }

  generateCsrfToken(): string {
    return randomBytes(32).toString('hex');
  }
}
