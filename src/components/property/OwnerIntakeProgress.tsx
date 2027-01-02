import { Check } from "lucide-react";
import { ownerIntakeSteps } from "@/lib/owner-intake";

export function OwnerIntakeProgress({
  step,
  onBack,
  labels = ownerIntakeSteps,
}: {
  step: number;
  onBack: (step: number) => void;
  labels?: readonly string[];
}) {
  return (
    <nav aria-label="Listing progress" className="col-span-full border-b pb-4">
      <ol
        className="grid"
        style={{ gridTemplateColumns: `repeat(${labels.length}, minmax(0, 1fr))` }}
      >
        {labels.map((label, index) => {
          const completed = index < step;
          const current = index === step;
          const marker = (
            <span
              aria-hidden="true"
              className={`relative z-10 flex size-9 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold transition-colors sm:size-10 ${
                completed
                  ? "border-primary bg-primary text-primary-foreground"
                  : current
                    ? "border-primary bg-card text-primary ring-2 ring-primary/15 ring-offset-2 ring-offset-card"
                    : "border-border bg-muted text-muted-foreground"
              }`}
            >
              {completed ? <Check className="size-5" strokeWidth={2.5} /> : index + 1}
            </span>
          );
          const name = `Step ${index + 1}: ${label}${completed ? ", completed" : current ? ", current" : ", upcoming"}`;
          return (
            <li
              key={label}
              aria-current={current ? "step" : undefined}
              className="relative flex min-w-0 flex-col items-center text-center"
            >
              {index < labels.length - 1 && (
                <span
                  aria-hidden="true"
                  className={`absolute left-1/2 top-[17px] h-0.5 w-full sm:top-[19px] ${completed ? "bg-primary" : "bg-border"}`}
                />
              )}
              {completed ? (
                <button
                  type="button"
                  aria-label={name}
                  title={label}
                  onClick={() => onBack(index)}
                  className="relative z-10 flex min-h-11 w-full flex-col items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {marker}
                  <span
                    aria-hidden="true"
                    className="hidden px-1 text-xs font-medium text-primary underline-offset-4 hover:underline sm:block"
                  >
                    {label}
                  </span>
                </button>
              ) : (
                <div
                  aria-label={name}
                  className="flex min-h-11 w-full flex-col items-center gap-2"
                  role="group"
                >
                  {marker}
                  <span
                    aria-hidden="true"
                    className={`hidden px-1 text-xs sm:block ${current ? "font-semibold text-primary" : "text-muted-foreground"}`}
                  >
                    {label}
                  </span>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-center text-xs font-medium text-primary sm:hidden">
        Step {step + 1} of {labels.length} <span aria-hidden="true">·</span> {labels[step]}
      </p>
      <p className="sr-only sm:not-sr-only sm:mt-3 sm:text-center sm:text-xs sm:text-muted-foreground">
        Step {step + 1} of {labels.length}
      </p>
    </nav>
  );
}
