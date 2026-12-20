"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { authApi } from "../api/auth.api";

export const useInvitationAccept = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (token: string) =>
      authApi.acceptInvitation({ token }).then((res) => res.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    },
  });
};