import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { PublicLayout } from "@/components/public/PublicLayout";
import { VisitFeedback } from "@/components/concierge/VisitFeedback";
import { visualPreview, visualPreviewNotice } from "@/lib/visual-preview";

export const Route = createFileRoute("/visit-feedback/$visitId")({
  head: () => ({
    meta: [
      { title: "Guided visit feedback | Nimra Properties" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: FeedbackPage,
});
function FeedbackPage() {
  const { visitId } = Route.useParams();
  const [token, setToken] = useState<string>();
  useEffect(() => {
    const value = window.location.hash.slice(1);
    if (/^[0-9a-f]{64}$/.test(value)) setToken(value);
  }, []);
  return (
    <PublicLayout>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-8">
        <h1 className="text-3xl font-semibold text-primary">Guided visit feedback</h1>
        {visualPreview ? (
          <p>{visualPreviewNotice}</p>
        ) : !token || !z.string().uuid().safeParse(visitId).success ? (
          <p>Open the latest private feedback link or visit your account to respond.</p>
        ) : (
          <VisitFeedback appointment={visitId} token={token} />
        )}
      </main>
    </PublicLayout>
  );
}
