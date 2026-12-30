// @vitest-environment node
// BF-028 characterization: the Next proxy conveys NO client-identity
// headers to Nest. This documents the current deployment topology as
// verified in code — Nest tracks by socket address, so all external
// users share one throttler bucket per endpoint limit. The operator
// gate for trusted forwarding is PENDING; nothing here changes
// runtime behavior.
import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const call = async (url: string, init?: RequestInit) => {
  vi.stubEnv("API_URL", "https://backend.example");
  const { GET, POST } = await import("./route");
  const backend = vi.fn().mockResolvedValue(new Response("{}", {
    status: 200,
    headers: { "content-type": "application/json" },
  }));
  vi.stubGlobal("fetch", backend);
  const method = (init?.method ?? "GET") as "GET" | "POST";
  const handler = method === "POST" ? POST : GET;
  const u = new URL(url);
  const path = u.pathname.replace(/^\/api\//, "").split("/");
  const res = await handler(
    new NextRequest(url, init as ConstructorParameters<typeof NextRequest>[1]),
    { params: Promise.resolve({ path }) },
  );
  return { res, backend };
};

const forwardedHeaders = (backend: ReturnType<typeof vi.fn>) => {
  const init = backend.mock.calls[0][1] as { headers: Record<string, string> };
  return init.headers;
};

it("does not forward browser-supplied X-Forwarded-For to Nest", async () => {
  const { backend } = await call("https://app.example/api/auth/login", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.99",
    },
  });
  const headers = forwardedHeaders(backend);
  expect(headers["x-forwarded-for"]).toBeUndefined();
});

it("does not forward X-Real-IP or any other identity header", async () => {
  const { backend } = await call("https://app.example/api/auth/login", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-real-ip": "203.0.113.99",
      "x-forwarded-proto": "https",
      "forwarded": "for=203.0.113.99;proto=https",
      "cf-connecting-ip": "203.0.113.99",
      "x-client-ip": "203.0.113.99",
    },
  });
  const headers = forwardedHeaders(backend);
  expect(headers["x-real-ip"]).toBeUndefined();
  expect(headers["x-forwarded-proto"]).toBeUndefined();
  expect(headers["forwarded"]).toBeUndefined();
  expect(headers["cf-connecting-ip"]).toBeUndefined();
  expect(headers["x-client-ip"]).toBeUndefined();
});

it("forwards only the approved allowlist plus cookies", async () => {
  const { backend } = await call("https://app.example/api/auth/login", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      "x-csrf-token": "fixture-csrf",
      cookie: "csrf_token=fixture-csrf",
      "x-forwarded-for": "203.0.113.99",
      "user-agent": "fixture-agent",
    },
  });
  const headers = forwardedHeaders(backend);
  expect(headers["content-type"]).toBe("application/json");
  expect(headers["accept"]).toBe("application/json");
  expect(headers["x-csrf-token"]).toBe("fixture-csrf");
  expect(headers["cookie"]).toBe("csrf_token=fixture-csrf");
  // Everything else — including identity headers — is dropped.
  expect(Object.keys(headers).sort()).toEqual([
    "accept",
    "content-type",
    "cookie",
    "x-csrf-token",
  ]);
});

it("a GET request also conveys no identity headers", async () => {
  const { backend } = await call("https://app.example/api/auth/me", {
    headers: { "x-forwarded-for": "203.0.113.99" },
  });
  const headers = forwardedHeaders(backend);
  expect(headers["x-forwarded-for"]).toBeUndefined();
});
