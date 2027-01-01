import { expect, it } from "vitest";
import {
  newConciergeSecret,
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
