import { recordSharedFormOpen } from "@/lib/shared-form-tracking";
import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { RequirementForm } from "@/components/concierge/RequirementForm";
import { PublicLayout } from "@/components/public/PublicLayout";
import { supabase } from "@/integrations/supabase/client";
import { visualPreview, visualPreviewNotice } from "@/lib/visual-preview";

export const Route = createFileRoute("/property-intake/$linkId")({
  head: () => ({
    meta: [
      { title: "Complete your property request | Nimra Properties" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: IntakeLink,
});
function IntakeLink() {
  const { linkId } = Route.useParams();
  const navigate = useNavigate();
  const [invitation, setInvitation] = useState<{ id: string; token: string } | null>();
  useEffect(() => {
    if (visualPreview) return;
    let active = true;
    const token = window.location.hash.slice(1);
    if (!z.string().uuid().safeParse(linkId).success || !/^[0-9a-f]{64}$/.test(token)) {
      setInvitation(null);
      return;
    }
    void supabase.rpc("concierge_intake_link_available", { link: linkId, token }).then(
      ({ data }) => {
        if (active && data) recordSharedFormOpen("seeker_intake", linkId, token);
        if (active) setInvitation(data ? { id: linkId, token } : null);
      },
      () => {
        if (active) setInvitation(null);
      },
    );
    return () => {
      active = false;
    };
  }, [linkId]);
  return (
    <PublicLayout>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-8">
        <h1 className="text-3xl font-semibold text-primary">Complete your property request</h1>
        {visualPreview ? (
          <p>{visualPreviewNotice}</p>
        ) : invitation === null ? (
          <p role="alert">
            This invitation was already used, revoked or has expired. Ask Nimra for a new link.
          </p>
        ) : !invitation ? (
          <p role="status">Checking your invitation…</p>
        ) : (
          <div className="rounded-xl border bg-card p-4 sm:p-6">
            <RequirementForm
              invitation={invitation}
              onSubmitted={(receipt, secret) => {
                void navigate({
                  to: "/request-status/$requirementId",
                  params: { requirementId: receipt.id },
                  search: { properties: "" },
                  hash: secret,
                });
              }}
            />
          </div>
        )}
      </main>
    </PublicLayout>
  );
}
