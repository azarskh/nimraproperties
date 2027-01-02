import { customerRoleFor } from "@/lib/customer-access";
import { CustomerPortalActivation } from "@/components/auth/CustomerPortalSwitch";
import { VisitAccountForm } from "@/components/auth/VisitAccountForm";
import { TermsConsent } from "@/components/TermsConsent";
import { NIMRA_TERMS_VERSION } from "@/lib/nimra-terms";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { CalendarCheck } from "lucide-react";
import {
  GuidedVisitSlotPicker,
  GuidedVisitReceipt,
  receiptSchema,
  type GuidedSelection,
  type VisitReceipt,
} from "@/components/concierge/GuidedVisitSlotPicker";
import { supabase } from "@/integrations/supabase/client";
import { visualPreview, visualPreviewNotice } from "@/lib/visual-preview";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

type PropertyChoice = { id: string; title: string; locality: string };
export function ManagedVisitRequest({
  choices,
  trigger,
  unavailable = false,
  inline = false,
}: {
  choices: PropertyChoice[];
  trigger?: ReactNode;
  unavailable?: boolean;
  inline?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [account, setAccount] = useState<
    "loading" | "buyer" | "guest" | "other" | "locked" | "error"
  >("loading");
  const [attempt, retry] = useState(0);
  const [profile, setProfile] = useState<{full_name:string;phone:string;email:string} | null>(null);
  const returnTo =
    useLocation({ select: (location) => location.pathname + location.searchStr }) + "#guided-visit";
  const [busy, setBusy] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [requestError, setRequestError] = useState("");
  const request = useRef<{ itinerary: string; key: string } | null>(null);
  const itineraryKey = choices.map((property) => property.id).join(",");
  const isTour = choices.length > 1;
  const title = isTour ? "Schedule a free property tour" : "Schedule a visit";
  const [selections, setSelections] = useState<GuidedSelection[]>([]);
  const [receipt, setReceipt] = useState<VisitReceipt>();
  const [slotsVersion, setSlotsVersion] = useState(0);
  const ready =
    choices.length > 0 &&
    choices.length <= 3 &&
    choices.every((choice) =>
      selections.some((sel) => sel.property_id === choice.id && sel.date && sel.time),
    );

  useEffect(() => {
    if (!unavailable && itineraryKey && window.location.hash === "#guided-visit") {
      setOpen(true);
    }
  }, [unavailable, itineraryKey]);

  useEffect(() => {
    if ((!open && !inline) || unavailable) return;
    let alive = true;
    setAccount("loading");
    void (async () => {
      try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (!alive) return;
        if (sessionError) {
          setAccount("error");
          return;
        }
        if (!sessionData.session) {
          setAccount("guest");
          return;
        }
        const { data, error } = await customerRoleFor("buyer");
        if (alive && data === "buyer" && !error) {
          const contact = await supabase.from("buyer_profiles").select("full_name,phone,email").eq("user_id",sessionData.session.user.id).maybeSingle();
          if (alive) setProfile(contact.data);
        }
        if (alive)
          setAccount(
            error ? "error" : data === "buyer" ? "buyer" : data === "locked" ? "locked" : "other",
          );
      } catch {
        if (alive) setAccount("error");
      }
    })();
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" && alive) {
        setAccount("guest");
        setProfile(null);
        setTermsAccepted(false);
      }
    });
    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, [open, inline, attempt, unavailable]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const itinerary = itineraryKey ? itineraryKey.split(",") : [];
    if (
      busy ||
      visualPreview ||
      unavailable ||
      account !== "buyer" ||
      itinerary.length < 1 ||
      itinerary.length > 3 ||
      !ready ||
      !termsAccepted
    )
      return;
    const fields = new FormData(event.currentTarget);
    const ordered = itinerary.map((id) => selections.find((sel) => sel.property_id === id)!);
    const remarks = String(fields.get("remarks") ?? "");
    const fingerprint = JSON.stringify([ordered, remarks]);
    if (request.current?.itinerary !== fingerprint)
      request.current = { itinerary: fingerprint, key: crypto.randomUUID() };
    setBusy(true);
    setRequestError("");
    try {
      const result = await supabase.rpc("request_guided_visit_slots_with_terms", {
        terms_version: NIMRA_TERMS_VERSION,
        accepted_terms: termsAccepted,
        selections: ordered,
        request_key: request.current.key,
        remarks,
      });
      const error = result.error;
      const parsed = receiptSchema.safeParse(result.data);
      if (error || !parsed.success) {
        setRequestError(
          error?.message.includes("slot is no longer available")
            ? "One selected time is no longer available. Choose another time."
            : error?.message === "One or more listings are unavailable"
              ? "A selected property is unavailable. Update your selection and try again."
              : "Could not send the request. Please try again.",
        );
        setSlotsVersion((i) => i + 1);
        return;
      }
      request.current = null;
      setReceipt(parsed.data);
    } catch {
      setRequestError("Could not send the request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function openAfterAuth() { retry((n) => n + 1); setOpen(true); }
  return (
    <>
    {inline && <div className="space-y-3">
      {account === "guest" && !visualPreview && <VisitAccountForm onAuthenticated={openAfterAuth} />}
      {account === "loading" && <p role="status">Checking your account…</p>}
      {account === "buyer" && <>
        {profile && <dl className="space-y-2 text-sm"><div><dt className="font-medium">Full name</dt><dd>{profile.full_name}</dd></div><div><dt className="font-medium">Mobile number</dt><dd>{profile.phone}</dd></div><div><dt className="font-medium">Email</dt><dd>{profile.email}</dd></div></dl>}
        <Button className="w-full" disabled={!profile?.email || visualPreview} onClick={() => setOpen(true)}>Schedule a visit</Button>
      </>}
      {account === "locked" && <Link to="/buyer/dashboard" className="underline">Complete account recovery</Link>}
      {account === "other" && <><CustomerPortalActivation role="buyer" onActivated={openAfterAuth} /><p className="text-sm text-muted-foreground">A Seeker profile is needed to schedule a visit.</p></>}
      {account === "error" && <Button variant="outline" onClick={() => retry((n) => n + 1)}>Retry account check</Button>}
      {visualPreview && <p role="status" className="text-sm text-muted-foreground">{visualPreviewNotice}</p>}
    </div>}
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy || unavailable) return;
        if (next) {
          setAccount("loading");
          setRequestError("");
          setReceipt(undefined);
          setSelections([]);
          setTermsAccepted(false);
        }
        setOpen(next);
      }}
    >
      {!inline && <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline">
            <CalendarCheck className="size-4" /> {title}
          </Button>
        )}
      </DialogTrigger>}
      <DialogContent className="max-h-[90dvh] w-[calc(100%-1.5rem)] overflow-y-auto rounded-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {account === "buyer"
              ? "Choose an available 30-minute time for each property."
              : "Sign in or create your Seeker account to schedule and track your visit."}
          </DialogDescription>
        </DialogHeader>
        {receipt ? (
          <GuidedVisitReceipt
            receipts={receipt}
            onDone={() => {
              setOpen(false);
              setReceipt(undefined);
            }}
          />
        ) : (
          <>
            {!unavailable && (
              <p className="text-sm font-semibold text-primary">
                No visit charges, at any distance.
              </p>
            )}
            {account === "buyer" && !visualPreview && (
              <div className="space-y-2 rounded-xl bg-secondary p-4 text-sm">
                <ul className="divide-y">
                  {choices.map((property) => (
                    <li key={property.id} className="py-2">
                      {property.title} · {property.locality}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {visualPreview && (
              <p role="status" className="text-sm text-muted-foreground">
                {visualPreviewNotice}
              </p>
            )}
            {account === "loading" && <p role="status">Checking your account…</p>}
            {account === "error" && (
              <div className="space-y-2">
                <p role="alert">We couldn’t verify your account right now.</p>
                <Button variant="outline" onClick={() => retry(attempt + 1)}>
                  Try again
                </Button>
              </div>
            )}
            {account === "guest" && !visualPreview && (
              <div className="space-y-3">
                <VisitAccountForm onAuthenticated={() => retry((n) => n + 1)} />
                <Link to="/buyer/login" search={{ returnTo }} className="block text-center text-sm text-primary underline">Open Seeker sign-in</Link>
              </div>
            )}
            {account === "other" && (
              <><CustomerPortalActivation role="buyer" onActivated={()=>retry(n=>n+1)} /><p role="status">A Seeker profile is needed to schedule a visit.</p></>
            )}
            {account === "locked" && (
              <Link to="/buyer/dashboard" className="underline">
                Complete account recovery
              </Link>
            )}
            {account === "buyer" && !visualPreview && (
              <form className="space-y-4" onSubmit={submit}>
                <GuidedVisitSlotPicker
                  key={slotsVersion}
                  choices={choices}
                  selections={selections}
                  onChange={(next) => {
                    setSelections(next);
                    setTermsAccepted(false);
                  }}
                  disabled={busy}
                />
                <label className="block space-y-1 text-sm">
                  <span>Additional instructions (optional)</span>
                  <Textarea name="remarks" rows={2} maxLength={1000} />
                </label>
                {requestError && (
                  <p role="alert" className="text-sm text-destructive">
                    {requestError}
                  </p>
                )}
                <TermsConsent
                  checked={termsAccepted}
                  onCheckedChange={setTermsAccepted}
                  action="request a guided visit"
                  disabled={busy}
                />
                <Button
                  type="submit"
                  className="w-full"
                  disabled={busy || !ready || !termsAccepted}
                >
                  {busy ? "Sending…" : title}
                </Button>
              </form>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
    </>
  );
}
