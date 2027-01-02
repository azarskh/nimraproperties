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
}: {
  choices: PropertyChoice[];
  trigger?: ReactNode;
  unavailable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [account, setAccount] = useState<
    "loading" | "buyer" | "guest" | "other" | "locked" | "error"
  >("loading");
  const [attempt, retry] = useState(0);
  const returnTo =
    useLocation({ select: (location) => location.pathname + location.searchStr }) + "#guided-visit";
  const [busy, setBusy] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [requestError, setRequestError] = useState("");
  const request = useRef<{ itinerary: string; key: string } | null>(null);
  const itineraryKey = choices.map((property) => property.id).join(",");
  const isTour = choices.length > 1;
  const title = isTour ? "Request a free Property Tour" : "Request a free guided visit";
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
    if (!open || unavailable) return;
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
        const { data, error } = await supabase.rpc("customer_kind");
        if (alive)
          setAccount(
            error ? "error" : data === "buyer" ? "buyer" : data === "locked" ? "locked" : "other",
          );
      } catch {
        if (alive) setAccount("error");
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, attempt, unavailable]);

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

  return (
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
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline">
            <CalendarCheck className="size-4" /> {title}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-1.5rem)] overflow-y-auto rounded-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {account === "buyer"
              ? "Choose an available 30-minute time for each property."
              : "Continue as a guest or sign in to track this visit in your Seeker account."}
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
            {account === "guest" && (
              <div className="flex flex-wrap gap-2">
                <Button asChild>
                  <Link to="/property-help" search={{ properties: itineraryKey }}>
                    Continue as guest
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to="/buyer/login" search={{ returnTo }}>
                    Sign in
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to="/buyer/login" search={{ returnTo, mode: "register" }}>
                    Create Seeker account
                  </Link>
                </Button>
              </div>
            )}
            {account === "other" && (
              <p role="status">
                Guided visits are booked from a Seeker account. Sign out of your current account
                before switching.
              </p>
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
  );
}
