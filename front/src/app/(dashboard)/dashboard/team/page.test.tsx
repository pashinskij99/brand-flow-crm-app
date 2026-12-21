import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import TeamPage from "./page";

const session = vi.hoisted(() => ({ role: "MEMBER" }));
vi.mock("@/features/auth/api/auth.api", () => ({
  authApi: {
    getCurrentUser: async () => ({
      data: { memberships: [{ brandId: "test-brand", role: session.role }] },
    }),
    getTeamMembers: async () => ({ data: [] }),
    getSubscription: async () => ({ data: { availableSeats: 1, seatLimit: 2, usedSeats: 1 } }),
    getInvitations: async () => ({
      data: [{
        id: "pending", email: "pending@example.com", role: "MEMBER",
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      }],
    }),
  },
}));

it.each(["OWNER", "MANAGER", "MEMBER"])("restricts invitation controls for %s", async role => {
  session.role = role;
  render(<QueryClientProvider client={new QueryClient()}>
    <TeamPage />
  </QueryClientProvider>);
  await screen.findByText("pending@example.com");
  const create = screen.getByRole("button", { name: "Invite Member" });
  if (role === "OWNER") {
    expect(create).toBeEnabled();
    expect(screen.getByRole("button", { name: "Resend" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Revoke" })).toBeEnabled();
  } else {
    expect(create).toBeDisabled();
    expect(screen.queryByRole("button", { name: /^(Resend|Revoke)$/ })).toBeNull();
  }
});
