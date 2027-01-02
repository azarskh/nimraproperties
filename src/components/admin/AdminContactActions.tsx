import { useRef, useState } from "react";
import { Copy, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WhatsAppIcon } from "@/components/brand/WhatsAppIcon";
import { productionOrigin } from "@/lib/production-url";
import { normalizeWhatsAppRecipient, whatsappDraft } from "@/lib/concierge";

export type IntakePath = "/property-help" | "/list-property" | "/request-service";

export function CopyIntakeLink({ path }: { path: IntakePath }) {
  const url = new URL(path === "/request-service" ? path + "?via=whatsapp" : path, productionOrigin)
    .href;
  const [status, setStatus] = useState<"copied" | "select">();
  const fallback = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setStatus("copied");
          } catch {
            setStatus("select");
            requestAnimationFrame(() => {
              fallback.current?.focus();
              fallback.current?.select();
            });
          }
        }}
      >
        <Copy aria-hidden="true" /> Copy form link
      </Button>
      {status === "copied" && (
        <span role="status" className="text-xs text-muted-foreground">
          Link copied.
        </span>
      )}
      {status === "select" && (
        <input
          ref={fallback}
          readOnly
          value={url}
          aria-label="Public form link"
          className="w-full rounded-md border bg-background px-2 py-1 text-xs"
        />
      )}
    </>
  );
}

export function AdminContactActions({
  phone,
  path,
  message,
  showNumber = true,
  copy = false,
}: {
  phone?: string | null | undefined;
  path: IntakePath;
  message?: string | undefined;
  showNumber?: boolean;
  copy?: boolean;
}) {
  const recipient = normalizeWhatsAppRecipient(phone ?? "");
  const label = recipient?.replace(/^(\+91)(\d{5})(\d{5})$/, "$1 $2 $3");
  const url = new URL(path, productionOrigin).href;
  const chat =
    recipient &&
    whatsappDraft(
      recipient,
      message ?? `Hello, you can share your details with Nimra Properties here: ${url}`,
    );
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {chat && (
        <>
          <a
            href={chat}
            target="_blank"
            rel="noreferrer"
            aria-label={`Open WhatsApp chat with ${label}`}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 font-medium text-primary underline-offset-4 hover:bg-secondary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
          >
            <WhatsAppIcon className="size-4 text-whatsapp" />
            {showNumber ? label : "WhatsApp"}
          </a>
          <a
            href={`tel:${recipient}`}
            aria-label={`Call ${label}`}
            className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 hover:bg-secondary focus-visible:outline-2 focus-visible:outline-primary"
          >
            <Phone className="size-3.5" aria-hidden="true" /> Call
          </a>
        </>
      )}
      {!chat && showNumber && phone && <span>{phone}</span>}
      {copy && <CopyIntakeLink path={path} />}
      {copy && chat && (
        <p className="basis-full text-xs text-muted-foreground">
          Send the draft manually from the signed-in Nimra Business account.
        </p>
      )}
    </div>
  );
}
