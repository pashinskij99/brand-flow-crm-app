"use client";

import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useLogin } from "../api/auth.queries";
import { resolvePostAuthDestination } from "../lib/post-auth-redirect";
import type { LoginRequest } from "../types/auth.types";

export function useLoginForm() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const mutation = useLogin();

  const login = async (data: LoginRequest, onAuthenticated?: () => void) => {
    const result = await mutation.mutateAsync(data);

    // Pending users only hold a restricted verification session; route
    // them to the verification page instead of authenticated areas.
    if (result.outcome === "EMAIL_VERIFICATION_REQUIRED") {
      router.push("/auth/verify-email/required");
      return;
    }

    if (onAuthenticated) {
      onAuthenticated();
      return;
    }
    // Resolve the destination from backend onboarding state; the
    // queries are cached, so the target page does not refetch them.
    const destination = await resolvePostAuthDestination(queryClient);
    router.push(destination);
  };

  return {
    login,
    isPending: mutation.isPending,
    error: mutation.error,
    reset: mutation.reset,
  };
}
