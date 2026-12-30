import { NextResponse, type NextRequest } from 'next/server';

/**
 * Session cookies are scoped to /api (access) and /api/auth (refresh,
 * verification), so they are never sent on page navigations and cannot
 * be inspected here. Page-level session state is resolved in the
 * browser via /api/auth/me; Nest guards remain the access boundary.
 *
 * This middleware only handles concerns that do not depend on session
 * cookies: rejecting external callback URLs on auth routes.
 */

function isExternalCallbackUrl(url: URL): boolean {
  const target = url.searchParams.get('callbackUrl');
  if (!target) return false;
  try {
    const resolved = new URL(target, url.origin);
    return resolved.origin !== url.origin;
  } catch {
    return true;
  }
}

export async function middleware(request: NextRequest) {
  const url = request.nextUrl;

  if (isExternalCallbackUrl(url)) {
    // Drop the unsafe target and land on the login page.
    const safe = new URL('/auth/login', request.url);
    return NextResponse.redirect(safe);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/auth/:path*'],
};
