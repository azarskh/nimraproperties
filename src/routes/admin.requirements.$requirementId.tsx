import { AdminContactActions } from "@/components/admin/AdminContactActions";
import { createFileRoute, Link, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { productionOrigin } from "@/lib/production-url";
import { ConciergeDealWorkspace } from "@/components/admin/ConciergeDealWorkspace";
import { RequirementForm, type Criteria } from "@/components/concierge/RequirementForm";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { AdminShell } from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/ui/status-badge";
import { supabase } from "@/integrations/supabase/client";
import {
  collectionReceipt,
  conciergeStatuses,
  conciergeVisit,
  privateCollectionUrl,
  requirementSummary,
  whatsappDraft,
} from "@/lib/concierge";
import { ConciergeVisitForm } from "@/components/concierge/ConciergeVisitForm";

const collectionSchema = z.object({
  id: z.string(),
  version: z.number(),
  opened_at: z.string().nullable(),
  manually_shared_at: z.string().nullable(),
  expires_at: z.string(),
  revoked_at: z.string().nullable(),
});
const requirementSchema = requirementSummary.extend({
  collection: collectionSchema.nullable(),
  visits: conciergeVisit.array(),
});
const matchSchema = z.object({
  id: z.string(),
  title: z.string(),
  locality: z.string(),
  price: z.number(),
  property_type: z.string(),
  reasons: z.string().array(),
});

export const Route = createFileRoute("/admin/requirements/$requirementId")({
  component: RequirementDetail,
});

function RequirementDetail() {
  const { requirementId } = Route.useParams();
  return (
    <AdminShell>
      <RequirementRecord requirement={requirementId} />
    </AdminShell>
  );
}

function RequirementRecord({ requirement }: { requirement: string }) {
  const navigate = Route.useNavigate();
  const [record, setRecord] = useState<z.infer<typeof requirementSchema> | null>();
  const [matches, setMatches] = useState<z.infer<typeof matchSchema>[]>([]);
  const [selected, select] = useState<string[]>([]);
  const hash = useLocation({ select: (location) => location.hash });
  const [step, setStep] = useState<"requirement" | "collection" | "deal">(
    hash === "similar-matches" || hash === "#similar-matches"
      ? "collection"
      : hash === "deal" || hash === "#deal"
        ? "deal"
        : "requirement",
  );
  const [rematching, setRematching] = useState(
    hash === "similar-matches" || hash === "#similar-matches",
  );
  useEffect(() => {
    if (hash === "similar-matches" || hash === "#similar-matches") {
      setRematching(true);
      setStep("collection");
    } else if (hash === "deal" || hash === "#deal") setStep("deal");
  }, [hash]);
  const [editPreferences, setEditPreferences] = useState(false);
  const [intake, setIntake] = useState<{ id: string; url: string }>();
  const [prepared, setPrepared] = useState<z.infer<typeof collectionReceipt>>();
  const [version, reload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  useEffect(() => {
    let active = true;
    void Promise.all([
      supabase.rpc("admin_concierge_detail", { requirement }),
      supabase.rpc("admin_concierge_matches", { requirement }),
    ]).then(
      ([detail, match]) => {
        if (!active) return;
        const parsed = requirementSchema.safeParse(detail.data);
        const suggestions = matchSchema.array().safeParse(match.data);
        setRecord(parsed.success ? parsed.data : null);
        setMatches(suggestions.success ? suggestions.data : []);
        if (match.error)
          setMessage({ ok: false, text: "The match list could not load. Refresh to try again." });
      },
      () => {
        if (active) setRecord(null);
      },
    );
    return () => {
      active = false;
    };
  }, [requirement, version]);

  async function mutate(action: () => PromiseLike<{ error: unknown }>, success: string) {
    if (saving) return;
    setSaving(true);
    setMessage(undefined);
    try {
      const result = await action();
      if (result.error)
        setMessage({ ok: false, text: "Could not save. Check the current record and try again." });
      else {
        setMessage({ ok: true, text: success });
        reload((current) => current + 1);
      }
    } catch {
      setMessage({
        ok: false,
        text: "The connection was interrupted. Refresh to check the result.",
      });
    } finally {
      setSaving(false);
    }
  }

  if (!record)
    return (
      <p role={record === null ? "alert" : "status"}>
        {record === null ? "This requirement could not be loaded." : "Loading requirement…"}
      </p>
    );
  const activeCollection =
    record.collection &&
    !record.collection.revoked_at &&
    Date.parse(record.collection.expires_at) > Date.now()
      ? record.collection
      : null;
  const share =
    prepared && prepared.id === activeCollection?.id
      ? privateCollectionUrl(prepared.id, prepared.token)
      : null;
  const whatsApp =
    share && record.verified_at && record.contact_via === "whatsapp"
      ? whatsappDraft(
          record.phone,
          `Nimra has prepared a collection for request ${record.reference}. Review the properties and request a free guided visit here: ${share}`,
        )
      : null;
  const canCurate = ["matching", "awaiting_selection", "follow_up", "visit_requested"].includes(
    record.status,
  );
  const criteria = record.criteria;
  const canBrowseMatches = record.status !== "closed";
  const showMatches = rematching;
  return (
    <div className="space-y-5">
      <Link to="/admin/requirements" className="text-primary underline">
        All requirements
      </Link>
      <header>
        <h1 className="text-3xl font-semibold text-primary">
          {record.reference} · {record.full_name}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {conciergeStatuses[record.status]} · <span className="capitalize">{record.source}</span> ·{" "}
          {new Date(record.created_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}
        </p>
      </header>
      <nav aria-label="Requirement workflow" className="grid gap-2 sm:grid-cols-3">
        {(
          [
            ["requirement", "1", "Requirement", "Contact and preferences"],
            ["collection", "2", "Collection & visits", "Match, share and follow up"],
            ["deal", "3", "Deal & payments", "Only after they choose to proceed"],
          ] as const
        ).map(([key, number, title, description]) => (
          <button
            type="button"
            key={key}
            aria-current={step === key ? "step" : undefined}
            onClick={() => setStep(key)}
            className={`flex items-center gap-3 rounded-xl border p-3 text-left focus-visible:ring-2 focus-visible:ring-ring ${step === key ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary/60"}`}
          >
            <span
              aria-hidden="true"
              className={`grid size-8 shrink-0 place-items-center rounded-full font-semibold ${step === key ? "bg-white/20" : "bg-secondary text-primary"}`}
            >
              {number}
            </span>
            <span className="min-w-0">
              <strong className="block text-sm">{title}</strong>
              <span
                className={`block text-xs ${step === key ? "text-primary-foreground/80" : "text-muted-foreground"}`}
              >
                {description}
              </span>
            </span>
          </button>
        ))}
      </nav>
      <div hidden={step !== "requirement"} className="space-y-4">
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <section className="space-y-2 rounded-lg border bg-card p-4">
            <h2 className="font-semibold text-primary">Contact</h2>
            <p className="font-medium">{record.full_name}</p>
            <p className="text-sm">{record.phone}</p>
            <div>
              <AdminContactActions
                phone={record.phone}
                showNumber={false}
                path="/property-help"
                message={
                  whatsApp && share
                    ? `Nimra has prepared a collection for request ${record.reference}. Review the properties here: ${share}`
                    : `Hello! Nimra Properties received your property requirement (${record.reference}). We will shortlist suitable properties and share an update shortly.`
                }
              />
              {record.email && <span className="break-all">{record.email}</span>}
            </div>
            <p className="text-sm">
              {record.verified_at ? "Contact verified" : "Verification pending"}
            </p>
            {!record.verified_at && (
              <details>
                <summary className="cursor-pointer text-sm font-medium text-primary">
                  Record contact verification
                </summary>
                <form
                  className="mt-2 space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!new FormData(event.currentTarget).has("verified")) return;
                    const checks =
                      "Administrator verified the contact and confirmed permission to share.";
                    void mutate(
                      () =>
                        supabase.rpc("admin_verify_concierge_contact", {
                          contact: record.contact_id,
                          checks,
                        }),
                      "Contact verification recorded.",
                    );
                  }}
                >
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" name="verified" required />
                    <span>I have verified this contact.</span>
                  </label>
                  <Button disabled={saving}>Record verification</Button>
                </form>
              </details>
            )}
            {record.verified_at && (
              <details>
                <summary className="cursor-pointer text-sm font-medium text-primary">
                  Link an existing verified account
                </summary>
                <form
                  className="mt-2 space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const values = new FormData(event.currentTarget);
                    void mutate(
                      () =>
                        supabase.rpc("admin_link_concierge_contact", {
                          contact: record.contact_id,
                          account: String(values.get("account")),
                          verification: String(values.get("verification")),
                        }),
                      "Account linked. Existing roles were kept.",
                    );
                  }}
                >
                  <label className="block space-y-1 text-sm">
                    <span>Existing Seeker or Owner account ID</span>
                    <input
                      className="min-h-10 w-full rounded-md border px-3"
                      name="account"
                      pattern="[0-9a-fA-F-]{36}"
                      required
                    />
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span>How did you verify the account belongs to this contact?</span>
                    <Textarea name="verification" minLength={10} maxLength={500} required />
                  </label>
                  <Button disabled={saving}>Link account</Button>
                </form>
              </details>
            )}
          </section>
          <section className="rounded-lg border bg-card p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold text-primary">Property preferences</h2>
              {canCurate && (
                <Button size="sm" variant="outline" onClick={() => setEditPreferences(true)}>
                  Edit preferences
                </Button>
              )}
            </div>
            <dl className="grid gap-x-5 gap-y-4 sm:grid-cols-2 text-sm">
              {(
                [
                  ["purpose", "Transaction"],
                  ["categories", "Property category"],
                  ["types", "Property types"],
                  ["bhk", "Home configuration"],
                  ["localities", "Preferred localities"],
                  ["flexible_localities", "Flexible localities"],
                  ["min_price", "Minimum budget"],
                  ["max_price", "Maximum budget"],
                  ["min_area", "Minimum area"],
                  ["available_by", "Available by"],
                  ["furnishing", "Furnishing"],
                  ["notes", "Must-haves / notes"],
                ] as const
              ).map(([key, label]) => {
                const value = criteria[key];
                const missing =
                  value == null || value === "" || (Array.isArray(value) && value.length === 0);
                const purpose =
                  key === "purpose"
                    ? (({ sell: "Buy", rent: "Rent", lease: "Lease" } as Record<string, string>)[
                        String(value)
                      ] ?? String(value))
                    : null;
                const display = missing
                  ? "Not specified"
                  : (purpose ??
                    (Array.isArray(value)
                      ? value.join(", ")
                      : typeof value === "number" && (key === "min_price" || key === "max_price")
                        ? new Intl.NumberFormat("en-IN", {
                            style: "currency",
                            currency: "INR",
                            maximumFractionDigits: 0,
                          }).format(value)
                        : key === "min_area"
                          ? String(value) + " sq ft"
                          : String(value)));
                return (
                  <div key={key} className={key === "notes" ? "sm:col-span-2 min-w-0" : "min-w-0"}>
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd
                      className={
                        "mt-1 break-words " + (missing ? "text-muted-foreground" : "font-medium")
                      }
                    >
                      {display}
                    </dd>
                  </div>
                );
              })}
            </dl>
            {canBrowseMatches && (
              <Button
                onClick={() => {
                  setStep("collection");
                  setRematching(true);
                }}
              >
                Find matches
              </Button>
            )}
          </section>
        </div>
      </div>
      {message && (
        <p
          role={message.ok ? "status" : "alert"}
          className={message.ok ? "text-sm text-primary" : "text-sm text-destructive"}
        >
          {message.text}
        </p>
      )}
      <div hidden={step !== "collection"} className="space-y-4">
        {activeCollection && (
          <section className="space-y-3 rounded-lg border bg-card p-4">
            <h2 className="font-semibold text-primary">Collection {activeCollection.version}</h2>
            <p className="text-sm">
              {activeCollection.manually_shared_at ? "Staff marked it shared" : "Prepared"} ·{" "}
              {activeCollection.opened_at ? "Opened on the website" : "Awaiting first open"}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <Link
                  to="/collection/$collectionId"
                  params={{ collectionId: activeCollection.id }}
                  search={{}}
                >
                  Review collection
                </Link>
              </Button>
              {share && (
                <Button
                  variant="outline"
                  onClick={() =>
                    void navigator.clipboard.writeText(share).then(
                      () => setMessage({ ok: true, text: "Private link copied." }),
                      () =>
                        setMessage({
                          ok: false,
                          text: "Could not copy the link. Use the link shown below.",
                        }),
                    )
                  }
                >
                  Copy link
                </Button>
              )}
              {whatsApp && (
                <Button asChild>
                  <a href={whatsApp} target="_blank" rel="noreferrer">
                    Open WhatsApp draft
                  </a>
                </Button>
              )}
              <Button
                variant="outline"
                disabled={saving || !!activeCollection.manually_shared_at}
                onClick={() =>
                  void mutate(
                    () =>
                      supabase.rpc("admin_manage_concierge_collection", {
                        collection: activeCollection.id,
                        operation: "record_shared",
                      }),
                    "Manual sharing recorded.",
                  )
                }
              >
                Mark manually shared
              </Button>
              <Button
                variant="outline"
                disabled={saving}
                onClick={() =>
                  void mutate(
                    () =>
                      supabase.rpc("admin_manage_concierge_collection", {
                        collection: activeCollection.id,
                        operation: "revoke",
                      }),
                    "Private link revoked.",
                  )
                }
              >
                Revoke link
              </Button>
            </div>
            {share && <p className="break-all select-all text-xs text-muted-foreground">{share}</p>}
            {!share && (
              <p className="text-sm text-muted-foreground">
                Prepare a new version if you need to replace a private link.
              </p>
            )}
          </section>
        )}
        {canBrowseMatches && !rematching && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
            <p className="text-sm text-muted-foreground">
              {activeCollection
                ? "Need to revise the collection or find new listings?"
                : "Review the available properties that match this requirement."}
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                select([]);
                setRematching(true);
                reload((current) => current + 1);
              }}
            >
              {activeCollection ? "Find more matches" : "Find matches"}
            </Button>
          </section>
        )}
        {canCurate && (
          <Button size="sm" variant="ghost" onClick={() => setEditPreferences(true)}>
            Revise preferences
          </Button>
        )}
        {canBrowseMatches && showMatches && (
          <section id="similar-matches" className="space-y-3 scroll-mt-20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold text-primary">Available property matches</h2>
              {showMatches && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    select([]);
                    setRematching(false);
                  }}
                >
                  Close matches
                </Button>
              )}
            </div>
            {!canCurate && (
              <p className="rounded-md bg-secondary p-3 text-sm">
                This requirement already has a visit. Review suitable alternatives here, then return
                to the visit to record a consented cross-pitch or follow-up. This will not replace
                the active collection.
              </p>
            )}
            {canCurate && activeCollection && (
              <p className="text-sm text-muted-foreground">
                Preparing a new version replaces the current private collection link. Existing visit
                selections and historical collections are preserved. Only prepare a replacement when
                you are ready to share it.
              </p>
            )}
            {matches.length === 0 ? (
              <p>
                No currently available properties match the requested transaction type.
                {record.status === "follow_up" && " This requirement is open for follow-up."}
              </p>
            ) : (
              <ul className="divide-y rounded-lg border bg-card">
                {matches.map((item) => {
                  const checked = selected.includes(item.id);
                  return (
                    <li key={item.id}>
                      <label className="flex min-h-12 items-start gap-3 p-3">
                        <input
                          className="mt-1"
                          type="checkbox"
                          checked={checked}
                          disabled={!canCurate || (!checked && selected.length >= 12)}
                          onChange={(event) =>
                            select((ids) =>
                              event.target.checked
                                ? [...ids, item.id]
                                : ids.filter((id) => id !== item.id),
                            )
                          }
                        />
                        <span>
                          <strong>
                            <Link
                              to="/admin/properties/$propertyId"
                              params={{ propertyId: item.id }}
                              className="underline-offset-4 hover:underline"
                            >
                              {item.title}
                            </Link>
                          </strong>
                          <span className="block text-sm text-muted-foreground">
                            {item.locality} · {item.property_type}
                            {item.price > 0 ? " · ₹" + item.price.toLocaleString("en-IN") : ""}
                          </span>
                          <span className="block text-sm">
                            {item.reasons.length
                              ? "Alternative — " + item.reasons.join(" · ")
                              : "Exact match — matches the selected criteria"}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
            {record.status === "matching" && (
              <Button
                variant="outline"
                disabled={saving}
                onClick={() =>
                  void mutate(
                    () => supabase.rpc("admin_mark_concierge_follow_up", { requirement }),
                    "Requirement kept open for follow-up.",
                  )
                }
              >
                Keep open for follow-up
              </Button>
            )}
            <Button
              disabled={!canCurate || saving || !selected.length}
              onClick={() =>
                void mutate(async () => {
                  const result = await supabase.rpc("admin_publish_concierge_collection", {
                    requirement,
                    properties: selected,
                  });
                  const parsed = collectionReceipt.safeParse(result.data);
                  if (parsed.success) {
                    setPrepared(parsed.data);
                    select([]);
                    setRematching(false);
                  }
                  return { error: result.error ?? (!parsed.success ? "Invalid collection" : null) };
                }, "Private collection prepared.")
              }
            >
              {activeCollection ? "Replace collection" : "Prepare collection"} ({selected.length})
            </Button>
            {canCurate &&
              record.status !== "visit_requested" &&
              selected.length > 0 &&
              selected.length <= 3 && (
                <details>
                  <summary className="cursor-pointer text-primary underline">
                    Record the Seeker’s visit request from a call
                  </summary>
                  <div className="mt-2">
                    <ConciergeVisitForm
                      assisted
                      requirement={requirement}
                      ids={selected}
                      onSaved={() => reload((current) => current + 1)}
                    />
                  </div>
                </details>
              )}
          </section>
        )}
      </div>
      <div hidden={step !== "requirement"} className="space-y-3">
        {record.verified_at && ["phone", "whatsapp"].includes(record.contact_via) && (
          <details className="space-y-2 rounded-lg border bg-card p-4">
            <summary className="cursor-pointer font-medium text-primary">
              Ask the Seeker to update their preferences
            </summary>
            <p className="text-sm text-muted-foreground">
              Optional: prepare a private form for this verified contact to submit a requirement
              themselves.
            </p>
            <Button
              variant="outline"
              disabled={saving}
              onClick={() =>
                void mutate(async () => {
                  const { data, error } = await supabase.rpc("prepare_concierge_intake", {
                    contact: record.contact_id,
                    channel: record.contact_via,
                  });
                  const parsed = z
                    .object({ id: z.string().uuid(), token: z.string() })
                    .safeParse(data);
                  if (parsed.success)
                    setIntake({
                      id: parsed.data.id,
                      url: `${productionOrigin}/property-intake/${parsed.data.id}#${parsed.data.token}`,
                    });
                  return { error: error ?? (parsed.success ? null : "No invitation") };
                }, "Invitation prepared.")
              }
            >
              Prepare private form link
            </Button>
            {intake && (
              <>
                <p className="break-all select-all text-xs">{intake.url}</p>
                {record.contact_via === "whatsapp" && (
                  <Button asChild variant="outline">
                    <a
                      href={
                        whatsappDraft(
                          record.phone,
                          `Use this Nimra link to send your property preferences: ${intake.url}`,
                        ) ?? undefined
                      }
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open WhatsApp draft
                    </a>
                  </Button>
                )}
                <Button
                  disabled={saving}
                  variant="outline"
                  onClick={() =>
                    void mutate(async () => {
                      const result = await supabase.rpc("revoke_concierge_intake", {
                        link: intake.id,
                      });
                      if (!result.error) setIntake(undefined);
                      return result;
                    }, "Invitation revoked.")
                  }
                >
                  Revoke invitation
                </Button>
              </>
            )}
          </details>
        )}
        {record.verified_at && (
          <details className="rounded-lg border bg-card p-4">
            <summary className="cursor-pointer font-medium text-primary">
              Add another requirement for this contact
            </summary>
            <div className="mt-3">
              <RequirementForm
                staff
                knownContact={{
                  id: record.contact_id,
                  full_name: record.full_name,
                  phone: record.phone,
                  email: record.email,
                }}
                onSubmitted={({ id }) => {
                  setPrepared(undefined);
                  select([]);
                  setRematching(false);
                  void navigate({
                    to: "/admin/requirements/$requirementId",
                    params: { requirementId: id },
                  });
                }}
              />
            </div>
          </details>
        )}
      </div>
      <div hidden={step !== "deal"}>
        <ConciergeDealWorkspace
          requirement={requirement}
          properties={matches}
          closed={record.status === "closed"}
          onChange={() => reload((current) => current + 1)}
        />
      </div>
      <div hidden={step !== "collection"}>
        {record.visits.length > 0 && (
          <section className="space-y-2">
            <h2 className="font-semibold text-primary">Guided visits</h2>
            {record.visits.map((visit) => (
              <div
                key={visit.id}
                className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3"
              >
                <Link
                  to="/admin/visits/$visitId"
                  params={{ visitId: visit.id }}
                  className="underline"
                >
                  {visit.reference}
                </Link>
                <StatusBadge status={visit.status} />
                {visit.starts_at && (
                  <span className="text-xs text-muted-foreground">
                    {new Date(visit.starts_at).toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    })}{" "}
                    IST
                  </span>
                )}
                <Button asChild size="sm" variant="outline">
                  <Link to="/admin/visits/$visitId" params={{ visitId: visit.id }}>
                    View visit
                  </Link>
                </Button>
              </div>
            ))}
          </section>
        )}
        {record.visits.length === 0 && (
          <section className="rounded-lg border bg-card p-4">
            <h2 className="font-semibold text-primary">Guided visits</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              No visit scheduled for this requirement yet.
            </p>
          </section>
        )}
      </div>
      <Sheet open={editPreferences} onOpenChange={setEditPreferences}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader className="pr-8 text-left">
            <SheetTitle>Edit property preferences</SheetTitle>
            <SheetDescription>
              Update this requirement without changing past visits or completed records.
            </SheetDescription>
          </SheetHeader>
          <div className="mt-4">
            {record.status === "visit_requested" && (
              <p className="mb-3 rounded bg-secondary p-3 text-sm">
                Existing visits and the previously shared collection remain unchanged while you
                refine preferences. Prepare a new collection when ready to replace the link.
              </p>
            )}
            <RequirementForm
              key={record.updated_at}
              staff
              edit={{
                id: requirement,
                initial: {
                  ...criteria,
                  categories: criteria["categories"] ?? [],
                  types: criteria["types"] ?? [],
                  bhk: criteria["bhk"] ?? [],
                  localities: criteria["localities"] ?? [],
                  flexible_localities: criteria["flexible_localities"] ?? [],
                } as Criteria,
                onSaved: () => {
                  select([]);
                  setPrepared(undefined);
                  setRematching(true);
                  setEditPreferences(false);
                  reload((current) => current + 1);
                },
              }}
            />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
