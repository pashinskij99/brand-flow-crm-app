import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  const response = NextResponse.next();

  const accessToken = request.cookies.get('access_token')?.value;
  const refreshToken = request.cookies.get('refresh_token')?.value;

  const isAuthRoute =
    request.nextUrl.pathname.startsWith('/auth/login') ||
    request.nextUrl.pathname.startsWith('/auth/register') ||
    request.nextUrl.pathname.startsWith('/auth/verify-email');

  const isDashboardRoute = request.nextUrl.pathname.startsWith('/dashboard');

  // Redirect authenticated users away from auth pages
  if (accessToken && isAuthRoute) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  // Protect dashboard routes - require access token
  if (isDashboardRoute && !accessToken) {
    const loginUrl = new URL('/auth/login', request.url);
    loginUrl.searchParams.set('callbackUrl', request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  // If we have a refresh token but no access token, try to refresh
  if (isDashboardRoute && !accessToken && refreshToken) {
    try {
      const apiUrl = process.env.API_URL;
      if (apiUrl) {
        const refreshResponse = await fetch(`${apiUrl}/auth/refresh`, {
          method: 'POST',
          headers: {
            Cookie: `refresh_token=${refreshToken}`,
          },
        });

        if (refreshResponse.ok) {
          const setCookieHeaders = refreshResponse.headers.getSetCookie?.();
          if (setCookieHeaders) {
            for (const cookie of setCookieHeaders) {
              response.headers.append('Set-Cookie', cookie);
            }
          }
        } else {
          // Refresh failed, clear cookies and redirect to login
          response.headers.append(
            'Set-Cookie',
            'access_token=; Path=/api/; Max-Age=0',
          );
          response.headers.append(
            'Set-Cookie',
            'refresh_token=; Path=/api/auth/refresh; Max-Age=0',
          );
          const loginUrl = new URL('/auth/login', request.url);
          return NextResponse.redirect(loginUrl);
        }
      }
    } catch {
      // Refresh failed, redirect to login
      const loginUrl = new URL('/auth/login', request.url);
      return NextResponse.redirect(loginUrl);
    }
  }

  return response;
}

export const config = {
  matcher: ['/dashboard/:path*', '/auth/login', '/auth/register', '/auth/verify-email'],
};
