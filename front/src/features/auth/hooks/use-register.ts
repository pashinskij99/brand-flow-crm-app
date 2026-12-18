"use client";

import { useRouter } from "next/navigation";
import { useRegister } from "../api/auth.queries";
import type { RegisterRequest } from "../types/auth.types";

export function useRegisterForm() {
  const router = useRouter();
  const mutation = useRegister();

  const register = async (data: RegisterRequest) => {
    await mutation.mutateAsync(data);
    router.push("/auth/register/success");
  };

  return {
    register,
    isPending: mutation.isPending,
    error: mutation.error,
    reset: mutation.reset,
  };
}
