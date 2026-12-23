"use client";

import { useState } from "react";
import {
  useTeamMembers,
  useInvitations,
  useSubscription,
  useResendInvitation,
  useRevokeInvitation,
  useCreateInvitation,
} from "@/features/auth/hooks/use-team-members";
import { useCurrentUser } from "@/features/auth/api/auth.queries";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Plus, Mail, Users, Clock, MoreHorizontal } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { Label } from "@/components/ui/label";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  formatDateKyiv,
  formatDateTimeKyiv,
  initialsOf,
  roleLabel,
  memberStatusLabel,
} from "@/features/auth/components/team/team-format";
import type { TeamInvitation, TeamMember } from "@/features/auth/types/auth.types";
import { InviteMemberDialog } from "@/features/auth/components/invite-member-dialog";

function isPendingInvitation(inv: TeamInvitation) {
  return (
    !inv.acceptedAt &&
    !inv.revokedAt &&
    (!inv.expiresAt || new Date(inv.expiresAt) > new Date())
  );
}

function seatSummary(subscription: {
  seatLimit: number;
  usedSeats: number;
  availableSeats: number;
  isUnlimited: boolean;
} | null | undefined): string {
  if (!subscription) return "Підписку не вдалося завантажити.";
  if (subscription.isUnlimited) {
    return "Кількість місць не обмежена.";
  }
  return `Зайнято ${subscription.usedSeats} з ${subscription.seatLimit} місць.`;
}

export default function TeamPage() {
  const { data: user } = useCurrentUser();

  const activeBrand = user?.memberships?.[0];
  const brandId = activeBrand?.brandId || "";
  const userRole = activeBrand?.role;
  const canManageInvitations = userRole === "OWNER";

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
  const createInvitation = useCreateInvitation(brandId);

  const [inviteDialogOpen, setInviteDialogOpen] = useState(false);
  const [revokeDialogOpen, setRevokeDialogOpen] = useState(false);
  const [invitationToRevoke, setInvitationToRevoke] = useState<{
    id: string;
    email: string;
  } | null>(null);

  const members: TeamMember[] = membersResponse ?? [];
  const invitationsList: TeamInvitation[] = invitationsResponse ?? [];
  const pendingInvitations = invitationsList.filter(isPendingInvitation);

  const isLoading =
    membersLoading || invitationsLoading || subscriptionLoading;

  const handleResendInvitation = async (invitationId: string) => {
    try {
      await resendInvitation.mutateAsync(invitationId);
      toast.success("Запрошення надіслано повторно");
    } catch (err) {
      const message =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { message?: string } } }).response
              ?.data?.message
          : "Не вдалося надіслати запрошення повторно";
      toast.error(message);
    }
  };

  const handleRevokeInvitation = (id: string, email: string) => {
    setInvitationToRevoke({ id, email });
    setRevokeDialogOpen(true);
  };

  const handleConfirmRevoke = async () => {
    if (!invitationToRevoke) return;
    try {
      await revokeInvitation.mutateAsync(invitationToRevoke.id);
      toast.success(`Запрошення для ${invitationToRevoke.email} відкликано`);
    } catch (err) {
      const message =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { message?: string } } }).response
              ?.data?.message
          : "Не вдалося відкликати запрошення";
      toast.error(message);
    } finally {
      setRevokeDialogOpen(false);
      setInvitationToRevoke(null);
    }
  };

  const handleCreateInvitation = () => {
    setInviteDialogOpen(true);
  };

  if (!user) {
    return null;
  }

  if (isLoading) {
    return (
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="flex h-16 items-center justify-between border-b border-border bg-background px-6">
          <h1 className="text-xl font-semibold tracking-tight">Команда</h1>
        </header>
        <main className="flex-1 overflow-y-auto p-6 md:px-6 xl:px-8">
          <Card>
            <CardContent className="h-32 flex items-center justify-between">
              <div className="flex flex-col gap-2">
                <Skeleton className="h-8 w-24" />
                <Skeleton className="h-4 w-32" />
              </div>
              <Skeleton className="h-8 w-8 rounded-full" />
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <header className="flex h-16 items-center justify-between border-b border-border bg-background px-6">
        <div className="flex items-center gap-4">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Команда
          </h1>
          <p className="text-sm text-muted-foreground">
            {seatSummary(subscriptionResponse)}
          </p>
        </div>
        <div className="flex items-center gap-4">
          <Button
            onClick={handleCreateInvitation}
            disabled={
              !canManageInvitations ||
              (subscriptionResponse?.availableSeats === 0 &&
                !subscriptionResponse?.isUnlimited)
            }
          >
            <Plus className="h-4 w-4 mr-2" />
            Запросити
          </Button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-6 md:px-6 xl:px-8">
        <section className="mb-16">
          <Card>
            <CardHeader>
              <CardTitle>Учасники</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="rounded-lg border bg-card">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left px-4 py-3 text-muted-foreground">
                        Учасник
                      </th>
                      <th className="text-left px-4 py-3 text-muted-foreground">
                        Роль
                      </th>
                      <th className="text-left px-4 py-3 text-muted-foreground">
                        Статус
                      </th>
                      <th className="text-left px-4 py-3 text-muted-foreground">
                        Останній вхід
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-4 py-8 text-center text-muted-foreground"
                        >
                          Учасників ще немає
                        </td>
                      </tr>
                    ) : (
                      members.map((member) => (
                        <tr key={member.id} className="border-b last:border-0">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center text-xs font-medium">
                                {initialsOf(
                                  member.firstName,
                                  member.lastName,
                                  member.email,
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="font-medium truncate">
                                  {member.firstName} {member.lastName}
                                </p>
                                <p className="text-xs text-muted-foreground truncate">
                                  {member.email}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="outline">
                              {roleLabel(member.role)}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="secondary">
                              {memberStatusLabel(member.status)}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {formatDateTimeKyiv(member.emailVerifiedAt)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </section>

        <section>
          <Card>
            <CardHeader>
              <CardTitle>Запрошення</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="rounded-lg border bg-card">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left px-4 py-3 text-muted-foreground">
                        Електронна пошта
                      </th>
                      <th className="text-left px-4 py-3 text-muted-foreground">
                        Роль
                      </th>
                      <th className="text-left px-4 py-3 text-muted-foreground">
                        Термін дії
                      </th>
                      <th className="text-left px-4 py-3 text-muted-foreground">
                        Статус
                      </th>
                      <th className="text-right px-4 py-3 text-muted-foreground">
                        Дії
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {invitationsList.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-4 py-8 text-center text-muted-foreground"
                        >
                          Запрошень немає
                        </td>
                      </tr>
                    ) : (
                      invitationsList.map((invite) => (
                        <tr key={invite.id} className="border-b last:border-0">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="h-6 w-6 rounded-full bg-muted flex items-center justify-center text-xs font-medium">
                                {invite.email[0]?.toUpperCase()}
                              </div>
                              <p className="font-medium truncate min-w-0">
                                {invite.email}
                              </p>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="outline">
                              {roleLabel(invite.role)}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {formatDateKyiv(invite.expiresAt)}
                          </td>
                          <td className="px-4 py-3">
                            {isPendingInvitation(invite) ? (
                              <Badge variant="secondary">
                                <Clock className="mr-1 h-3 w-3" /> Очікує
                              </Badge>
                            ) : invite.acceptedAt ? (
                              <Badge variant="secondary">Прийнято</Badge>
                            ) : invite.revokedAt ? (
                              <Badge variant="destructive">Відкликано</Badge>
                            ) : (
                              <Badge variant="destructive">Прострочено</Badge>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {canManageInvitations && isPendingInvitation(invite) ? (
                              <DropdownMenu>
                                <DropdownMenuTrigger
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-muted"
                                  aria-label={`Дії для запрошення ${invite.email}`}
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem
                                    onClick={() =>
                                      handleResendInvitation(invite.id)
                                    }
                                    className="text-sm"
                                  >
                                    Надіслати повторно
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() =>
                                      handleRevokeInvitation(
                                        invite.id,
                                        invite.email,
                                      )
                                    }
                                    className="text-sm text-destructive"
                                  >
                                    Відкликати
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            ) : null}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </section>
      </main>

      <InviteMemberDialog
        brandId={brandId}
        open={inviteDialogOpen}
        onOpenChange={setInviteDialogOpen}
        disabled={!canManageInvitations}
      />

      <AlertDialog
        open={revokeDialogOpen}
        onOpenChange={setRevokeDialogOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Відкликати запрошення?</AlertDialogTitle>
            <AlertDialogDescription>
              Запрошення для{" "}
              <span className="font-medium">{invitationToRevoke?.email}</span>
              буде скасовано, і посилання в листі перестане діяти.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setInvitationToRevoke(null)}>
              Скасувати
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmRevoke}
              variant="destructive"
              disabled={revokeInvitation.isPending}
            >
              {revokeInvitation.isPending ? "Видаляємо…" : "Відкликати"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
