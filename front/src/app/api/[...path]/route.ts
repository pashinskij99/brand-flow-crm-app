import { NextRequest, NextResponse } from "next/server";

const API_URL = process.env.API_URL;

if (!API_URL) {
  throw new Error("API_URL environment variable is not defined");
}

const ALLOWED_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);

const FORWARD_HEADERS = new Set(["content-type", "accept", "authorization", "x-csrf-token"]);

// Browser paths previously used for these cookies before the /api/auth
// scope was introduced. They are expired on every response that sets or
// clears the corresponding cookie so stale legacy copies cannot linger.
const LEGACY_COOKIE_PATHS: Record<string, string[]> = {
  refresh_token: ["/api/auth/refresh"],
  verification_token: ["/api/auth/verify-email"],
};

/**
 * Prefixes a backend cookie path with /api exactly once. The negative
 * lookahead skips paths that are already /api-scoped, so an already
 * prefixed path is never rewritten twice.
 */
function rewriteCookiePath(cookie: string): string {
  return cookie.replace(/Path=(\/(?!api\/))/i, "Path=/api$1");
}

function expireLegacyCookie(name: string, path: string): string {
  return `${name}=; Path=${path}; Max-Age=0; HttpOnly`;
}

async function forwardRequest(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
): Promise<NextResponse> {
  const method = request.method;

  if (!ALLOWED_METHODS.has(method)) {
    return NextResponse.json(
      { message: "Method not allowed" },
      { status: 405 },
    );
  }

  const pathSegments = (await params).path;
  const path = pathSegments.join("/");
  const backendUrl = `${API_URL}/${path}${request.nextUrl.search}`;

  const headers: Record<string, string> = {};

  for (const [key, value] of request.headers.entries()) {
    const lowerKey = key.toLowerCase();
    if (FORWARD_HEADERS.has(lowerKey)) {
      headers[lowerKey] = value;
    }
  }

  const cookieHeader = request.headers.get("cookie");
  if (cookieHeader) {
    headers["cookie"] = cookieHeader;
  }

  let body: BodyInit | undefined;
  if (method !== "GET" && method !== "HEAD") {
    const contentType = headers["content-type"] ?? "";
    if (contentType.includes("application/json")) {
      body = JSON.stringify(await request.json().catch(() => ({})));
    } else {
      body = await request.arrayBuffer();
    }
  }

  try {
    console.time("LOGIN BACKEND REQUEST");

    const backendResponse = await fetch(backendUrl, {
      method,
      headers,
      body,
      cache: "no-store",
      redirect: "manual",
    });

    console.timeEnd("LOGIN BACKEND REQUEST");
    console.log("Backend status:", backendResponse.status);

    const isJson = backendResponse.headers
      .get("content-type")
      ?.includes("application/json");
    const bodyData = isJson
      ? await backendResponse.json().catch(() => null)
      : await backendResponse.text();

    const response = isJson
      ? NextResponse.json(bodyData, {
          status: backendResponse.status,
        })
      : new NextResponse(bodyData, {
          status: backendResponse.status,
        });

    const setCookieHeaders = backendResponse.headers.getSetCookie?.();
    if (setCookieHeaders) {
      const expiredLegacy = new Set<string>();
      for (const cookie of setCookieHeaders) {
        // The backend sets cookies with backend paths (e.g. Path=/auth),
        // but the browser talks to this proxy under /api, so the cookie
        // would never be sent back. Prefix cookie paths with /api to fix
        // scoping, exactly once per cookie.
        const rewritten = rewriteCookiePath(cookie);
        response.headers.append("Set-Cookie", rewritten);

        // When a session cookie is set or cleared, also expire any
        // legacy browser-scoped variant of the same cookie so old and
        // new copies cannot coexist with different paths.
        const name = cookie.split("=")[0].trim();
        const legacyPaths = LEGACY_COOKIE_PATHS[name];
        if (legacyPaths && !expiredLegacy.has(name)) {
          for (const legacyPath of legacyPaths) {
            response.headers.append(
              "Set-Cookie",
              expireLegacyCookie(name, legacyPath),
            );
          }
          expiredLegacy.add(name);
        }
      }
    }
    backendResponse.headers.forEach((value, key) => {
      if (key !== "set-cookie" && key !== "content-length") {
        response.headers.set(key, value);
      }
    });

    return response;
  } catch {
    return NextResponse.json(
      { message: "Backend unavailable" },
      { status: 502 },
    );
  }
}

export const GET = forwardRequest;
export const POST = forwardRequest;
export const PUT = forwardRequest;
export const PATCH = forwardRequest;
export const DELETE = forwardRequest;
export const OPTIONS = forwardRequest;
