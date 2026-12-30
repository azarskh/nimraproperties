import { createFileRoute, Link } from "@tanstack/react-router";
import { SavedList } from "@/components/public/Saved";
import { useSaved } from "@/components/public/saved-context";
import { PublicLayout } from "@/components/public/PublicLayout";
import { SeekerDock } from "@/components/ui/customer-dock";
export const Route = createFileRoute("/saved")({ component: Saved });
function Saved() {
  const { name } = useSaved();
  return (
    <PublicLayout>
      <section className="mx-auto max-w-6xl space-y-5 px-4 py-10">
        <h1 className="text-3xl font-semibold text-primary">Saved properties</h1>
        {!name && (
          <p>
            Guest saves stay in this browser.{" "}
            <Link to="/buyer/login" search={{ returnTo: "/saved" }} className="underline">
              Use your Seeker account
            </Link>{" "}
            to sync them across devices.
          </p>
        )}
        <SavedList />
      </section>
      {name && (
        <div className="pb-16 md:pb-0">
          <SeekerDock />
        </div>
      )}
    </PublicLayout>
  );
}
