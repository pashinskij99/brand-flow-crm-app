"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { isAxiosError } from "axios";
import { useCreateBrand } from "@/features/auth/api/auth.queries";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Building2, MailPlus } from "lucide-react";

/** Extracts a safe, user-facing message from a backend error. */
function resolveCreateError(error: unknown): string {
  if (isAxiosError(error)) {
    const status = error.response?.status;
    const data = error.response?.data as { message?: string | string[] } | undefined;
    const message = data?.message;
    const text = Array.isArray(message) ? message[0] : message;

    if (status === 409) {
      return text ?? "Бренд з такою назвою вже існує.";
    }
    if (status === 400 && text) {
      return text;
    }
  }
  return "Не вдалося створити бренд. Спробуйте ще раз.";
}

/**
 * Empty state for authenticated users without brands. Reuses the
 * existing brand creation flow: the primary action navigates to
 * onboarding Step 1, which hosts the shared BrandCreationForm and
 * continues into brand onboarding after creation. Joining an existing
 * brand happens through the invitation link flow.
 */
export function NoBrandEmptyState() {
  const router = useRouter();
  const [brandName, setBrandName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const createBrand = useCreateBrand();

  const onCreate = async () => {
    const name = brandName.trim();
    if (!name) {
      setError("Введіть назву бренду.");
      return;
    }
    setError(null);
    try {
      await createBrand.mutateAsync({ name });
      // Continue brand onboarding (Steps 2–3) after creation.
      router.replace("/onboarding");
    } catch (err) {
      setError(resolveCreateError(err));
    }
  };

  return (
    <div className="flex flex-1 items-center justify-center p-4 sm:p-6">
      <Card className="w-full max-w-[448px]">
        <CardHeader className="items-center text-center">
          <div
            aria-hidden="true"
            className="mx-auto mb-2 flex size-[46px] items-center justify-center rounded-[12px] bg-primary/10 text-primary"
          >
            <Building2 className="size-6" />
          </div>
          <CardTitle className="text-2xl font-semibold text-foreground">
            У вас ще немає бренду
          </CardTitle>
          <CardDescription className="text-sm text-muted-foreground">
            Створіть власний бренд або приєднайтеся до команди за запрошенням.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label
              htmlFor="emptyStateBrandName"
              className="text-[13px] font-medium text-foreground"
            >
              Назва бренду
            </label>
            <input
              id="emptyStateBrandName"
              className="h-[41px] w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50"
              placeholder="Forma Studio"
              autoComplete="organization"
              value={brandName}
              onChange={(event) => setBrandName(event.target.value)}
              disabled={createBrand.isPending}
            />
          </div>

          <Button
            type="button"
            size="lg"
            className="h-11 w-full rounded-lg text-sm"
            onClick={() => void onCreate()}
            disabled={createBrand.isPending}
          >
            {createBrand.isPending ? "Створюємо…" : "Створити бренд"}
          </Button>

          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <MailPlus className="size-4 shrink-0" aria-hidden="true" />
            <span>
              Маєте запрошення? Відкрийте посилання з листа, щоб приєднатися
              до команди.
            </span>
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertTitle>Не вдалося створити бренд</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
