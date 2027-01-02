import { Link } from "@tanstack/react-router";
import { AcknowledgementQuickActions } from "./AcknowledgementQuickActions";
import { NIMRA_TERMS_VERSION } from "@/lib/nimra-terms";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Mail, Copy, MessageSquare } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  acknowledgementLedgerSchema,
  actualConsent,
  ownerAcknowledgementDraft,
  ownerAcknowledgementLinks,
  type OwnerListingContext,
} from "./owner-acknowledgement";
import { CONTACT } from "@/lib/constants";
import { z } from "zod";
type Recipient = {
  name: string;
  email: string | null;
  phone: string | null;
  userId: string | null;
};
type Props = {
  recordKind: "property" | "property_application";
  recordId: string;
  ownerUserId: string | null;
  ownerContactId: string | null;
  title: string;
  reference: string | null;
  status: string;
  deleted?: boolean;
  relatedApplicationId?: string | null;
  linkedPropertyId?: string | null;
  compact?: boolean;
};
export function OwnerListingAcknowledgement(props: Props) {
  const {
    recordKind,
    recordId,
    ownerUserId,
    ownerContactId,
    title,
    reference,
    status,
    deleted,
    relatedApplicationId,
    linkedPropertyId,
    compact = false,
  } = props;
  const [loaded, setLoaded] = useState<
    | {
        recipient: Recipient;
        context: OwnerListingContext;
        terms: ReturnType<typeof acknowledgementLedgerSchema.parse>;
        termsAvailable: boolean;
      }
    | null
    | undefined
  >();
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const refresh = () => setRevision((value) => value + 1);
    window.addEventListener("nimra-listing-terms-updated", refresh);
    return () => window.removeEventListener("nimra-listing-terms-updated", refresh);
  }, []);
  useEffect(() => {
    let active = true;
    setLoaded(undefined);
    setError("");
    setCopied(false);
    void (async () => {
      try {
        if (!ownerContactId && !ownerUserId) {
          if (active) setLoaded(null);
          return;
        }
        const contact = ownerContactId
          ? await supabase
              .from("seller_contacts")
              .select("full_name,email,phone,whatsapp,auth_user_id")
              .eq("id", ownerContactId)
              .maybeSingle()
          : null;
        if (contact?.error || (ownerContactId && !contact?.data))
          throw Error("Could not confirm the linked Owner contact.");
        const contactUserId = contact?.data?.auth_user_id ?? null;
        if (ownerUserId && contactUserId && ownerUserId !== contactUserId)
          throw Error("Owner links disagree. Confirm the correct recipient before sharing.");
        const userId = ownerUserId ?? contactUserId;
        const profile = userId
          ? await supabase
              .from("seller_profiles")
              .select("full_name,email,phone")
              .eq("user_id", userId)
              .maybeSingle()
          : null;
        if (profile?.error) throw Error("Could not confirm the linked Owner account.");
        const recipient = {
          name: contact?.data?.full_name || profile?.data?.full_name || "",
          email: profile?.data?.email || contact?.data?.email || null,
          phone: contact?.data?.whatsapp || contact?.data?.phone || profile?.data?.phone || null,
          userId,
        };
        if (!recipient.name) {
          if (active) setLoaded(null);
          return;
        }
        let actualStatus = status,
          actualTitle = title,
          actualRef = reference,
          isProperty = recordKind === "property",
          actualDeleted = !!deleted;
        if (linkedPropertyId) {
          const linked = await supabase
            .from("properties")
            .select("status,deleted_at,title,ref_code,seller_contact_id,seller_user_id")
            .eq("id", linkedPropertyId)
            .maybeSingle();
          if (linked.error || !linked.data)
            throw Error("Could not confirm the current listing status.");
          if (
            (linked.data.seller_contact_id &&
              ownerContactId &&
              linked.data.seller_contact_id !== ownerContactId) ||
            (linked.data.seller_user_id && userId && linked.data.seller_user_id !== userId)
          )
            throw Error(
              "The linked property has a different Owner. Open the property record before sharing.",
            );
          actualStatus = linked.data.status;
          actualTitle = linked.data.title;
          actualRef = linked.data.ref_code;
          isProperty = true;
          actualDeleted = !!linked.data.deleted_at;
        }
        const propertyId = linkedPropertyId ?? (recordKind === "property" ? recordId : null);
        let verifiedOwnerReviewId: string | null = null;
        if (propertyId && ownerContactId) {
          const review = await supabase.rpc("admin_concierge_listing_status", {
            property: propertyId,
          });
          const parsedReview = z
            .object({
              id: z.string(),
              recipient_changed: z.boolean(),
              revoked: z.boolean(),
              responded_at: z.string().nullable(),
            })
            .safeParse(review.data);
          if (
            !review.error &&
            parsedReview.success &&
            !parsedReview.data.recipient_changed &&
            !parsedReview.data.revoked &&
            parsedReview.data.responded_at
          )
            verifiedOwnerReviewId = parsedReview.data.id;
        }
        const context: OwnerListingContext = {
          recordKind: linkedPropertyId ? "property" : recordKind,
          recordId: linkedPropertyId ?? recordId,
          relatedApplicationId: linkedPropertyId ? recordId : (relatedApplicationId ?? null),
          ownerUserId: userId,
          verifiedOwnerReviewId,
          name: recipient.name,
          title: actualTitle,
          reference: actualRef,
          status: actualStatus,
          isProperty,
          deleted: actualDeleted,
        };
        const result = await supabase.rpc("admin_nimra_terms", {
          record_kind: context.recordKind,
          record_id: context.recordId,
        });
        const parsed = acknowledgementLedgerSchema.safeParse(result.data);
        if (active)
          setLoaded({
            recipient,
            context,
            terms: parsed.success && !result.error ? parsed.data : [],
            termsAvailable: parsed.success && !result.error,
          });
      } catch (e) {
        if (active) {
          setLoaded(null);
          setError(e instanceof Error ? e.message : "Could not confirm the recipient.");
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [
    recordKind,
    recordId,
    ownerUserId,
    ownerContactId,
    title,
    reference,
    status,
    deleted,
    relatedApplicationId,
    linkedPropertyId,
    revision,
  ]);
  const draft = loaded ? ownerAcknowledgementDraft(loaded.context, loaded.terms, compact) : null;
  const links =
    loaded && draft
      ? ownerAcknowledgementLinks(loaded.recipient.email, loaded.recipient.phone, draft)
      : null;
  if (compact) {
    const consent = loaded ? actualConsent(loaded.terms, loaded.context) : undefined;
    const propertyId = linkedPropertyId ?? (recordKind === "property" ? recordId : null);
    const consentStatus =
      loaded === undefined
        ? "Checking recipient and consent"
        : !loaded
          ? "Recipient unavailable – confirm Owner contact"
          : !loaded.termsAvailable
            ? "Consent history unavailable – confirm before claiming acceptance"
            : consent?.version === NIMRA_TERMS_VERSION
              ? (consent.assisted
                  ? "Current Terms agreement recorded by staff · "
                  : "Current Terms accepted · ") + consent.version
              : consent
                ? (consent.assisted
                    ? "Earlier agreement recorded by staff · "
                    : "Earlier consent recorded · ") + consent.version
                : "Current Owner consent not recorded";
    return (
      <AcknowledgementQuickActions
        links={links}
        consentStatus={consentStatus}
        nextAction={
          loaded && (!consent || consent.version !== NIMRA_TERMS_VERSION) ? (
            propertyId ? (
              <Link
                className="inline-flex min-h-10 items-center text-sm font-medium text-primary underline underline-offset-2"
                to="/admin/properties/$propertyId"
                params={{ propertyId }}
              >
                Open listing review to prepare private link
              </Link>
            ) : (
              <Link
                className="inline-flex min-h-10 items-center text-sm font-medium text-primary underline underline-offset-2"
                to="/admin/applications/$applicationId"
                params={{ applicationId: recordId }}
              >
                Review application and prepare private listing link
              </Link>
            )
          ) : null
        }
      />
    );
  }
  return (
    <section className="mt-4 space-y-3 rounded-xl border bg-card p-4">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-primary">Owner listing acknowledgement</h2>
          <Button variant="ghost" size="sm" onClick={() => setRevision((value) => value + 1)}>
            Refresh details
          </Button>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Prepare a friendly message for the linked Owner. Review the recipient and send it
          yourself; nothing is sent automatically.
        </p>
      </div>
      {loaded === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">
          Checking recipient and listing status.
        </p>
      ) : !loaded ? (
        <p role={error ? "alert" : undefined} className="text-sm text-muted-foreground">
          {error ||
            "No linked Owner contact is available. Confirm the Owner before preparing an acknowledgement."}
        </p>
      ) : (
        <>
          <dl className="rounded-lg border p-3 text-sm space-y-1">
            <div>
              <dt className="inline text-muted-foreground">Recipient: </dt>
              <dd className="inline font-medium">{loaded.recipient.name}</dd>
            </div>
            <div>
              <dt className="inline text-muted-foreground">Email: </dt>
              <dd className="inline break-all">
                {links?.gmail ? loaded.recipient.email : "No valid email on record"}
              </dd>
            </div>
            <div>
              <dt className="inline text-muted-foreground">WhatsApp: </dt>
              <dd className="inline break-all">
                {links?.whatsapp ? loaded.recipient.phone : "No valid mobile on record"}
              </dd>
            </div>
          </dl>
          {!loaded.termsAvailable && (
            <p role="status" className="text-xs text-muted-foreground">
              Acceptance history could not be verified. This draft makes no claim about acceptance.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {links?.gmail ? (
              <Button asChild>
                <a href={links.gmail} target="_blank" rel="noreferrer">
                  <Mail className="size-4" aria-hidden="true" /> Email acknowledgement
                </a>
              </Button>
            ) : (
              <Button disabled>
                <Mail className="size-4" aria-hidden="true" /> Email acknowledgement
              </Button>
            )}
            {links?.whatsapp ? (
              <Button asChild variant="outline">
                <a href={links.whatsapp} target="_blank" rel="noreferrer">
                  <MessageSquare className="size-4" aria-hidden="true" /> WhatsApp acknowledgement
                </a>
              </Button>
            ) : (
              <Button variant="outline" disabled>
                <MessageSquare className="size-4" aria-hidden="true" /> WhatsApp acknowledgement
              </Button>
            )}
            {links?.mailto && (
              <Button asChild variant="ghost" size="sm">
                <a href={links.mailto}>Use email app instead</a>
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Gmail opens with {CONTACT.email} as the account hint if signed in. Check the sending
            account before pressing Send.
          </p>
          <details className="rounded-lg border p-3">
            <summary className="cursor-pointer text-sm font-medium text-primary">
              Review or copy message
            </summary>
            <p className="mt-3 font-semibold text-sm">{draft?.subject}</p>
            <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-sm">
              {draft?.body}
            </pre>
            <Button
              size="sm"
              variant="outline"
              className="mt-3"
              disabled={!links?.gmail && !links?.whatsapp}
              onClick={() => {
                if (draft)
                  void navigator.clipboard.writeText(draft.subject + "\n\n" + draft.body).then(
                    () => setCopied(true),
                    () => setCopied(false),
                  );
              }}
            >
              <Copy className="size-4" aria-hidden="true" />
              {copied ? "Copied" : "Copy draft"}
            </Button>
          </details>
        </>
      )}
    </section>
  );
}
