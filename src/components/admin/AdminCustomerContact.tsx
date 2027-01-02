import { Phone } from "lucide-react";
import { customerWhatsAppRecipient } from "@/lib/customer-acknowledgement";

export type AdminOwnerContact = { full_name: string; phone: string | null; email: string | null };

// Only used in authenticated Admin workspaces. The current linked contact is authoritative;
// legacy listing snapshots can be outdated and are not used as a dial destination.
export function AdminCustomerContact({
  name,
  phone,
  email,
  showName = true,
}: {
  name?: string | null;
  phone?: string | null | undefined;
  email?: string | null | undefined;
  showName?: boolean;
}) {
  const number = customerWhatsAppRecipient(phone);
  const label = number?.replace(/^(\+91)(\d{5})(\d{5})$/, "$1 $2 $3");
  return (
    <div className="min-w-0 space-y-0.5">
      {showName && (
        <p className="break-words font-semibold text-primary">{name || "Contact unavailable"}</p>
      )}
      {number ? (
        <a
          href={`tel:${number}`}
          aria-label={`Call ${name || "customer"}`}
          className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Phone className="size-4 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </a>
      ) : (
        <p className="text-xs text-muted-foreground">No valid mobile to call</p>
      )}
      {email && <p className="break-all text-xs text-muted-foreground">{email}</p>}
    </div>
  );
}
