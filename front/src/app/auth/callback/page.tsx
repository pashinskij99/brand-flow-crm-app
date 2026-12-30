"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useCurrentUser } from "@/features/auth/api/auth.queries";
import { resolvePostAuthDestination } from "@/features/auth/lib/post-auth-redirect";
import { Layers } from "lucide-react";

export default function AuthCallbackPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: user, isPending, error } = useCurrentUser();
  const redirected = useRef(false);

  useEffect(() => {
    if (redirected.current) return;

    if (user) {
      redirected.current = true;
      // Resolve the post-auth destination from backend onboarding state.
      // The profile query is already cached, so only onboarding status
      // is fetched here. The ref keeps the loading UI rendered until
      // the navigation happens.
      resolvePostAuthDestination(queryClient)
        .then((destination) => router.replace(destination))
        .catch(() => router.replace("/auth/login?error=google_auth_failed"));
    } else if (error) {
      redirected.current = true;
      router.replace("/auth/login?error=google_auth_failed");
    }
  }, [user, error, router, queryClient]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-10">
      <div className="flex flex-col items-center gap-4">
        <div className="flex items-center justify-center gap-2.5">
          <div className="flex size-[34px] items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
            <Layers className="size-5" />
          </div>
          <span className="text-xl font-bold text-foreground">BrandFlow</span>
        </div>
        {isPending || !error ? (
          <p className="text-sm text-muted-foreground">
            Завершуємо вхід через Google…
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Не вдалося завершити вхід. Перенаправляємо на сторінку входу…
          </p>
        )}
      </div>
    </div>
  );
}
