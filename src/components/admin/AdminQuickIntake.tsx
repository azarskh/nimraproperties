import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Plus } from "lucide-react";
import { AdminContactActions, type IntakePath } from "@/components/admin/AdminContactActions";
import { Input } from "@/components/ui/input";

const tasks = [
  { title: "New Seeker requirement", to: "/admin/requirements", path: "/property-help" },
  { title: "New Owner listing", to: "/admin/properties/new", path: "/list-property" },
  { title: "New service request", to: "/admin/service-requests", path: "/request-service" },
] as const;

function ShareForm({ path }: { path: IntakePath }) {
  const [phone, setPhone] = useState("");
  return (
    <details className="space-y-2">
      <summary className="cursor-pointer py-1 text-sm font-medium text-primary underline underline-offset-4">
        Share blank form
      </summary>
      <label className="block space-y-1 text-sm">
        <span>Recipient phone (optional)</span>
        <Input
          type="tel"
          value={phone}
          maxLength={32}
          onChange={(event) => setPhone(event.target.value)}
        />
      </label>
      <p className="text-xs text-muted-foreground">
        Send this only when the customer will fill the form themselves. To share details already
        entered, save the record first.
      </p>
      <AdminContactActions phone={phone} path={path} copy />
    </details>
  );
}

export function AdminQuickIntake() {
  return (
    <section
      id="admin-quick-intake"
      className="mt-5 scroll-mt-20 rounded-xl border bg-card p-4 sm:p-5"
      aria-labelledby="quick-intake-heading"
    >
      <h2 id="quick-intake-heading" className="text-lg font-semibold text-primary">
        Quick actions
      </h2>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        {tasks.map(({ title, to, path }) => (
          <div key={path} className="space-y-2 rounded-lg border p-3">
            <h3 className="font-medium">{title}</h3>
            <Link
              to={to}
              search={to === "/admin/properties/new" ? {} : { create: true }}
              className="inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-primary hover:underline"
            >
              Fill on behalf <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <ShareForm path={path} />
          </div>
        ))}
      </div>
      <a
        href="#admin-quick-intake"
        className="fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+4.8rem)] z-10 inline-flex min-h-11 items-center gap-1 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-card md:hidden"
      >
        <Plus className="size-4" aria-hidden="true" /> Create
      </a>
    </section>
  );
}
