"use client";

import { useRouter } from "next/navigation";
import { useResetPassword } from "../api/auth.queries";
import type { ResetPasswordDto } from "../types/auth.types";

export function useResetPasswordForm() {
  const router = useRouter();
  const mutation = useResetPassword();

  const resetPassword = async (data: ResetPasswordDto) => {
    await mutation.mutateAsync(data);
    router.push("/auth/login?reset=success");
  };

  return {
    resetPassword,
    isPending: mutation.isPending,
    error: mutation.error,
    reset: mutation.reset,
  };
}
