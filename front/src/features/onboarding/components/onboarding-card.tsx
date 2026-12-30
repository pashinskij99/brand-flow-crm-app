import { useId } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { cn } from "cn";

interface OnboardingCardProps {
  title: string;
  description?: string;
  /** Step content; optional while individual step forms are pending. */
  children?: React.ReactNode;
  /** Optional progress block rendered inside the card header area. */
  progress?: React.ReactNode;
  className?: string;
  /** When true, the step heading is focusable so the page can move
   *  focus to it on actual step changes (never on ordinary refetch). */
  focusHeading?: boolean;
}

/**
 * White onboarding card with subtle border and rounded corners,
 * consistent spacing and typography. Reuses the shadcn Card
 * primitives and design tokens. The heading gets a generated id and,
 * when focusHeading is set, tabIndex={-1} so screen readers announce
 * the new step after a real step transition.
 */
export function OnboardingCard({
  title,
  description,
  children,
  progress,
  className,
  focusHeading = false,
}: OnboardingCardProps) {
  const headingId = useId();

  return (
    <Card className={cn("w-full", className)}>
      <CardHeader className="gap-4">
        {progress}
        <div className="space-y-1.5">
          <CardTitle
            id={headingId}
            // Focus target for step changes only; not in tab order.
            tabIndex={focusHeading ? -1 : undefined}
            data-onboarding-step-heading={focusHeading ? "" : undefined}
            className="text-2xl font-semibold text-foreground"
          >
            {title}
          </CardTitle>
          {description && (
            <CardDescription className="text-sm text-muted-foreground">
              {description}
            </CardDescription>
          )}
        </div>
      </CardHeader>
      <CardContent>{children ?? null}</CardContent>
    </Card>
  );
}
