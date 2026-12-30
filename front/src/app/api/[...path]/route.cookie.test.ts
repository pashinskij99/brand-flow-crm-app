// @vitest-environment node
// Regression tests for cookie path rewriting through the Next proxy.
// Covers: exactly-once /api prefix, multiple Set-Cookie headers,
// Expires with a comma, deletion cookies, flags, 302 Location, and
// legacy variant expiry. Forwarding logic is left untouched.
import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const call = async (
  url: string,
  backendResponse: Response,
  init?: RequestInit,
) => {
  vi.stubEnv("API_URL", "https://backend.example");
  const { GET, POST } = await import("./route");
  const backend = vi.fn().mockResolvedValue(backendResponse);
  vi.stubGlobal("fetch", backend);
  const method = (init?.method ?? "GET") as "GET" | "POST";
  const handler = method === "POST" ? POST : GET;
  const u = new URL(url);
  const path = u.pathname.replace(/^\/api\//, "").split("/");
  return handler(mkRequest(url, init), {
    params: Promise.resolve({ path }),
  });
};

type NextRequestInit = ConstructorParameters<typeof NextRequest>[1];

const mkRequest = (url: string, init?: RequestInit) =>
  new NextRequest(url, init as NextRequestInit);

const setCookies = (res: Response) => res.headers.getSetCookie();

it("rewrites Path=/ to Path=/api/ exactly once", async () => {
  const res = await call(
    "https://app.example/api/auth/login",
    new Response(null, {
      status: 200,
      headers: { "set-cookie": "access_token=t1; HttpOnly; Path=/" },
    }),
    { method: "POST" },
  );
  expect(setCookies(res)).toEqual([
    "access_token=t1; HttpOnly; Path=/api/",
  ]);
});

it("rewrites Path=/auth to Path=/api/auth exactly once", async () => {
  const res = await call(
    "https://app.example/api/auth/refresh",
    new Response(null, {
      status: 200,
      headers: { "set-cookie": "refresh_token=t2; HttpOnly; Path=/auth" },
    }),
    { method: "POST" },
  );
  expect(setCookies(res)).toEqual([
    "refresh_token=t2; HttpOnly; Path=/api/auth",
    // legacy browser-scoped variant expired on replacement
    "refresh_token=; Path=/api/auth/refresh; Max-Age=0; HttpOnly",
  ]);
});

it("rewrites Path=/auth/google/link to Path=/api/auth/google/link exactly once", async () => {
  const res = await call(
    "https://app.example/api/auth/google/link",
    new Response(null, {
      status: 200,
      headers: { "set-cookie": "google_link_fp=fp; HttpOnly; Path=/auth/google/link" },
    }),
    { method: "POST" },
  );
  expect(setCookies(res)).toEqual([
    "google_link_fp=fp; HttpOnly; Path=/api/auth/google/link",
  ]);
});

it("keeps separate Set-Cookie headers separate and rewrites each exactly once", async () => {
  const res = await call(
    "https://app.example/api/auth/login",
    new Response(null, {
      status: 200,
      headers: [
        ["set-cookie", "access_token=t1; HttpOnly; Secure; SameSite=None; Path=/"],
        ["set-cookie", "refresh_token=t2; HttpOnly; Secure; SameSite=None; Path=/auth"],
        ["set-cookie", "csrf_token=t3; Path=/"],
      ],
    }),
    { method: "POST" },
  );
  expect(setCookies(res)).toEqual([
    "access_token=t1; HttpOnly; Secure; SameSite=None; Path=/api/",
    "refresh_token=t2; HttpOnly; Secure; SameSite=None; Path=/api/auth",
    "refresh_token=; Path=/api/auth/refresh; Max-Age=0; HttpOnly",
    "csrf_token=t3; Path=/api/",
  ]);
});

it("never splits cookies by commas (Expires date contains a comma)", async () => {
  const res = await call(
    "https://app.example/api/auth/logout",
    new Response(null, {
      status: 200,
      headers: [
        ["set-cookie", "access_token=; HttpOnly; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0"],
      ],
    }),
    { method: "POST" },
  );
  const cookies = setCookies(res);
  expect(cookies).toHaveLength(1); // access_token has no legacy variant
  expect(cookies[0]).toContain("Expires=Thu, 01 Jan 1970 00:00:00 GMT");
  expect(cookies[0]).toContain("Path=/api/");
  expect(cookies[0]).toContain("Max-Age=0");
});

it("preserves deletion cookies (empty value, Max-Age=0)", async () => {
  const res = await call(
    "https://app.example/api/auth/logout",
    new Response(null, {
      status: 200,
      headers: [
        ["set-cookie", "access_token=; Path=/; Max-Age=0; HttpOnly"],
        ["set-cookie", "refresh_token=; Path=/auth; Max-Age=0; HttpOnly"],
      ],
    }),
    { method: "POST" },
  );
  expect(setCookies(res)).toEqual([
    "access_token=; Path=/api/; Max-Age=0; HttpOnly",
    "refresh_token=; Path=/api/auth; Max-Age=0; HttpOnly",
    "refresh_token=; Path=/api/auth/refresh; Max-Age=0; HttpOnly",
  ]);
});

it("preserves Secure, SameSite and HttpOnly attributes", async () => {
  const res = await call(
    "https://app.example/api/auth/login",
    new Response(null, {
      status: 200,
      headers: [
        ["set-cookie", "access_token=t; Secure; SameSite=None; HttpOnly; Path=/"],
      ],
    }),
    { method: "POST" },
  );
  expect(setCookies(res)).toEqual([
    "access_token=t; Secure; SameSite=None; HttpOnly; Path=/api/",
  ]);
});

it("forwards a 302 with Location untouched", async () => {
  const res = await call(
    "https://app.example/api/auth/google",
    new Response(null, {
      status: 302,
      headers: {
        location: "https://accounts.google.com/o/oauth2/v2/auth?client_id=x",
        "set-cookie": "oauth_state=s; HttpOnly; Path=/",
      },
    }),
  );
  expect(res.status).toBe(302);
  expect(res.headers.get("location")).toBe(
    "https://accounts.google.com/o/oauth2/v2/auth?client_id=x",
  );
  expect(setCookies(res)).toEqual([
    "oauth_state=s; HttpOnly; Path=/api/",
  ]);
});

it("does not double-rewrite an already /api-prefixed path", async () => {
  const res = await call(
    "https://app.example/api/auth/login",
    new Response(null, {
      status: 200,
      headers: { "set-cookie": "access_token=t; Path=/api/" },
    }),
    { method: "POST" },
  );
  expect(setCookies(res)).toEqual(["access_token=t; Path=/api/"]);
});

it("expires legacy refresh and verification variants exactly once on set", async () => {
  const res = await call(
    "https://app.example/api/auth/login",
    new Response(null, {
      status: 200,
      headers: [
        ["set-cookie", "access_token=t1; HttpOnly; Path=/"],
        ["set-cookie", "refresh_token=t2; HttpOnly; Path=/auth"],
        ["set-cookie", "verification_token=t3; HttpOnly; Path=/auth"],
      ],
    }),
    { method: "POST" },
  );
  const cookies = setCookies(res);
  // 3 rewritten + 1 legacy refresh + 1 legacy verification
  expect(cookies).toHaveLength(5);
  expect(cookies.filter((c) => c.startsWith("refresh_token="))).toEqual([
    "refresh_token=t2; HttpOnly; Path=/api/auth",
    "refresh_token=; Path=/api/auth/refresh; Max-Age=0; HttpOnly",
  ]);
  expect(cookies.filter((c) => c.startsWith("verification_token="))).toEqual([
    "verification_token=t3; HttpOnly; Path=/api/auth",
    "verification_token=; Path=/api/auth/verify-email; Max-Age=0; HttpOnly",
  ]);
});

it("expires legacy variants exactly once on clear (logout)", async () => {
  const res = await call(
    "https://app.example/api/auth/logout",
    new Response(null, {
      status: 200,
      headers: [
        ["set-cookie", "access_token=; Path=/; Max-Age=0; HttpOnly"],
        ["set-cookie", "refresh_token=; Path=/auth; Max-Age=0; HttpOnly"],
        ["set-cookie", "verification_token=; Path=/auth; Max-Age=0; HttpOnly"],
      ],
    }),
    { method: "POST" },
  );
  const cookies = setCookies(res);
  expect(cookies.filter((c) => c.startsWith("refresh_token="))).toEqual([
    "refresh_token=; Path=/api/auth; Max-Age=0; HttpOnly",
    "refresh_token=; Path=/api/auth/refresh; Max-Age=0; HttpOnly",
  ]);
  expect(cookies.filter((c) => c.startsWith("verification_token="))).toEqual([
    "verification_token=; Path=/api/auth; Max-Age=0; HttpOnly",
    "verification_token=; Path=/api/auth/verify-email; Max-Age=0; HttpOnly",
  ]);
});
