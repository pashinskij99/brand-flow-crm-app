import { OnboardingHeader } from "./onboarding-header";
import { cn } from "cn";

interface OnboardingLayoutProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Three-step onboarding page layout: light neutral background and the
 * centered BrandFlow logo above the card. Progress segments render
 * inside the card (see OnboardingCard's `progress` slot), matching the
 * Figma design.
 */
export function OnboardingLayout({
  children,
  className,
}: OnboardingLayoutProps) {
  return (
    <div
      className={cn(
        "flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4 py-10",
        className,
      )}
    >
      <div className="flex w-full max-w-[552px] flex-col gap-4">
        <OnboardingHeader />
        {children}
      </div>
    </div>
  );
}
