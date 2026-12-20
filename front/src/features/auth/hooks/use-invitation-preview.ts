"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { authApi } from "../api/auth.api";

export const useInvitationPreview = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (token: string) =>
      authApi.previewInvitation(token).then((res) => res.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    },
  });
};