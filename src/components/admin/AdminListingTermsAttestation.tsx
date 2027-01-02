import { useState } from "react";
import { TermsConsent } from "@/components/TermsConsent";
import { NIMRA_TERMS_VERSION } from "@/lib/nimra-terms";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
export function AdminListingTermsAttestation({
  property,
  onRecorded,
}: {
  property: string;
  onRecorded: () => void;
}) {
  const [checked, setChecked] = useState(false);
  const [source, setSource] = useState("phone");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function save() {
    if (!checked || busy) return;
    setBusy(true);
    setNotice("");
    try {
      const { error } = await supabase.rpc("admin_attest_property_terms", {
        property,
        terms_version: NIMRA_TERMS_VERSION,
        accepted_terms: checked,
        source,
      });
      if (error) throw error;
      setNotice(
        "Explicit Owner consent and permission to publish the current draft recorded. You can review and publish it now.",
      );
      setChecked(false);
      window.dispatchEvent(new Event("nimra-listing-terms-updated"));
      onRecorded();
    } catch {
      setNotice("Could not record consent. Confirm the details and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="mt-4 rounded-xl border bg-card p-4">
      <summary className="cursor-pointer font-semibold text-primary">
        Record Owner consent received by phone or WhatsApp
      </summary>
      <div className="mt-3 space-y-3 text-sm">
        <p>
          Use this only after the Owner has actually agreed to the current Terms &amp; Conditions
          and explicitly authorised publication of the saved details. If corrections were requested,
          confirm the Owner agreed they are resolved. Your confirmation is recorded; this does not
          automatically publish the property.
        </p>
        <label className="block">
          How did the Owner agree?
          <select
            className="mt-1 block w-full rounded-md border bg-background p-2"
            value={source}
            onChange={(e) => {
              setSource(e.target.value);
              setChecked(false);
            }}
          >
            <option value="phone">Phone call</option>
            <option value="whatsapp">WhatsApp</option>
          </select>
        </label>
        <TermsConsent checked={checked} onCheckedChange={setChecked} assisted disabled={busy} />
        <Button
          type="button"
          variant="outline"
          disabled={!checked || busy}
          onClick={() => void save()}
        >
          Record consent and permission to publish
        </Button>
        {notice && <p role="status">{notice}</p>}
      </div>
    </details>
  );
}
