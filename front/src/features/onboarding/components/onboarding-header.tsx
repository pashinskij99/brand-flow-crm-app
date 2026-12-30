import { Layers } from "lucide-react";

/**
 * Centered BrandFlow logo above the onboarding card.
 */
export function OnboardingHeader() {
  return (
    <div className="flex items-center justify-center gap-2.5">
      <div className="flex size-[34px] items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
        <Layers className="size-5" />
      </div>
      <span className="text-xl font-bold text-foreground">BrandFlow</span>
    </div>
  );
}
