import { customerRoleFor } from "@/lib/customer-access";
import { CustomerPortalActivation } from "@/components/auth/CustomerPortalSwitch";
import { VisitAccountForm } from "@/components/auth/VisitAccountForm";
import { TermsConsent } from "@/components/TermsConsent";
import { NIMRA_TERMS_VERSION } from "@/lib/nimra-terms";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { visualPreview } from "@/lib/visual-preview";
import { Button } from "@/components/ui/button";
import {
  GuidedVisitSlotPicker,
  GuidedVisitReceipt,
  receiptSchema,
  type GuidedChoice,
  type GuidedSelection,
  type VisitReceipt,
} from "./GuidedVisitSlotPicker";

export function ConciergeVisitForm({
  requirement,
  collection,
  token,
  secret,
  ids,
  onSaved,
  assisted = false,
}: {
  requirement: string;
  collection?: string;
  token?: string | null;
  secret?: string | null;
  ids: string[];
  onSaved: () => void;
  assisted?: boolean;
}) {
  const [account, setAccount] = useState<"loading" | "buyer" | "guest" | "other" | "error">("loading");
  const [authRefresh, setAuthRefresh] = useState(0);
  useEffect(() => {
    if (assisted || visualPreview) return;
    let active = true;
    void (async () => {
      const session = await supabase.auth.getSession();
      if (session.error) { if(active) setAccount("error"); return; }
      if (!session.data.session) { if(active) setAccount("guest"); return; }
      const kind = await customerRoleFor("buyer");
      if (active) setAccount(kind.error ? "error" : kind.data === "buyer" ? "buyer" : "other");
    })().catch(() => { if(active) setAccount("error"); });
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" && active) {
        setAccount("guest");
      }
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, [assisted, authRefresh]);
  const [choices, setChoices] = useState<GuidedChoice[]>([]);
  const [selections, setSelections] = useState<GuidedSelection[]>([]);
  const [receipt, setReceipt] = useState<VisitReceipt>();
  const [busy, setBusy] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  useEffect(() => { if (!assisted && account !== "buyer") setTermsAccepted(false); }, [account, assisted]);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const last = useRef<{ key: string; fingerprint: string } | null>(null);
  const key = ids.join(",");
  useEffect(() => {
    if (!key) return;
    let active = true;
    const wanted = key.split(",");
    void supabase
      .from("properties")
      .select("id,title,locality")
      .in("id", wanted)
      .then(({ data }) => {
        if (active)
          setChoices(
            wanted.map(
              (id, index) =>
                data?.find((p) => p.id === id) ?? { id, title: "Property " + (index + 1) },
            ),
          );
      });
    setSelections((prev) => prev.filter((item) => wanted.includes(item.property_id)));
    return () => {
      active = false;
    };
  }, [key]);
  const ready =
    ids.length > 0 &&
    ids.length <= 3 &&
    ids.every((id) => selections.some((sel) => sel.property_id === id && sel.date && sel.time));
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || visualPreview || !ready || !termsAccepted || (!assisted && account !== "buyer")) return;
    const values = new FormData(event.currentTarget);
    const ordered = ids.map((id) => selections.find((sel) => sel.property_id === id)!);
    const fingerprint = JSON.stringify(ordered);
    if (last.current?.fingerprint !== fingerprint)
      last.current = { key: crypto.randomUUID(), fingerprint };
    setBusy(true);
    setError("");
    try {
      const result = await supabase.rpc("submit_concierge_visit_slots_with_terms", {
        terms_version: NIMRA_TERMS_VERSION,
        accepted_terms: termsAccepted,
        assisted,
        requirement,
        collection: collection ?? null,
        token: token ?? null,
        access_secret: secret ?? null,
        selections: ordered,
        request_key: last.current.key,
        contact_confirmed: values.has("contact"),
      });
      const parsed = receiptSchema.safeParse(result.data);
      if (!result.error && parsed.success) {
        setReceipt(parsed.data);
      } else {
        setError(
          result.error?.message.includes("slot is no longer available")
            ? "One selected time is no longer available. Choose another time."
            : result.error?.message.includes("matching contact")
              ? "Sign in using the contact details for this request, or ask Nimra to help link it."
              : "Could not save this visit request. Check your selections and try again.",
        );
        setRefresh((i) => i + 1);
      }
    } catch {
      setError("Connection interrupted. Try again to check or save the same request.");
    } finally {
      setBusy(false);
    }
  }
  if (!assisted && !visualPreview && account !== "buyer") return <section className="space-y-3 rounded-xl border bg-card p-4">
    <h2 className="font-semibold text-primary">Schedule your selected visits</h2>
    {account === "guest" && <VisitAccountForm onAuthenticated={() => setAuthRefresh((n) => n+1)} />}
    {account === "loading" && <p role="status">Checking your account…</p>}
    {account === "other" && <><CustomerPortalActivation role="buyer" onActivated={()=>setAuthRefresh(n=>n+1)} /><p role="status">A Seeker profile is needed to schedule these visits.</p></>}
    {account === "error" && <Button variant="outline" onClick={() => setAuthRefresh((n) => n+1)}>Retry account check</Button>}
  </section>;
  if (receipt) return <GuidedVisitReceipt receipts={receipt} onDone={onSaved} />;
  return (
    <form
      className="space-y-4 rounded-xl border bg-card p-4 sm:p-5"
      onSubmit={(event) => void submit(event)}
    >
      <h2 className="font-semibold text-primary">Request free guided visits</h2>
      <p className="text-sm text-muted-foreground">
        Choose an available 30-minute time for each selected property.
      </p>
      <GuidedVisitSlotPicker
        key={key + "-" + refresh}
        choices={
          choices.length ? choices : ids.map((id, i) => ({ id, title: "Property " + (i + 1) }))
        }
        selections={selections}
        onChange={(next) => {
          setSelections(next);
          setTermsAccepted(false);
        }}
        disabled={busy}
      />
      <label className="flex items-start gap-2 text-sm">
        <input className="mt-1" type="checkbox" name="contact" required />
        Use the contact details for this requirement to arrange the visit.
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <TermsConsent
        checked={termsAccepted}
        onCheckedChange={setTermsAccepted}
        action="request a guided visit"
        assisted={assisted}
        disabled={busy}
      />
      <Button disabled={busy || visualPreview || !ready || !termsAccepted}>
        {busy ? "Sending…" : "Send visit request"}
      </Button>
    </form>
  );
}
