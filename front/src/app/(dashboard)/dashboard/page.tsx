"use client";

import { useCurrentUser } from "@/features/auth/api/auth.queries";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateKyiv } from "@/features/auth/components/team/team-format";
import { useRouter } from "next/navigation";

const KYIV_DATE_FORMAT = new Intl.DateTimeFormat("uk-UA", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Kyiv",
});

function formatKyivDate(): string {
  return KYIV_DATE_FORMAT.format(new Date());
}

export default function DashboardPage() {
  const { data: user, isPending, error } = useCurrentUser();
  const router = useRouter();

  if (isPending) {
    return (
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="flex h-16 items-center justify-between border-b border-border bg-background px-6">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Головна
          </h1>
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

  if (error) {
    return (
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="flex h-16 items-center justify-between border-b border-border bg-background px-6">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Головна
          </h1>
        </header>
        <main className="flex-1 overflow-y-auto p-6 md:px-6 xl:px-8">
          <Alert variant="destructive">
            <AlertTitle>Не вдалося завантажити дані</AlertTitle>
            <AlertDescription>
              Перевірте з’єднання і спробуйте ще раз.
            </AlertDescription>
          </Alert>
        </main>
      </div>
    );
  }

  const activeBrand = user?.memberships?.[0];

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <header className="flex h-16 items-center justify-between border-b border-border bg-background px-6">
        <div className="flex items-center gap-4">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Головна
          </h1>
          <p className="text-sm text-muted-foreground">{formatKyivDate()}</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="hidden md:flex items-center gap-3 px-2 py-1 rounded-lg border border-muted/50 bg-muted/50">
            <div className="h-8 w-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-sm font-medium">
              {user.email?.[0]?.toUpperCase() ?? "?"}
            </div>
            <div className="flex flex-col">
              <p className="text-sm font-medium text-foreground truncate">
                {user.email}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {activeBrand?.brandName ?? "Бренд не вибрано"}
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-6 md:px-6 xl:px-8">
        <section className="mb-8">
          <Card>
            <CardHeader>
              <CardTitle>Ваш бренд</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">
                  {activeBrand?.brandName ?? "Бренд не вибрано"}
                </p>
                <p className="text-sm text-muted-foreground">
                  Роль: {activeBrand?.role ?? "—"}
                </p>
              </div>
            </CardContent>
          </Card>
        </section>

        <section>
          <Card>
            <CardHeader>
              <CardTitle>Замовлення</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="rounded-lg border bg-card p-6 text-center">
                <p className="text-sm text-muted-foreground">
                  Замовлень ще немає. Створіть перше замовлення, щоб почати роботу.
                </p>
                <Button
                  className="mt-4"
                  disabled={!activeBrand}
                  onClick={() => router.push("/dashboard/orders")}
                >
                  Створити замовлення
                </Button>
              </div>
            </CardContent>
          </Card>
        </section>
      </main>
    </div>
  );
}
