import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { PublicLayout } from "@/components/public/PublicLayout";
import { ConciergeVisitForm } from "@/components/concierge/ConciergeVisitForm";
import { ConciergeVisitSchedule } from "@/components/concierge/ConciergeVisitSchedule";
import { VisitFeedback } from "@/components/concierge/VisitFeedback";
import { supabase } from "@/integrations/supabase/client";
import {
  conciergeVisit,
  conciergeStatuses,
  rememberRequirement,
  requirementSecret,
  validateVisitIds,
} from "@/lib/concierge";
import { listPublicProperties, type PublicProperty } from "@/lib/public.functions";
import { StatusBadge } from "@/components/ui/status-badge";
import { visualPreview, visualPreviewNotice } from "@/lib/visual-preview";

const summary = z.object({
  reference: z.string(),
  status: z.string(),
  collection_id: z.string().uuid().nullable(),
  visits: z.array(conciergeVisit),
});

export const Route = createFileRoute("/request-status/$requirementId")({
  validateSearch: (search) => ({ properties: validateVisitIds(search["properties"]).join(",") }),
  head: () => ({
    meta: [
      { title: "Property request | Nimra Properties" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: RequirementStatus,
});

function RequirementStatus() {
  const { requirementId } = Route.useParams();
  const { properties } = Route.useSearch();
  const [record, setRecord] = useState<z.infer<typeof summary> | null>();
  const [options, setOptions] = useState<PublicProperty[]>([]);
  const [secret, setSecret] = useState<string | null>(null);
  const [version, reload] = useState(0);
  const [selectionIssue, setSelectionIssue] = useState(false);

  useEffect(() => {
    if (visualPreview || !z.string().uuid().safeParse(requirementId).success) return;
    let active = true;
    const linkSecret = window.location.hash.slice(1);
    if (/^[0-9a-f]{64}$/.test(linkSecret)) rememberRequirement(requirementId, linkSecret);
    const access = /^[0-9a-f]{64}$/.test(linkSecret)
      ? linkSecret
      : requirementSecret(requirementId);
    setSecret(access);
    setRecord(undefined);
    void supabase
      .rpc("concierge_requirement_status", { requirement: requirementId, access_secret: access })
      .then(
        ({ data }) => {
          if (!active) return;
          const parsed = summary.safeParse(data);
          setRecord(parsed.success ? parsed.data : null);
        },
        () => {
          if (active) setRecord(null);
        },
      );
    return () => {
      active = false;
    };
  }, [requirementId, version]);

  useEffect(() => {
    const ids = validateVisitIds(properties);
    if (!record || !ids.length || visualPreview) return;
    let active = true;
    void listPublicProperties({ data: { ids, pageSize: 3 } }).then(
      ({ items, error }) => {
        if (!active) return;
        const eligible = items.filter((item) => !item.slug.startsWith("demo-"));
        setOptions(eligible);
        setSelectionIssue(!!error || eligible.length !== ids.length);
      },
      () => {
        if (active) setSelectionIssue(true);
      },
    );
    return () => {
      active = false;
    };
  }, [record, properties]);

  const pending = record?.visits.some(
    ({ status }) => !["completed", "cancelled", "no_show"].includes(status),
  );
  const invalid = !z.string().uuid().safeParse(requirementId).success;
  return (
    <PublicLayout>
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-8">
        <h1 className="text-3xl font-semibold text-primary">Your property request</h1>
        {visualPreview ? (
          <p>{visualPreviewNotice}</p>
        ) : invalid || record === null ? (
          <p role="alert">
            This request is unavailable. Open your original request link or sign in to the account
            that created it.
          </p>
        ) : record === undefined ? (
          <p role="status">Loading your request…</p>
        ) : (
          <>
            <p>
              <strong>{record.reference}</strong> · {conciergeStatuses[record.status]}
            </p>
            {record.collection_id && (
              <Link
                className="font-medium text-primary underline"
                to="/collection/$collectionId"
                params={{ collectionId: record.collection_id }}
                search={{ from: requirementId }}
              >
                Review your curated properties
              </Link>
            )}
            {!record.collection_id && !record.visits.length && (
              <p className="text-muted-foreground">
                Nimra will review your preferences and add suitable properties here.
              </p>
            )}
            {!pending && selectionIssue && (
              <p role="alert">
                A selected property has become unavailable. Update your selection in{" "}
                <Link to="/saved" className="underline">
                  My Shortlist
                </Link>
                .
              </p>
            )}
            {!pending && !selectionIssue && options.length > 0 && (
              <>
                <ul className="rounded-lg border p-4 text-sm">
                  {options.map((item) => (
                    <li key={item.id}>
                      {item.title} · {item.locality}
                    </li>
                  ))}
                </ul>
                <ConciergeVisitForm
                  requirement={requirementId}
                  secret={secret}
                  ids={options.map((item) => item.id)}
                  onSaved={() => reload((current) => current + 1)}
                />
              </>
            )}
            {record.visits.map((visit) => (
              <section key={visit.id} className="space-y-3 rounded-lg border p-4">
                <h2 className="font-semibold">
                  {visit.reference} <StatusBadge status={visit.status} />
                </h2>
                <ConciergeVisitSchedule
                  appointment={visit.id}
                  secret={secret}
                  onChanged={() => reload((current) => current + 1)}
                />
                {visit.status === "requested" && (
                  <p>Nimra is arranging access and timing for your free visit.</p>
                )}
                {visit.status === "completed" && (
                  <VisitFeedback appointment={visit.id} secret={secret} />
                )}
              </section>
            ))}
          </>
        )}
      </main>
    </PublicLayout>
  );
}
