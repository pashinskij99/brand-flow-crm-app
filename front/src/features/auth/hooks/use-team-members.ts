"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { authApi } from "../api/auth.api";
import type { TeamMember, CreateInvitationRequest } from "../types/auth.types";

export const TEAM_QUERY_KEYS = {
  members: (brandId: string) => ["team", "members", brandId],
  invitations: (brandId: string) => ["team", "invitations", brandId],
  subscription: (brandId: string) => ["team", "subscription", brandId],
} as const;

export const useTeamMembers = (brandId: string) => {
  return useQuery({
    queryKey: TEAM_QUERY_KEYS.members(brandId),
    queryFn: () => authApi.getTeamMembers(brandId).then((res) => res.data),
    enabled: !!brandId,
  });
};

export const useInvitations = (brandId: string) => {
  return useQuery({
    queryKey: TEAM_QUERY_KEYS.invitations(brandId),
    queryFn: () => authApi.getInvitations(brandId).then((res) => res.data),
    enabled: !!brandId,
  });
};

export const useSubscription = (brandId: string) => {
  return useQuery({
    queryKey: TEAM_QUERY_KEYS.subscription(brandId),
    queryFn: () => authApi.getSubscription(brandId).then((res) => res.data),
    enabled: !!brandId,
  });
};

export const useCreateInvitation = (brandId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateInvitationRequest) =>
      authApi.createInvitation(brandId, data).then((res) => res.data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: TEAM_QUERY_KEYS.invitations(brandId),
      });
    },
  });
};

export const useResendInvitation = (brandId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (invitationId: string) =>
      authApi
        .resendInvitation(brandId, invitationId)
        .then((res) => res.data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: TEAM_QUERY_KEYS.invitations(brandId),
      });
    },
  });
};

export const useRevokeInvitation = (brandId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (invitationId: string) =>
      authApi
        .revokeInvitation(brandId, invitationId)
        .then((res) => res.data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: TEAM_QUERY_KEYS.invitations(brandId),
      });
    },
  });
};
