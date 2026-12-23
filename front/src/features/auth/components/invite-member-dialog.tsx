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
  email: z.string().email("Некоректна електронна пошта").trim().toLowerCase(),
  role: z.enum(["MANAGER", "MEMBER"]),
});

type InviteMemberFormValues = z.infer<typeof InviteMemberSchema>;

const ROLE_OPTIONS = [
  { value: "MANAGER", label: "Менеджер" },
  { value: "MEMBER", label: "Учасник" },
] as const;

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

  const [submitError, setSubmitError] = useState<string | null>(null);
  const form = useForm<InviteMemberFormValues>({
    resolver: zodResolver(InviteMemberSchema),
    defaultValues: {
      email: "",
      role: "MEMBER",
    },
  });

  const role = form.watch("role");

  const handleSubmit = async (data: InviteMemberFormValues) => {
    setSubmitError(null);
    try {
      await createInvitation.mutateAsync(data);
      toast.success("Запрошення створено");
      form.reset();
      onOpenChange(false);
    } catch (err) {
      // Keep form values on failure; show an inline localized error.
      const message =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { message?: string } } }).response
              ?.data?.message ?? "Не вдалося надіслати запрошення. Спробуйте ще раз."
          : "Не вдалося надіслати запрошення. Спробуйте ще раз.";
      setSubmitError(message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Запросити до команди</DialogTitle>
          <DialogDescription>
            Вкажіть електронну пошту та роль нової людини.
          </DialogDescription>
        </DialogHeader>
        <Separator />
        <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Електронна пошта</Label>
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
              <p role="alert" className="text-sm text-destructive">
                {form.formState.errors.email.message}
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="role">Роль</Label>
            <div
              role="radiogroup"
              aria-labelledby="role"
              className="grid grid-cols-2 gap-2"
            >
              {ROLE_OPTIONS.map((option) => (
                <Button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={role === option.value}
                  variant={role === option.value ? "default" : "outline"}
                  size="sm"
                  onClick={() => {
                    form.setValue("role", option.value);
                  }}
                  disabled={disabled}
                >
                  {option.label}
                </Button>
              ))}
            </div>
            <input type="hidden" {...form.register("role")} />
          </div>
          {submitError && (
            <p role="alert" className="text-sm text-destructive">
              {submitError}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={disabled || createInvitation.isPending}
            >
              Скасувати
            </Button>
            <Button
              type="submit"
              disabled={
                disabled || createInvitation.isPending || !form.formState.isValid
              }
            >
              {createInvitation.isPending
                ? "Надсилаємо…"
                : "Надіслати запрошення"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
