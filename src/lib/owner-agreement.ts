import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

const agreementSchema = z.object({
  version: z.string().trim().min(1),
  text: z.string().trim().min(1),
});
type Agreement = z.infer<typeof agreementSchema>;

export function useOwnerListingAgreement(active = true) {
  const [agreement, setAgreement] = useState<Agreement | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(active);
  const [attempt, setAttempt] = useState(0);

  function retry() {
    setLoading(true);
    setFailed(false);
    setAccepted(false);
    setAgreement(null);
    setAttempt((current) => current + 1);
  }

  useEffect(() => {
    if (!active) return;
    let current = true;
    void supabase.rpc("owner_listing_terms").then(
      ({ data, error }) => {
        if (!current) return;
        const parsed = agreementSchema.safeParse(data);
        setAgreement(!error && parsed.success ? parsed.data : null);
        setFailed(Boolean(error) || (data !== null && !parsed.success));
        setLoading(false);
      },
      () => {
        if (!current) return;
        setFailed(true);
        setLoading(false);
      },
    );
    return () => {
      current = false;
    };
  }, [active, attempt]);

  async function recordAcceptance() {
    if (!active) return;
    if (failed || loading)
      throw new Error(
        "Could not load the current Owner agreement. Retry loading it before submitting.",
      );
    if (!agreement) return;
    if (!accepted) throw new Error("Accept the current Owner agreement before submission.");
    const { error } = await supabase.rpc("accept_owner_listing_terms", {
      version: agreement.version,
    });
    if (error) {
      retry();
      throw new Error("Could not record the agreement. Review the latest wording and try again.");
    }
  }

  return { agreement, loading, failed, accepted, setAccepted, recordAcceptance, retry };
}
