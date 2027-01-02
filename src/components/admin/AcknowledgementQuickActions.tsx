import { Button } from "@/components/ui/button";
import { Mail, MessageSquare } from "lucide-react";
type Links = { gmail: string | null; mailto: string | null; whatsapp: string | null };
export function AcknowledgementQuickActions({
  links,
  consentStatus,
  nextAction,
}: {
  links: Links | null;
  consentStatus: string;
  nextAction?: React.ReactNode;
}) {
  return (
    <div className="space-y-2 border-t pt-3">
      <p className="text-xs font-medium text-muted-foreground">{consentStatus}</p>
      <div className="flex flex-wrap gap-2">
        {links?.gmail ? (
          <Button size="sm" asChild className="min-h-11 whitespace-normal">
            <a href={links.gmail} target="_blank" rel="noreferrer">
              <Mail className="size-4 shrink-0" aria-hidden="true" /> Email acknowledgement
            </a>
          </Button>
        ) : (
          <Button size="sm" className="min-h-11 whitespace-normal" disabled>
            <Mail className="size-4" aria-hidden="true" /> Email acknowledgement
          </Button>
        )}
        {links?.whatsapp ? (
          <Button size="sm" asChild variant="outline" className="min-h-11 whitespace-normal">
            <a href={links.whatsapp} target="_blank" rel="noreferrer">
              <MessageSquare className="size-4 shrink-0" aria-hidden="true" /> WhatsApp
              acknowledgement
            </a>
          </Button>
        ) : (
          <Button size="sm" variant="outline" className="min-h-11 whitespace-normal" disabled>
            <MessageSquare className="size-4" aria-hidden="true" /> WhatsApp acknowledgement
          </Button>
        )}
      </div>
      {nextAction}
      <p className="text-xs text-muted-foreground">Opens a draft; review and send yourself.</p>
    </div>
  );
}
