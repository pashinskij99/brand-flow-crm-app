import { LoginForm } from "@/features/auth/components/login-form";
import { Layers } from "lucide-react";

export default function LoginPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-10">
      <div className="flex w-full max-w-[448px] flex-col gap-4">
        <div className="flex items-center justify-center gap-2.5">
          <div className="flex size-[34px] items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
            <Layers className="size-5" />
          </div>
          <span className="text-xl font-bold text-foreground">BrandFlow</span>
        </div>
        <div className="rounded-[14px] border border-border bg-card px-[29px] py-[29px] shadow-xs">
          <h1 className="text-2xl font-semibold text-foreground">
            Вхід у BrandFlow
          </h1>
          <p className="mt-1.5 mb-6 text-sm text-muted-foreground">
            Увійдіть у робочий простір бренду.
          </p>
          <LoginForm />
        </div>
      </div>
    </div>
  );
}
