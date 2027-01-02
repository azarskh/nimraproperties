import { z } from "zod";
import { productionOrigin } from "./production-url";

export const requirementReceipt = z.object({ id: z.string().uuid(), reference: z.string() });
export const requirementSummary = requirementReceipt.extend({
  criteria: z.record(z.string(), z.unknown()),
  source: z.string(),
  status: z.string(),
  full_name: z.string(),
  phone: z.string(),
  email: z.string().nullable(),
  verified_at: z.string().nullable(),
  contact_id: z.string().uuid(),
  contact_via: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});
export const collectionReceipt = z.object({
  id: z.string().uuid(),
  token: z.string().regex(/^[0-9a-f]{64}$/),
  version: z.number(),
});

export const conciergeStatuses: Record<string, string> = {
  matching: "Finding matches",
  awaiting_selection: "Ready to review",
  visit_requested: "Visit requested",
  follow_up: "Following up",
  closed: "Closed",
};

export function newConciergeSecret() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export function privateCollectionUrl(id: string, token: string) {
  return new URL(
    "/collection/" + encodeURIComponent(id) + "#" + encodeURIComponent(token),
    productionOrigin,
  ).href;
}

export function normalizeWhatsAppRecipient(value: string) {
  const compact = value.trim().replace(/[\s().-]/g, "");
  if (/^[6-9][0-9]{9}$/.test(compact)) return "+91" + compact;
  if (compact.startsWith("+91")) return /^\+91[6-9][0-9]{9}$/.test(compact) ? compact : null;
  return /^\+[1-9][0-9]{7,14}$/.test(compact) ? compact : null;
}

export function whatsappDraft(phone: string, message: string) {
  if (!/^\+[1-9][0-9]{7,14}$/.test(phone)) return null;
  return `https://wa.me/${phone.slice(1)}?text=${encodeURIComponent(message)}`;
}

const sessionKey = (id: string) => "nimra:requirement:" + id;

export function rememberRequirement(id: string, secret: string) {
  try {
    sessionStorage.setItem(sessionKey(id), secret);
  } catch {
    // A URL fragment can provide the same scoped capability.
  }
}

export function requirementSecret(id: string) {
  try {
    return sessionStorage.getItem(sessionKey(id));
  } catch {
    return null;
  }
}

export function validateVisitIds(value: unknown) {
  return z
    .array(z.string().uuid())
    .max(3)
    .catch([])
    .parse(typeof value === "string" ? value.split(",") : value)
    .filter((id, index, ids) => ids.indexOf(id) === index);
}

export const conciergeVisit = z.object({
  id: z.string(),
  reference: z.string(),
  status: z.string(),
  starts_at: z.string().nullable(),
});
export const serviceRecord = z.object({
  reference: z.string(),
  location: z.string(),
  preferred_date: z.string().nullable(),
  created_at: z.string().optional(),
  requester: z.object({ name: z.string(), phone: z.string() }).nullable().optional(),
  admin_contact: z
    .object({
      id: z.string(),
      reference: z.string(),
      location: z.string(),
      source: z.string(),
      full_name: z.string(),
      phone: z.string(),
      verified_at: z.string().nullable(),
      contact_id: z.string(),
      contact_via: z.string(),
      email: z.string().nullable().optional(),
      application_id: z.string().nullable().optional(),
      application_reference: z.string().nullable().optional(),
      application_title: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  lines: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      request_notes: z.string(),
      inspection_state: z.enum(["not_required", "required", "scheduled", "completed"]).optional(),
      inspection_instructions: z.string().nullable().optional(),
      inspection_at: z.string().nullable().optional(),
      inspected_at: z.string().nullable().optional(),
      appointment_status: z.string().optional(),
      scheduled_at: z.string().nullable().optional(),
      work_started_at: z.string().nullable().optional(),
      quote: z
        .object({
          id: z.string(),
          scope: z.string(),
          amount: z.number(),
          version: z.number(),
          status: z.string(),
          response: z.string().nullable(),
          created_at: z.string().optional(),
          responded_at: z.string().nullable().optional(),
          payment_state: z.string().nullable().optional(),
          receipt: z
            .object({
              id: z.string(),
              amount: z.number(),
              reference: z.string(),
              verified_at: z.string(),
            })
            .nullable()
            .optional(),
        })
        .nullable(),
    }),
  ),
});

export const serviceQueueEntry = z.object({
  id: z.string(),
  reference: z.string(),
  location: z.string(),
  source: z.string(),
  full_name: z.string(),
  phone: z.string(),
  verified_at: z.string().nullable(),
  contact_id: z.string(),
  contact_via: z.string(),
  email: z.string().nullable().optional(),
  application_id: z.string().nullable().optional(),
  application_reference: z.string().nullable().optional(),
  application_title: z.string().nullable().optional(),
});
