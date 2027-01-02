import { useId } from "react";
import { NIMRA_TERMS_PATH, NIMRA_TERMS_VERSION } from "@/lib/nimra-terms";

export function TermsConsent({
  checked,
  onCheckedChange,
  action = "continue",
  assisted = false,
  disabled = false,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  action?: string;
  assisted?: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="rounded-xl border bg-card p-3 sm:p-4">
      <div className="flex items-start gap-3">
        <input
          id={id}
          type="checkbox"
          name="nimra_terms_consent"
          checked={checked}
          required
          disabled={disabled}
          onChange={(event) => onCheckedChange(event.target.checked)}
          className="mt-0.5 size-5 shrink-0 rounded border-primary accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50"
          aria-describedby={id + "-terms"}
        />
        <div className="min-w-0 flex-1 text-sm leading-relaxed">
          <label htmlFor={id} className="cursor-pointer font-medium text-foreground">
            {assisted
              ? "I have explained the applicable terms to the customer and received their explicit consent."
              : "I have read and agree to Nimra Properties' Terms & Conditions for this action."}
          </label>{" "}
          <a
            href={NIMRA_TERMS_PATH}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Read Terms & Conditions (opens in a new tab)"
            className="inline-flex min-h-8 items-center font-semibold text-primary underline underline-offset-4"
          >
            Read Terms & Conditions ↗
          </a>
          <p id={id + "-terms"} className="mt-1 text-xs text-muted-foreground">
            {assisted
              ? "Only check this box after the customer actually agrees. This records your confirmation on their behalf."
              : "Required before you " +
                action +
                ". The accepted version and time are recorded."}{" "}
            Version {NIMRA_TERMS_VERSION}.
          </p>
        </div>
      </div>
    </div>
  );
}
