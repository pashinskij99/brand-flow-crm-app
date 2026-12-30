"use client";

import { useRouter } from "next/navigation";
import { useRegister } from "../api/auth.queries";
import type { RegisterRequest } from "../types/auth.types";

export function useRegisterForm() {
  const router = useRouter();
  const mutation = useRegister();

  const register = async (data: RegisterRequest) => {
    await mutation.mutateAsync(data);
    // Registration always results in EMAIL_VERIFICATION_REQUIRED; route
    // to the verification page instead of the success page.
    router.push("/auth/verify-email/required");
  };

  return {
    register,
    isPending: mutation.isPending,
    error: mutation.error,
    reset: mutation.reset,
  };
}
