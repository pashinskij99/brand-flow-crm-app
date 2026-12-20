"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { authApi } from "../api/auth.api";

export const useInvitationRegister = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: { token: string; firstName: string; lastName: string; password: string }) =>
      authApi.registerInvitation(data).then((res) => res.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    },
  });
};