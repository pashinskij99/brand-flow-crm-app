"use client";

import { useState, useMemo } from "react";
import {
  useTeamMembers,
  useInvitations,
  useSubscription,
  useResendInvitation,
  useRevokeInvitation,
} from "@/features/auth/hooks/use-team-members";
import { useCurrentUser } from "@/features/auth/api/auth.queries";
import { toast } from "sonner";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Plus, Mail, Users } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { InviteMemberDialog } from "@/features/auth/components/invite-member-dialog";
import { Dialog } from "@/components/ui/dialog";
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { Label } from "@/components/ui/label";
import type { TeamInvitation, TeamMember } from "@/features/auth/types/auth.types";

const PAGE_SIZE = 10;

type InvitationStatus = "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED" | "ALL";

function formatDate(value: Date | string | null | undefined) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString();
}

function isPendingInvitation(inv: TeamInvitation) {
  return (
    !inv.acceptedAt &&
    !inv.revokedAt &&
    (!inv.expiresAt || new Date(inv.expiresAt) > new Date())
  );
}

function isOwnerOrManager(role: string | undefined) {
  return role === "OWNER" || role === "MANAGER";
}

export default function TeamPage() {
  const { data: user } = useCurrentUser();

  // Determine the active brand from the user's memberships.
  // The first membership is treated as the active brand context.
  const activeBrand = user?.memberships?.[0];
  const brandId = activeBrand?.brandId || "";
  const userRole = activeBrand?.role;

  const canManageInvitations = isOwnerOrManager(userRole);

  const {
    data: membersResponse,
    isLoading: membersLoading,
  } = useTeamMembers(brandId);
  const {
    data: invitationsResponse,
    isLoading: invitationsLoading,
  } = useInvitations(brandId);
  const {
    data: subscriptionResponse,
    isLoading: subscriptionLoading,
  } = useSubscription(brandId);
  const resendInvitation = useResendInvitation(brandId);
  const revokeInvitation = useRevokeInvitation(brandId);

  const [inviteDialogOpen, setInviteDialogOpen] = useState(false);
  const [revokeDialogOpen, setRevokeDialogOpen] = useState(false);
  const [invitationToRevoke, setInvitationToRevoke] = useState<string | null>(
    null,
  );
  const [statusFilter, setStatusFilter] = useState<InvitationStatus>("ALL");
  const [page, setPage] = useState(1);

  const handleResendInvitation = async (invitationId: string) => {
    try {
      await resendInvitation.mutateAsync(invitationId);
      toast.success("Invitation resent successfully");
    } catch (err) {
      const message =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { message?: string } } }).response
              ?.data?.message
          : "Failed to resend invitation";
      toast.error(message);
    }
  };

  const handleRevokeInvitation = (invitationId: string) => {
    setInvitationToRevoke(invitationId);
    setRevokeDialogOpen(true);
  };

  const handleConfirmRevoke = async () => {
    if (!invitationToRevoke) return;
    try {
      await revokeInvitation.mutateAsync(invitationToRevoke);
      toast.success("Invitation revoked successfully");
      setRevokeDialogOpen(false);
      setInvitationToRevoke(null);
    } catch (err) {
      const message =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { message?: string } } }).response
              ?.data?.message
          : "Failed to revoke invitation";
      toast.error(message);
      setRevokeDialogOpen(false);
      setInvitationToRevoke(null);
    }
  };

  const subscription = subscriptionResponse;
  const members: TeamMember[] = membersResponse || [];
  const invitationsList: TeamInvitation[] = useMemo(
    () => invitationsResponse || [],
    [invitationsResponse],
  );

  const pendingInvitations = invitationsList.filter(isPendingInvitation);

  // Filter invitations by status
  const filteredInvitations = useMemo(() => {
    if (statusFilter === "ALL") return invitationsList;
    return invitationsList.filter((inv) => {
      if (statusFilter === "PENDING") return isPendingInvitation(inv);
      if (inv.acceptedAt) return statusFilter === "ACCEPTED";
      if (inv.revokedAt) return statusFilter === "REVOKED";
      if (inv.expiresAt && new Date(inv.expiresAt) <= new Date())
        return statusFilter === "EXPIRED";
      return false;
    });
  }, [invitationsList, statusFilter]);

  // Pagination
  const totalPages = Math.max(
    1,
    Math.ceil(filteredInvitations.length / PAGE_SIZE),
  );
  const currentPageInvitations = filteredInvitations.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE,
  );

  const isLoading =
    membersLoading || invitationsLoading || subscriptionLoading;

  const handleCreateInvitation = () => {
    setInviteDialogOpen(true);
  };

  if (!user || isLoading) {
    return (
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="flex h-16 items-center justify-between border-b border-border bg-background px-6">
          <h1 className="text-lg font-semibold text-foreground">Team</h1>
        </header>
        <main className="flex-1 overflow-y-auto p-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
            {[1, 2, 3].map((i) => (
              <Card key={i}>
                <CardContent className="h-32 flex items-center justify-between">
                  <div className="flex flex-col gap-2">
                    <Skeleton className="h-8 w-24" />
                    <Skeleton className="h-4 w-32" />
                  </div>
                  <Skeleton className="h-8 w-8 rounded-full" />
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="col-span-1 lg:col-span-2">
              <CardContent className="h-64">
                <div className="flex h-full items-center justify-center">
                  <Skeleton className="h-4 w-full" />
                </div>
              </CardContent>
            </Card>
            <Card className="col-span-1 lg:col-span-1">
              <CardContent className="h-64">
                <div className="flex h-full items-center justify-center">
                  <Skeleton className="h-4 w-full" />
                </div>
              </CardContent>
            </Card>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <header className="flex h-16 items-center justify-between border-b border-border bg-background px-6">
        <div className="flex items-center gap-4">
          <h1 className="text-lg font-semibold text-foreground">Team</h1>
        </div>
        <div className="flex items-center gap-4">
          <Button
            onClick={handleCreateInvitation}
            disabled={
              !canManageInvitations ||
              (subscription?.availableSeats === 0 && !subscription?.isUnlimited)
            }
          >
            <Plus className="h-4 w-4 mr-2" />
            Invite Member
          </Button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
          <Card>
            <CardHeader>
              <CardTitle>Team Members</CardTitle>
              <CardDescription>
                Total team members in this brand
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-2xl font-bold">{members.length}</p>
                  <p className="text-xs text-muted-foreground">Total members</p>
                </div>
                <Users className="h-8 w-8 text-muted-foreground" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Subscription Seats</CardTitle>
              <CardDescription>Subscription seat usage</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-2xl font-bold">
                    {subscription?.isUnlimited
                      ? "∞"
                      : `${subscription?.usedSeats} / ${subscription?.seatLimit}`}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {subscription?.isUnlimited
                      ? "Unlimited seats"
                      : `${subscription?.availableSeats} available`}
                  </p>
                </div>
                <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
                  <Progress
                    value={
                      subscription?.isUnlimited
                        ? 100
                        : subscription?.seatLimit && subscription.seatLimit > 0
                          ? Math.min(
                              ((subscription.usedSeats ?? 0) /
                                subscription.seatLimit) *
                                100,
                              100,
                            )
                          : 0
                    }
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Pending Invitations</CardTitle>
              <CardDescription>Invitations awaiting acceptance</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-2xl font-bold">
                    {pendingInvitations.length}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Pending invitations
                  </p>
                </div>
                <Mail className="h-8 w-8 text-muted-foreground" />
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="col-span-1 lg:col-span-2">
            <CardHeader>
              <CardTitle>Team Members</CardTitle>
              <CardDescription>
                Current team members and their roles
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Joined</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {members.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="h-24 text-center text-muted-foreground"
                      >
                        No team members yet
                      </TableCell>
                    </TableRow>
                  ) : (
                    members.map((member) => (
                      <TableRow key={member.id}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center text-xs font-medium">
                              {member.firstName?.[0]}
                              {member.lastName?.[0]}
                            </div>
                            <div>
                              <p className="text-sm font-medium">
                                {member.firstName} {member.lastName}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {member.email}
                              </p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>{member.email}</TableCell>
                        <TableCell>
                          <span className="px-2 py-1 rounded-md text-xs font-medium bg-muted/50 text-muted-foreground">
                            {member.role}
                          </span>
                        </TableCell>
                        <TableCell>
                          <span className="px-2 py-1 rounded-md text-xs font-medium bg-green-50 text-green-700">
                            {member.status}
                          </span>
                        </TableCell>
                        <TableCell>
                          {formatDate(member.createdAt)}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card className="col-span-1 lg:col-span-1">
            <CardHeader>
              <CardTitle>Invitations</CardTitle>
              <CardDescription>
                Pending and historical invitations
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <div className="flex items-center justify-between px-4 py-3 border-b border-border">
                <div className="flex items-center gap-2">
                  <Label htmlFor="status-filter">Filter by status</Label>
                  <select
                    id="status-filter"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value as InvitationStatus);
                      setPage(1);
                    }}
                    className="text-xs bg-background border border-input rounded-md px-2 py-1 text-foreground"
                  >
                    <option value="ALL">All</option>
                    <option value="PENDING">Pending</option>
                    <option value="ACCEPTED">Accepted</option>
                    <option value="EXPIRED">Expired</option>
                    <option value="REVOKED">Revoked</option>
                  </select>
                </div>
                <div className="text-xs text-muted-foreground">
                  Showing {currentPageInvitations.length} of{" "}
                  {filteredInvitations.length}
                </div>
              </div>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Email</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Inviter</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead>Expires</TableHead>
                      <TableHead className="w-32">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {currentPageInvitations.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={7}
                          className="h-24 text-center text-muted-foreground"
                        >
                          No invitations found
                        </TableCell>
                      </TableRow>
                    ) : (
                      currentPageInvitations.map((invite) => (
                        <TableRow key={invite.id}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <div className="h-6 w-6 rounded-full bg-muted flex items-center justify-center text-xs font-medium">
                                {invite.email[0]}
                              </div>
                              <p className="text-sm font-medium">
                                {invite.email}
                              </p>
                            </div>
                          </TableCell>
                          <TableCell>
                            <span className="px-2 py-1 rounded-md text-xs font-medium bg-muted/50 text-muted-foreground">
                              {invite.role}
                            </span>
                          </TableCell>
                          <TableCell>
                            <span
                              className={`px-2 py-1 rounded-md text-xs font-medium ${
                                isPendingInvitation(invite)
                                  ? "bg-blue-50 text-blue-700"
                                  : invite.acceptedAt
                                    ? "bg-green-50 text-green-700"
                                    : invite.revokedAt
                                      ? "bg-red-50 text-red-700"
                                      : "bg-gray-50 text-gray-700"
                              }`}
                            >
                              {invite.acceptedAt
                                ? "Accepted"
                                : invite.revokedAt
                                  ? "Revoked"
                                  : new Date(invite.expiresAt) <= new Date()
                                    ? "Expired"
                                    : "Pending"}
                            </span>
                          </TableCell>
                          <TableCell>
                            <p className="text-sm text-muted-foreground">
                              {invite.invitedBy?.email || "—"}
                            </p>
                          </TableCell>
                          <TableCell>{formatDate(invite.createdAt)}</TableCell>
                          <TableCell>{formatDate(invite.expiresAt)}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1">
                              {canManageInvitations && isPendingInvitation(invite) && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    handleResendInvitation(invite.id)
                                  }
                                  disabled={resendInvitation.isPending}
                                >
                                  Resend
                                </Button>
                              )}
                              {canManageInvitations && isPendingInvitation(invite) && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleRevokeInvitation(invite.id)}
                                  disabled={revokeInvitation.isPending}
                                >
                                  Revoke
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
              {filteredInvitations.length > PAGE_SIZE && (
                <div className="flex items-center justify-between px-4 py-2 border-t border-border">
                  <div className="text-xs text-muted-foreground">
                    Page {page} of {totalPages}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page === 1}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page === totalPages}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </main>

      <InviteMemberDialog
        brandId={brandId}
        open={inviteDialogOpen}
        onOpenChange={setInviteDialogOpen}
        disabled={!canManageInvitations}
      />

      <DialogRevokeConfirm
        open={revokeDialogOpen}
        onOpenChange={setRevokeDialogOpen}
        onConfirm={handleConfirmRevoke}
      />
    </div>
  );
}

function DialogRevokeConfirm({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Revoke Invitation</DialogTitle>
          <DialogDescription>
            Are you sure you want to revoke this invitation? This cannot be
            undone.
          </DialogDescription>
        </DialogHeader>
        <Separator />
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button type="button" variant="destructive" onClick={onConfirm}>
            Revoke
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
