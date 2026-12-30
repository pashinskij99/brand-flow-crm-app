"use client";

import { AuthShell } from "@/features/auth/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";

export default function RegisterSuccessPage() {
  return (
    <AuthShell
      title="Перевірте пошту"
      description="Ми надіслали листа для підтвердження вашої адреси"
    >
      <div className="space-y-6">
        <div className="space-y-3 rounded-lg border border-border bg-card p-4">
          <h2 className="text-sm font-semibold text-foreground">
            Що робити далі
          </h2>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc list-inside">
            <li>
              Відкрийте свою поштову скриньку і знайдіть листа від BrandFlow.
            </li>
            <li>Натисніть посилання підтвердження в листі.</li>
            <li>Якщо листа немає, перевірте папку «Спам».</li>
            <li>Після підтвердження увійдіть у свій обліковий запис.</li>
          </ul>
        </div>

        <Alert>
          <AlertTitle>Важливо</AlertTitle>
          <AlertDescription>
            Обліковий запис створено, але ви не зможете увійти, поки не
            підтвердите адресу електронної пошти.
          </AlertDescription>
        </Alert>

        <Button
          className="w-full"
          onClick={() => (window.location.href = "/auth/login")}
        >
          Перейти до входу
        </Button>
      </div>
    </AuthShell>
  );
}
