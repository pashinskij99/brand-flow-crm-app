import type { ComponentType } from "react";
import axios, { type AxiosAdapter } from "axios";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

// Exercise the invite screen, real login button and same-origin client.
// Observe the preparation request without depending on a proposed route name.
const prepare = vi.fn<(request: {
  method?: string; url: URL; body: string; csrf: unknown;
}) => void>();
const originalAdapter = axios.defaults.adapter;
let previewState: "REGISTER_REQUIRED" | "LOGIN_REQUIRED";
let InvitePage: ComponentType;

const transport: AxiosAdapter = async (config) => {
  const url = new URL(axios.getUri(config), "https://brandflow.test");
  let data: unknown;
  if (url.pathname === "/api/auth/csrf-token") {
    data = { csrfToken: "fixture-csrf" };
  } else if (url.pathname === "/api/invitations/preview") {
    data = {
      state: previewState, brandName: "Fixture brand", brandId: "brand-a",
      email: "recipient@example.test", role: "MEMBER",
    };
  } else {
    prepare({
      method: config.method, url, body: config.data,
      csrf: config.headers.get("x-csrf-token"),
    });
    // Stop at preparation. Never navigate to a provider from this test.
    throw new Error("Fixture stops before provider navigation");
  }
  return { config, data, status: 200, statusText: "OK", headers: {} };
};

beforeAll(async () => {
  axios.defaults.adapter = transport;
  InvitePage = (await import("./page")).default;
});

afterAll(() => { axios.defaults.adapter = originalAdapter; });

it.each(["REGISTER_REQUIRED", "LOGIN_REQUIRED"] as const)(
  "prepares the invitation before Google sign-in from %s",
  async (state) => {
    previewState = state;
    prepare.mockClear();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><InvitePage /></QueryClientProvider>);
    await screen.findByText(state === "REGISTER_REQUIRED"
      ? "Create Your Account" : "Sign In to Accept Invitation");
    fireEvent.click(await screen.findByRole("button", { name: /google/i }));
    await waitFor(() => expect(prepare).toHaveBeenCalledTimes(1));
    const [request] = prepare.mock.calls[0];
    expect(request.method).toBe("post");
    expect(request.url.origin).toBe("https://brandflow.test");
    expect(request.url.pathname).toMatch(/^\/api\//);
    expect(request.url.pathname).not.toMatch(/\/(accept|register|brands)$/);
    expect(request.url.href).not.toContain("test-invite-token");
    expect(request.csrf).toBe("fixture-csrf");
    expect(JSON.parse(request.body)).toMatchObject({ token: "test-invite-token" });
  },
);
