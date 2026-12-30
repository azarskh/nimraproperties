import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

const agreementSchema = z.object({ version: z.string(), text: z.string() });

export function useOwnerListingAgreement(active = true) {
  const [agreement, setAgreement] = useState<z.infer<typeof agreementSchema> | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(active);

  useEffect(() => {
    if (!active) return;
    let current = true;
    void supabase.rpc("owner_listing_terms").then(({ data, error }) => {
      if (!current) return;
      const parsed = agreementSchema.safeParse(data);
      setAgreement(parsed.success ? parsed.data : null);
      setFailed(Boolean(error) || (data !== null && !parsed.success));
      setLoading(false);
    });
    return () => {
      current = false;
    };
  }, [active]);

  async function recordAcceptance() {
    if (!active) return;
    if (failed || loading)
      throw new Error("Could not load the current Owner agreement. Refresh before submitting.");
    if (!agreement) return;
    if (!accepted) throw new Error("Accept the current Owner agreement before submission.");
    const { error } = await supabase.rpc("accept_owner_listing_terms", {
      version: agreement.version,
    });
    if (error)
      throw new Error("Could not record the agreement. Refresh and review the latest wording.");
  }

  return { agreement, loading, failed, accepted, setAccepted, recordAcceptance };
}
