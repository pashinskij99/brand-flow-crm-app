// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("forwards the invitation CSRF pair and preserves private response headers", async () => {
  vi.stubEnv("API_URL", "https://backend.example");
  const { POST } = await import("./route");
  const backend = vi.fn().mockResolvedValue(Response.json({ role: "MEMBER" }, {
    status: 201,
    headers: {
      "cache-control": "private, no-store",
      "set-cookie": "access_token=test; HttpOnly; Path=/",
    },
  }));
  vi.stubGlobal("fetch", backend);
  const request = new NextRequest("https://app.example/api/invitations/register", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: "csrf_token=test",
      "x-csrf-token": "test",
    },
    body: JSON.stringify({ token: "example" }),
  });
  const response = await POST(request, {
    params: Promise.resolve({ path: ["invitations", "register"] }),
  });
  expect(backend).toHaveBeenCalledWith("https://backend.example/invitations/register",
    expect.objectContaining({
      cache: "no-store",
      headers: expect.objectContaining({ cookie: "csrf_token=test", "x-csrf-token": "test" }),
    }));
  expect(response.status).toBe(201);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("set-cookie")).toContain("HttpOnly");
});

it("forwards the full search string to the backend on GET", async () => {
  vi.stubEnv("API_URL", "https://backend.example");
  const { GET } = await import("./route");
  const backend = vi.fn().mockResolvedValue(
    Response.json({ message: "Unauthorized", statusCode: 401 }, { status: 401 }),
  );
  vi.stubGlobal("fetch", backend);
  const request = new NextRequest(
    "https://app.example/api/auth/google/callback?state=abc&code=4%2F0Ab&iss=https%3A%2F%2Faccounts.google.com&authuser=0",
    { method: "GET" },
  );
  const response = await GET(request, {
    params: Promise.resolve({ path: ["auth", "google", "callback"] }),
  });
  expect(response.status).toBe(401);
  expect(backend).toHaveBeenCalledWith(
    "https://backend.example/auth/google/callback?state=abc&code=4%2F0Ab&iss=https%3A%2F%2Faccounts.google.com&authuser=0",
    expect.objectContaining({ method: "GET", redirect: "manual" }),
  );
});
