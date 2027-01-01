import { ownerIntakeSteps } from "@/lib/owner-intake";

export function OwnerIntakeProgress({
  step,
  onBack,
}: {
  step: number;
  onBack: (step: number) => void;
}) {
  return (
    <nav aria-label="Listing progress" className="col-span-full border-b pb-4">
      <ol className="grid gap-2 sm:grid-cols-5">
        {ownerIntakeSteps.map((label, index) => (
          <li
            key={label}
            aria-current={index === step ? "step" : undefined}
            className={index === step ? "font-semibold text-primary" : "text-muted-foreground"}
          >
            {index < step ? (
              <button
                type="button"
                className="min-h-8 text-left text-sm underline underline-offset-4"
                onClick={() => onBack(index)}
              >
                {index + 1}. {label}
              </button>
            ) : (
              <span className="block py-1 text-sm">
                {index + 1}. {label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
