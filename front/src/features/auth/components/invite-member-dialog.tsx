"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { Dialog } from "@/components/ui/dialog";
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { useCreateInvitation } from "@/features/auth/hooks/use-team-members";

const InviteMemberSchema = z.object({
  email: z.string().email("Invalid email address").trim().toLowerCase(),
  role: z.enum(["MANAGER", "MEMBER"]),
});

type InviteMemberFormValues = z.infer<typeof InviteMemberSchema>;

interface InviteMemberDialogProps {
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  disabled?: boolean;
}

export function InviteMemberDialog({
  brandId,
  open,
  onOpenChange,
  disabled,
}: InviteMemberDialogProps) {
  const createInvitation = useCreateInvitation(brandId);

  const [dialogOpen, setDialogOpen] = useState(open);

  const form = useForm<InviteMemberFormValues>({
    resolver: zodResolver(InviteMemberSchema),
    defaultValues: {
      email: "",
      role: "MEMBER",
    },
  });

  const role = form.watch("role");

  const handleSubmit = async (data: InviteMemberFormValues) => {
    try {
      await createInvitation.mutateAsync(data);
      toast.success("Invitation sent successfully");
      form.reset();
      setDialogOpen(false);
      onOpenChange(false);
    } catch (err) {
      const message =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { message?: string } } }).response
              ?.data?.message
          : "Failed to send invitation";
      toast.error(message);
    }
  };

  // Sync dialog open state with the controlled `open` prop
  if (open !== dialogOpen) {
    setDialogOpen(open);
  }

  return (
    <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite Member</DialogTitle>
          <DialogDescription>
            Invite a new member to join your brand team.
          </DialogDescription>
        </DialogHeader>
        <Separator />
        <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email address</Label>
            <Input
              id="email"
              type="email"
              placeholder="name@company.com"
              autoComplete="email"
              required
              disabled={disabled}
              {...form.register("email")}
            />
            {form.formState.errors.email && (
              <p className="text-sm text-destructive">
                {form.formState.errors.email.message}
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="role">Role</Label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant={role === "MANAGER" ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  form.setValue("role", "MANAGER");
                }}
                disabled={disabled}
              >
                Manager
              </Button>
              <Button
                variant={role === "MEMBER" ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  form.setValue("role", "MEMBER");
                }}
                disabled={disabled}
              >
                Member
              </Button>
            </div>
            <input
              type="hidden"
              {...form.register("role")}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setDialogOpen(false);
                onOpenChange(false);
              }}
              disabled={disabled || createInvitation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                disabled ||
                createInvitation.isPending ||
                !form.formState.isValid
              }
            >
              {createInvitation.isPending ? "Sending..." : "Send Invitation"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
