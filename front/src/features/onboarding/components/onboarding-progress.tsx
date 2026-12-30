import { cn } from "cn";

export const ONBOARDING_TOTAL_STEPS = 3;

const STEP_LABELS = ["Крок 1 із 3", "Крок 2 із 3", "Крок 3 із 3"] as const;

interface OnboardingProgressProps {
  /** Current step, 1-based (1..3). */
  currentStep: number;
  className?: string;
}

/**
 * Three separate progress segments with Ukrainian step labels.
 * Completed segments are filled with the primary (green) color;
 * the active segment is partially emphasized; upcoming segments
 * stay muted. Exposed to assistive tech as a progressbar with an
 * accessible name and current value.
 */
export function OnboardingProgress({
  currentStep,
  className,
}: OnboardingProgressProps) {
  const clamped = Math.min(
    Math.max(currentStep, 1),
    ONBOARDING_TOTAL_STEPS,
  );

  return (
    <div
      className={cn("flex flex-col gap-2", className)}
      role="progressbar"
      aria-label={`Прогрес онбордингу: ${STEP_LABELS[clamped - 1]}`}
      aria-valuemin={1}
      aria-valuemax={ONBOARDING_TOTAL_STEPS}
      aria-valuenow={clamped}
      aria-valuetext={STEP_LABELS[clamped - 1]}
    >
      <div className="flex gap-2" aria-hidden="true">
        {Array.from({ length: ONBOARDING_TOTAL_STEPS }, (_, index) => {
          const stepNumber = index + 1;
          const isCompleted = stepNumber < clamped;
          const isActive = stepNumber === clamped;

          return (
            <div
              key={stepNumber}
              className={cn(
                "h-1.5 flex-1 rounded-full transition-colors",
                isCompleted && "bg-primary",
                isActive && "bg-primary",
                !isCompleted && !isActive && "bg-muted",
              )}
            />
          );
        })}
      </div>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {STEP_LABELS[clamped - 1]}
      </p>
    </div>
  );
}
