import { useState } from "react";
import { whatsappDraft } from "@/lib/concierge";
import { Button } from "@/components/ui/button";

export function QuoteWhatsAppAction({
  recipient,
  verified,
  privateLink,
  ensurePrivateLink,
  contentForLink,
  label,
  variant = "default",
  disabled = false,
}: {
  recipient: string | null;
  verified: boolean;
  privateLink?: string;
  ensurePrivateLink?: (() => Promise<string>) | undefined;
  contentForLink: (link?: string) => string;
  label: string;
  variant?: "default" | "outline";
  disabled?: boolean;
}) {
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState("");
  const [fallback, setFallback] = useState(false);
  const content = contentForLink(verified ? privateLink : undefined);
  const draft = recipient && content ? whatsappDraft(recipient, content) : null;
  const direct = Boolean(draft && draft.length <= 7000);
  const autoLink = verified && Boolean(ensurePrivateLink);
  const missing = verified && !privateLink && !ensurePrivateLink;

  async function prepareAndShare() {
    if (working || !recipient || !ensurePrivateLink || disabled) return;
    setWorking(true);
    setNotice("");
    setFallback(false);
    // Open a blank tab synchronously from the explicit Share click. No remote
    // URL is opened until the verified private tracking capability is ready.
    let popup: Window | null = null;
    try {
      popup = window.open("about:blank", "_blank");
      if (popup) popup.opener = null;
    } catch {
      popup = null;
    }
    try {
      const link = await ensurePrivateLink();
      const exactDraft = whatsappDraft(recipient, contentForLink(link));
      if (!exactDraft || exactDraft.length > 7000) {
        popup?.close();
        setNotice(
          "The private link is ready. This quotation is too long for a WhatsApp link; copy the full quotation and paste it in the chat.",
        );
        return;
      }
      if (!popup || popup.closed) {
        setFallback(true);
        setNotice(
          "Private tracking link prepared. Your browser blocked the new tab; open the prepared WhatsApp draft below.",
        );
        return;
      }
      popup.location.replace(exactDraft);
    } catch (error) {
      popup?.close();
      setNotice(
        error instanceof Error
          ? error.message
          : "Could not prepare the private tracking link. Try sharing again.",
      );
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="space-y-1">
      {autoLink ? (
        <Button
          type="button"
          variant={variant}
          disabled={working || disabled || !recipient || !content}
          onClick={() => void prepareAndShare()}
        >
          {working ? "Preparing private tracking link..." : label}
        </Button>
      ) : direct && !missing && !disabled ? (
        <Button asChild variant={variant}>
          <a href={draft ?? undefined} target="_blank" rel="noreferrer">
            {label}
          </a>
        </Button>
      ) : (
        <Button variant={variant} disabled>
          {label}
        </Button>
      )}
      {notice && (
        <p role="status" className="text-xs text-muted-foreground">
          {notice}
        </p>
      )}
      {fallback && direct && verified && privateLink && (
        <Button asChild variant="outline">
          <a href={draft ?? undefined} target="_blank" rel="noreferrer">
            Open prepared WhatsApp draft
          </a>
        </Button>
      )}
      {!autoLink && !direct && draft && (
        <a className="text-xs text-primary underline" href="#quote-sharing">
          Copy the full quotation instead
        </a>
      )}
      {missing && (
        <p className="text-xs text-muted-foreground">
          Prepare a private tracking link before sharing.
        </p>
      )}
    </div>
  );
}
