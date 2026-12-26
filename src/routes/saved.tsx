import { createFileRoute, Link } from "@tanstack/react-router";
import { SavedList } from "@/components/public/Saved";
import { PublicLayout } from "@/components/public/PublicLayout";
export const Route = createFileRoute("/saved")({ component: Saved });
function Saved() {
  return (
    <PublicLayout>
      <section className="mx-auto max-w-6xl space-y-5 px-4 py-10">
        <h1 className="text-3xl font-semibold text-primary">Saved properties</h1>
        <p>
          Guest saves stay in this browser.{" "}
          <Link to="/buyer/dashboard" className="underline">
            Use your buyer account
          </Link>{" "}
          to sync them across devices.
        </p>
        <SavedList />
      </section>
    </PublicLayout>
  );
}
