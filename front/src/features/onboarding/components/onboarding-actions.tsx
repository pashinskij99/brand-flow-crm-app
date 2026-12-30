import { Button } from "@/components/ui/button";
import { cn } from "cn";

interface OnboardingActionProps {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  pending?: boolean;
  /** Text shown while pending; defaults to “Обробляємо…”. */
  pendingLabel?: string;
}

interface OnboardingActionsProps {
  /** Primary (green) action; rendered first on desktop, full width on mobile. */
  primary: OnboardingActionProps & {
    /** “submit” inside a form triggers its onSubmit; default “button”. */
    type?: "submit" | "button";
  };
  /** Optional outlined secondary action (e.g. skip); always type="button". */
  secondary?: OnboardingActionProps;
  className?: string;
}

/**
 * Onboarding action row: green primary button and outlined secondary
 * button. Stacks full-width on mobile, side by side from sm up. The
 * secondary is always type="button" so it can never submit a form.
 */
export function OnboardingActions({
  primary,
  secondary,
  className,
}: OnboardingActionsProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:justify-end",
        className,
      )}
    >
      {secondary && (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-11 w-full rounded-lg text-sm sm:w-auto"
          onClick={secondary.onClick}
          disabled={secondary.disabled || secondary.pending}
        >
          {secondary.pending
            ? (secondary.pendingLabel ?? "Обробляємо…")
            : secondary.label}
        </Button>
      )}
      <Button
        type={primary.type ?? "button"}
        size="lg"
        className="h-11 w-full rounded-lg text-sm sm:w-auto"
        onClick={primary.onClick}
        disabled={primary.disabled || primary.pending}
      >
        {primary.pending
          ? (primary.pendingLabel ?? "Обробляємо…")
          : primary.label}
      </Button>
    </div>
  );
}
