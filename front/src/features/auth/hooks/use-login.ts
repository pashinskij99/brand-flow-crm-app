"use client";

import { useRouter } from "next/navigation";
import { useLogin } from "../api/auth.queries";
import type { LoginRequest } from "../types/auth.types";

export function useLoginForm() {
  const router = useRouter();
  const mutation = useLogin();

  const login = async (data: LoginRequest, onAuthenticated?: () => void) => {
    await mutation.mutateAsync(data);
    if (onAuthenticated) onAuthenticated();
    else router.push("/dashboard");
  };

  return {
    login,
    isPending: mutation.isPending,
    error: mutation.error,
    reset: mutation.reset,
  };
}
