"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useCurrentUser } from "@/features/auth/api/auth.queries";
import { Layers } from "lucide-react";

/**
 * Root entry. Session cookies are /api-scoped and invisible to server
 * components, so the destination is resolved in the browser from
 * /api/auth/me: authenticated users go to the dashboard, everyone
 * else to login. Outages fall back to login rather than trapping the
 * user on a blank page.
 */
export default function Home() {
  const router = useRouter();
  const { data: user, error } = useCurrentUser();
  const redirected = useRef(false);

  useEffect(() => {
    if (redirected.current) return;
    if (user) {
      redirected.current = true;
      router.replace("/dashboard");
    } else if (error) {
      redirected.current = true;
      // Definitive rejection (guest/expired) and outages both land on
      // login; the login page renders and offers retry on outages.
      router.replace("/auth/login");
    }
  }, [user, error, router]);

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
