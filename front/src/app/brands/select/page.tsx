"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCurrentUser } from "@/features/auth/api/auth.queries";
import { selectActiveBrand } from "@/features/auth/lib/active-brand";
import { Button } from "@/components/ui/button";
import { Layers } from "lucide-react";
import { withBrandParam } from "@/features/auth/lib/use-active-brand";

/**
 * Minimal accessible brand selector. Shown when a user has several
 * memberships without a valid explicit choice. The selection lives in
 * component state only (no database persistence); every brand-scoped
 * operation still validates membership and role server-side.
 */
export default function BrandSelectPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: user, isPending } = useCurrentUser();
  const [chosen, setChosen] = useState<string | null>(null);
  const redirected = useRef(false);

  // The selector itself never trusts the query parameter as a choice:
  // an invalid or revoked selection must show the chooser again, not
  // silently pass through. Only a valid choice redirects.
  const selection = selectActiveBrand({
    memberships: user?.memberships,
    preferredBrandId: searchParams.get("brand"),
  });

  useEffect(() => {
    if (redirected.current) return;
    // Wait for membership data: loading is never an empty list.
    if (isPending) return;
    // Zero or sole memberships never need this page.
    if (selection.kind === "none") {
      redirected.current = true;
      router.replace("/dashboard");
    } else if (selection.kind === "selected") {
      redirected.current = true;
      router.replace(withBrandParam("/dashboard", selection.membership.brandId));
    }
  }, [selection, isPending, router]);

  const handleChoose = (brandId: string) => {
    setChosen(brandId);
    // The dashboard resolves the active brand through the shared
    // selector; the choice is passed via the query string and consumed
    // by the dashboard header, without persisting anything.
    router.replace(withBrandParam("/dashboard", brandId));
  };

  if (isPending || selection.kind !== "selection-required") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50">
        <div className="flex items-center gap-2.5">
          <div className="flex size-[34px] items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
            <Layers className="size-5" />
          </div>
          <span className="text-xl font-bold text-foreground">BrandFlow</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4">
      <div className="flex items-center gap-2.5 mb-6">
        <div className="flex size-[34px] items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
          <Layers className="size-5" />
        </div>
        <span className="text-xl font-bold text-foreground">BrandFlow</span>
      </div>
      <div className="w-full max-w-[448px] rounded-[14px] border border-border bg-card px-6 py-6 shadow-xs">
        <h1 className="text-2xl font-semibold text-foreground">
          Оберіть бренд
        </h1>
        <p className="mt-1.5 mb-6 text-sm text-muted-foreground">
          У вас кілька брендів. Оберіть один, щоб продовжити.
        </p>
        <div className="flex flex-col gap-3">
          {selection.memberships.map((m) => (
            <Button
              key={m.brandId}
              variant="outline"
              className="h-[52px] w-full justify-between px-4"
              onClick={() => handleChoose(m.brandId)}
              disabled={chosen !== null}
            >
              <span className="font-medium">{m.brandName}</span>
              <span className="text-xs text-muted-foreground capitalize">
                {m.role}
              </span>
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
