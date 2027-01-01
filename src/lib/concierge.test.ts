import { expect, it } from "vitest";
import {
  newConciergeSecret,
  normalizeWhatsAppRecipient,
  privateCollectionUrl,
  validateVisitIds,
  whatsappDraft,
} from "./concierge";

it("keeps the share capability out of the path and query and generates a WhatsApp draft", () => {
  const secret = newConciergeSecret();
  const link = new URL(privateCollectionUrl("collection", secret));
  expect(link.origin).toBe("https://nimraproperties.vercel.app");
  expect(link.pathname).toBe("/collection/collection");
  expect(link.search).toBe("");
  expect(link.hash).toBe("#" + secret);
  expect(secret).toMatch(/^[0-9a-f]{64}$/);
  expect(newConciergeSecret()).not.toBe(secret);
  const draft = new URL(whatsappDraft("+919000987654", "Review: " + link.href) ?? "");
  expect(draft.origin).toBe("https://wa.me");
  expect(draft.searchParams.get("text")).toBe("Review: " + link.href);
  expect(whatsappDraft("9000987654", "Unverified format")).toBeNull();
});

it("deduplicates selections and rejects invalid or oversized input", () => {
  const ids = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  expect(validateVisitIds(ids.join(","))).toEqual([]);
  expect(validateVisitIds([ids[0], ids[1], ids[0]])).toEqual(ids.slice(0, 2));
  expect(validateVisitIds("../properties")).toEqual([]);
});

it("targets the entered WhatsApp recipient for local and explicitly international numbers", () => {
  expect(normalizeWhatsAppRecipient("90009 87654")).toBe("+919000987654");
  expect(normalizeWhatsAppRecipient("+91 90009-87654")).toBe("+919000987654");
  expect(normalizeWhatsAppRecipient("+44 (7700) 900 123")).toBe("+447700900123");
  for (const invalid of [
    "",
    "1234567890",
    "90009",
    "+91 900098765",
    "+91 90009 ext 3",
    "9000987654?text=hi",
  ])
    expect(normalizeWhatsAppRecipient(invalid)).toBeNull();
  const recipient = normalizeWhatsAppRecipient("90009 87654");
  const message = "Here’s your intake: https://nimraproperties.vercel.app/property-help";
  const draft = new URL(whatsappDraft(recipient!, message)!);
  expect(draft.pathname).toBe("/919000987654");
  expect(draft.searchParams.get("text")).toBe(message);
});
