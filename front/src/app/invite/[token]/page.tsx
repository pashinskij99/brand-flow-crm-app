"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useInvitationPreview } from "@/features/auth/hooks/use-invitation-preview";
import { useInvitationAccept } from "@/features/auth/hooks/use-invitation-accept";
import { useInvitationRegister } from "@/features/auth/hooks/use-invitation-register";
import { useCsrfToken, useLogout } from "@/features/auth/api/auth.queries";
import { LoginForm } from "@/features/auth/components/login-form";
// import { toast } from "@/components/ui/sonner";
import { toast } from "sonner";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertCircle, CheckCircle, Loader2, Mail, User } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { InvitePreviewEmailMismatch } from "@/features/auth/types/auth.types";

const RegisterInvitationSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required"),
  lastName: z.string().trim().min(1, "Last name is required"),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters")
    .regex(/(?=.*[a-z])/, "Password must include at least one lowercase letter")
    .regex(/(?=.*[A-Z])/, "Password must include at least one uppercase letter")
    .regex(/(?=.*\d)/, "Password must include at least one digit")
    .regex(
      /(?=.*[!@#$%^&*(),.?":{}|<>])/,
      "Password must include at least one special character",
    ),
});

type RegisterInvitationFormValues = z.infer<typeof RegisterInvitationSchema>;

export default function InvitePage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const previewMutation = useInvitationPreview();
  const acceptMutation = useInvitationAccept();
  const registerMutation = useInvitationRegister();
  const logout = useLogout();
  const csrf = useCsrfToken();
  const { mutate: loadPreview, data: preview } = previewMutation;
  const [isRegistering, setIsRegistering] = useState(false);
  const [isAccepting, setIsAccepting] = useState(false);

  const registerForm = useForm<RegisterInvitationFormValues>({
    resolver: zodResolver(RegisterInvitationSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      password: "",
    },
  });

  useEffect(() => {
    if (token && csrf.isSuccess) loadPreview(token);
  }, [token, csrf.isSuccess, loadPreview]);

  const handleAccept = async () => {
    if (!token) return;
    setIsAccepting(true);
    try {
      await acceptMutation.mutateAsync(token);
      toast.success("Successfully joined the team!");
      router.replace("/dashboard");
    } catch {
      toast.error("Failed to accept invitation");
      // Refetch preview to get updated state
      if (token) {
        previewMutation.mutate(token);
      }
    } finally {
      setIsAccepting(false);
    }
  };

  const handleRegister = async (data: RegisterInvitationFormValues) => {
    setIsRegistering(true);
    try {
      await registerMutation.mutateAsync({
        token,
        firstName: data.firstName,
        lastName: data.lastName,
        password: data.password,
      });
      toast.success("Successfully joined the team!");
      router.replace("/dashboard");
    } catch {
      toast.error("Registration failed");
      if (token) {
        previewMutation.mutate(token);
      }
    } finally {
      setIsRegistering(false);
    }
  };

  if (csrf.isPending || (csrf.isSuccess && (previewMutation.isIdle || previewMutation.isPending))) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4">
        <div className="w-full max-w-md">
          <Card>
            <CardContent className="p-8 text-center">
              <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
              <p className="mt-4 text-sm text-muted-foreground">
                Loading invitation...
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  if (!preview) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4">
        <div className="w-full max-w-md">
          <Card>
            <CardContent className="p-8 text-center">
              <AlertCircle className="mx-auto h-6 w-6 text-destructive" />
              <CardTitle className="mb-2">Unable to load invitation</CardTitle>
              <CardDescription>
                Please try again.
              </CardDescription>
              <CardFooter>
                <Button onClick={() => csrf.isError ? void csrf.refetch() : loadPreview(token)}>
                  Retry
                </Button>
              </CardFooter>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const {
    state,
    email,
    brandName,
    role,
  } = preview;
  const authenticatedEmail = (preview as InvitePreviewEmailMismatch).authenticatedEmail;

  const renderExpired = () => (
    <Card>
      <CardContent className="p-8 text-center">
        <AlertCircle className="mx-auto h-6 w-6 text-destructive" />
        <CardTitle className="mb-2">Invitation Expired</CardTitle>
        <CardDescription>
          This invitation has expired. Please contact the brand owner to request
          a new invitation.
        </CardDescription>
        <CardFooter>
          <Button>
            <a href="/auth/login">Go to login</a>
          </Button>
        </CardFooter>
      </CardContent>
    </Card>
  );

  const renderRevoked = () => (
    <Card>
      <CardContent className="p-8 text-center">
        <AlertCircle className="mx-auto h-6 w-6 text-destructive" />
        <CardTitle className="mb-2">Invitation Revoked</CardTitle>
        <CardDescription>
          This invitation has been cancelled by the brand owner.
        </CardDescription>
        <CardFooter>
          <Button>
            <a href="/auth/login">Go to login</a>
          </Button>
        </CardFooter>
      </CardContent>
    </Card>
  );

  const renderAlreadyAccepted = () => (
    <Card>
      <CardContent className="p-8 text-center">
        <CheckCircle className="mx-auto h-6 w-6 text-muted-foreground" />
        <CardTitle className="mb-2">Invitation Already Used</CardTitle>
        <CardDescription>
          This invitation has already been accepted.
        </CardDescription>
        <CardFooter>
          <Button>
            <a href="/auth/login">Go to login</a>
          </Button>
        </CardFooter>
      </CardContent>
    </Card>
  );

  const renderSeatLimitReached = () => (
    <Card>
      <CardContent className="p-8 text-center">
        <AlertCircle className="mx-auto h-6 w-6 text-destructive" />
        <CardTitle className="mb-2">Seat Limit Reached</CardTitle>
        <CardDescription>
          The brand has reached its subscription seat limit. Please contact the
          brand owner to free a seat or upgrade the plan.
        </CardDescription>
        <CardFooter>
          <Button variant="outline">
            <a href="/auth/login">Go to login</a>
          </Button>
        </CardFooter>
      </CardContent>
    </Card>
  );

  const renderInvalid = () => (
    <Card>
      <CardContent className="p-8 text-center">
        <AlertCircle className="mx-auto h-6 w-6 text-destructive" />
        <CardTitle className="mb-2">Invalid Invitation</CardTitle>
        <CardDescription>This invitation link is invalid.</CardDescription>
        <CardFooter>
          <Button>
            <a href="/auth/login">Go to login</a>
          </Button>
        </CardFooter>
      </CardContent>
    </Card>
  );

  const renderRegisterRequired = () => (
    <Card>
      <CardContent className="p-8">
        <CardHeader>
          <CardTitle className="text-2xl font-bold text-foreground">
            Create Your Account
          </CardTitle>
          <CardDescription>
            Join <strong>{brandName}</strong> as a {role}. Please create your
            account to accept this invitation.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <form
            onSubmit={registerForm.handleSubmit(handleRegister)}
            noValidate
            className="space-y-6"
          >
            <div className="space-y-2">
              <Label htmlFor="firstName">First name</Label>
              <Input
                id="firstName"
                placeholder="John"
                autoComplete="given-name"
                required
                {...registerForm.register("firstName")}
              />
              {registerForm.formState.errors.firstName && (
                <p className="text-sm text-destructive">
                  {registerForm.formState.errors.firstName.message}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="lastName">Last name</Label>
              <Input
                id="lastName"
                placeholder="Doe"
                autoComplete="family-name"
                required
                {...registerForm.register("lastName")}
              />
              {registerForm.formState.errors.lastName && (
                <p className="text-sm text-destructive">
                  {registerForm.formState.errors.lastName.message}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email address</Label>
              <Input
                id="email"
                type="email"
                value={email ?? ""}
                readOnly
                className="w-full rounded-md border border-input bg-muted px-3 py-2 text-sm"
              />
              <p className="text-xs text-muted-foreground">
                Your email is pre-filled from the invitation.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                autoComplete="new-password"
                required
                {...registerForm.register("password")}
              />
              {registerForm.formState.errors.password && (
                <p className="text-sm text-destructive">
                  {registerForm.formState.errors.password.message}
                </p>
              )}
            </div>
            <Button type="submit" className="w-full" disabled={isRegistering}>
              {isRegistering
                ? "Creating account..."
                : "Create account & join team"}
            </Button>
          </form>
        </CardContent>
      </CardContent>
    </Card>
  );

  const renderLoginRequired = () => (
    <Card>
      <CardContent className="p-8">
        <CardHeader>
          <CardTitle className="text-2xl font-bold text-foreground">
            Sign In to Accept Invitation
          </CardTitle>
          <CardDescription>
            You need to sign in to accept this invitation for{" "}
            <strong>{brandName}</strong>.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <LoginForm onAuthenticated={() => loadPreview(token)} />
        </CardContent>
      </CardContent>
    </Card>
  );

  const renderEmailMismatch = () => (
    <Card>
      <CardContent className="p-8 text-center">
        <AlertCircle className="mx-auto h-6 w-6 text-destructive" />
        <CardTitle className="mb-2">Account Mismatch</CardTitle>
        <CardDescription>
          This invitation is for <strong>{email}</strong>, but you are signed in
          as <strong>{authenticatedEmail}</strong>. Please sign out and sign in
          with the correct account.
        </CardDescription>
        <CardFooter>
          <Button
            variant="outline"
            disabled={logout.isPending}
            onClick={() => logout.mutate(undefined, {
              onSuccess: () => loadPreview(token),
              onError: () => toast.error("Sign out failed"),
            })}
          >
            Sign out
          </Button>
        </CardFooter>
      </CardContent>
    </Card>
  );

  const renderAccountVerificationRequired = () => (
    <Card>
      <CardContent className="p-8 text-center">
        <AlertCircle className="mx-auto h-6 w-6 text-destructive" />
        <CardTitle className="mb-2">Account Verification Required</CardTitle>
        <CardDescription>
          Your account needs to be verified before you can accept this
          invitation. Please verify your email first.
        </CardDescription>
        <CardFooter>
          <Button>
            <a href="/auth/login">Go to login</a>
          </Button>
        </CardFooter>
      </CardContent>
    </Card>
  );

  const renderReadyToAccept = () => (
    <Card>
      <CardContent className="p-8">
        <CardHeader>
          <CardTitle className="text-2xl font-bold text-foreground">
            Join {brandName}
          </CardTitle>
          <CardDescription>
            You have been invited to join <strong>{brandName}</strong> as a{" "}
            <strong>{role}</strong>.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <User className="h-4 w-4" />
            <span>{email}</span>
          </div>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <Mail className="h-4 w-4" />
            <span>{brandName}</span>
          </div>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <span className="capitalize">{role}</span>
          </div>
          <Button
            type="button"
            onClick={handleAccept}
            className="w-full"
            disabled={isAccepting}
          >
            {isAccepting ? "Joining team..." : "Join Team"}
          </Button>
        </CardContent>
      </CardContent>
    </Card>
  );

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4">
      <div className="w-full max-w-md">
        {state === "INVALID" && renderInvalid()}
        {state === "EXPIRED" && renderExpired()}
        {state === "REVOKED" && renderRevoked()}
        {state === "ALREADY_ACCEPTED" && renderAlreadyAccepted()}
        {state === "SEAT_LIMIT_REACHED" && renderSeatLimitReached()}
        {state === "REGISTER_REQUIRED" && renderRegisterRequired()}
        {state === "LOGIN_REQUIRED" && renderLoginRequired()}
        {state === "EMAIL_MISMATCH" && renderEmailMismatch()}
        {state === "ACCOUNT_VERIFICATION_REQUIRED" &&
          renderAccountVerificationRequired()}
        {state === "READY_TO_ACCEPT" && renderReadyToAccept()}
      </div>
    </div>
  );
}
