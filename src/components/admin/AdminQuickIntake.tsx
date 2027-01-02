import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Plus, Search, Building2, Wrench } from "lucide-react";
import { CopyIntakeLink, type IntakePath } from "@/components/admin/AdminContactActions";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { normalizeWhatsAppRecipient, whatsappDraft } from "@/lib/concierge";
import { productionOrigin } from "@/lib/production-url";
import { z } from "zod";
import { Input } from "@/components/ui/input";

const tasks = [
  {
    title: "New Seeker requirement",
    to: "/admin/requirements",
    path: "/property-help",
    icon: Search,
  },
  {
    title: "New Owner listing",
    to: "/admin/properties/new",
    path: "/list-property",
    icon: Building2,
  },
  {
    title: "New service request",
    to: "/admin/service-requests",
    path: "/request-service",
    icon: Wrench,
  },
] as const;

export function ShareForm({ path, embedded = false }: { path: IntakePath; embedded?: boolean }) {
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [prepared, setPrepared] = useState<{
    id: string;
    url: string;
    phone: string;
    sent: boolean;
  }>();
  const [notice, setNotice] = useState("");
  const kind =
    path === "/property-help"
      ? "blank_seeker"
      : path === "/list-property"
        ? "blank_owner"
        : "blank_service";
  const rpc = supabase.rpc.bind(supabase) as unknown as {
    (
      name: "admin_prepare_blank_form",
      args: { kind: string; recipient_name: string; recipient_phone: string },
    ): PromiseLike<{ data: unknown; error: unknown }>;
    (
      name: "admin_mark_shared_form",
      args: { kind: string; form_id: string; action: "sent" },
    ): PromiseLike<{ data: unknown; error: unknown }>;
  };
  async function prepare() {
    const recipient = normalizeWhatsAppRecipient(phone);
    if (!recipient || name.trim().length < 2) {
      setNotice("Enter the recipient's name and a valid phone number.");
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const result = await rpc("admin_prepare_blank_form", {
        kind,
        recipient_name: name.trim(),
        recipient_phone: recipient,
      });
      const parsed = z
        .object({
          id: z.string().uuid(),
          token: z.string().regex(/^[a-f0-9]{64}$/),
          expires_at: z.string(),
        })
        .safeParse(result.data);
      if (result.error || !parsed.success) throw Error();
      const url = new URL(
        path +
          (kind === "blank_service" ? "?via=whatsapp" : "") +
          "#share=" +
          parsed.data.id +
          "." +
          parsed.data.token,
        productionOrigin,
      ).href;
      setPrepared({ id: parsed.data.id, url, phone: recipient, sent: false });
      window.dispatchEvent(new Event("nimra-shared-forms-refresh"));
    } catch {
      setNotice("Could not prepare a tracked link. Try again.");
    } finally {
      setBusy(false);
    }
  }
  async function markSent() {
    if (!prepared) return;
    setBusy(true);
    try {
      const result = await rpc("admin_mark_shared_form", {
        kind,
        form_id: prepared.id,
        action: "sent",
      });
      if (result.error) throw Error();
      setPrepared({ ...prepared, sent: true });
      setNotice("Marked sent.");
      window.dispatchEvent(new Event("nimra-shared-forms-refresh"));
    } catch {
      setNotice("Could not mark sent. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const content = (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Create a recipient-specific link for follow-up. Send it manually from WhatsApp Business.
      </p>
      <label className="block space-y-1 text-sm">
        <span>Recipient name</span>
        <Input value={name} maxLength={100} onChange={(event) => setName(event.target.value)} />
      </label>
      <label className="block space-y-1 text-sm">
        <span>Recipient phone</span>
        <Input
          type="tel"
          value={phone}
          maxLength={32}
          onChange={(event) => setPhone(event.target.value)}
        />
      </label>
      <Button type="button" size="sm" disabled={busy || !!prepared} onClick={() => void prepare()}>
        Prepare tracked form
      </Button>
      {prepared && (
        <div className="space-y-2">
          <Input
            aria-label="Tracked form link"
            readOnly
            value={prepared.url}
            onFocus={(e) => e.currentTarget.select()}
          />
          <Button asChild size="sm">
            <a
              href={
                whatsappDraft(
                  prepared.phone,
                  `Hello! Nimra Properties invites you to complete this form: ${prepared.url}`,
                ) ?? "#"
              }
              target="_blank"
              rel="noreferrer"
            >
              Open WhatsApp draft
            </a>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || prepared.sent}
            onClick={() => void markSent()}
          >
            {prepared.sent ? "Marked sent" : "Mark sent after sending"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setPrepared(undefined);
              setNotice("");
            }}
          >
            Prepare another
          </Button>
        </div>
      )}
      {notice && (
        <p role="status" className="text-xs text-muted-foreground">
          {notice}
        </p>
      )}
      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground">
          Copy generic untracked form instead
        </summary>
        <p className="text-muted-foreground py-2">
          Generic links do not identify recipients or record opens.
        </p>
        <CopyIntakeLink path={path} />
      </details>
    </div>
  );
  if (embedded) return content;
  return (
    <details className="space-y-2">
      <summary className="cursor-pointer rounded-md border bg-card px-2 py-2 text-center text-sm font-medium text-primary hover:bg-secondary">
        Share blank form
      </summary>
      {content}
    </details>
  );
}
export function AdminQuickIntake() {
  return (
    <section
      id="admin-quick-intake"
      className="scroll-mt-20 rounded-xl border bg-card p-4 sm:p-5"
      aria-labelledby="quick-intake-heading"
    >
      <h2 id="quick-intake-heading" className="text-lg font-semibold text-primary">
        Quick actions
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Start a request for someone or share a form.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {tasks.map(({ title, to, path, icon: Icon }) => (
          <div
            key={path}
            className="flex min-w-0 flex-col gap-2 rounded-lg border bg-background p-3"
          >
            <span className="grid size-9 place-items-center rounded-md bg-secondary text-primary">
              <Icon className="size-5" aria-hidden="true" />
            </span>
            <h3 className="font-semibold flex-1">{title}</h3>
            <Link
              to={to}
              search={to === "/admin/properties/new" ? {} : { create: true }}
              className="inline-flex min-h-10 items-center justify-center gap-1 rounded-md bg-primary px-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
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
