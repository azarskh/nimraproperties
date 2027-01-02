import { z } from "zod";
import { CONTACT } from "./constants";
import { normalizeWhatsAppRecipient, whatsappDraft } from "./concierge";

// Acknowledgements address a single linked customer; never open the business self-chat.
export function customerWhatsAppRecipient(value: string | null | undefined) {
  const recipient = normalizeWhatsAppRecipient(value ?? "");
  const businessNumbers = [CONTACT.whatsappPhone, CONTACT.callPhone].map(
    normalizeWhatsAppRecipient,
  );
  return recipient && !businessNumbers.includes(recipient) ? recipient : null;
}

export function customerAcknowledgementLinks(
  email: string | null,
  phone: string | null,
  draft: { subject: string; body: string },
) {
  const checkedEmail = z.string().email().safeParse(email?.trim());
  const validEmail =
    checkedEmail.success && checkedEmail.data.toLowerCase() !== CONTACT.email.toLowerCase()
      ? checkedEmail.data
      : null;
  const recipient = customerWhatsAppRecipient(phone);
  return {
    mailto: validEmail
      ? `mailto:${encodeURIComponent(validEmail).replace("%40", "@")}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`
      : null,
    whatsapp: recipient ? whatsappDraft(recipient, draft.body) : null,
  };
}
