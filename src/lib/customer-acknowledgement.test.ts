import { describe, expect, it } from "vitest";
import { CONTACT } from "./constants";
import {
  customerAcknowledgementLinks,
  customerWhatsAppRecipient,
} from "./customer-acknowledgement";

describe("single customer acknowledgement destinations", () => {
  const draft = { subject: "Visit confirmed & details", body: "Hello!\nPlease review & reply." };
  it("blocks both business numbers and refuses invalid/multiple recipients", () => {
    for (const number of [
      CONTACT.whatsappPhone,
      CONTACT.callPhone,
      "9763344377",
      "9881666837",
      "",
      null,
      "+919000000001,+919000000002",
      "+919000000001/+919000000002",
      "+919000000001?phone=919000000002",
      "9000000001 9000000002",
    ]) {
      expect(customerWhatsAppRecipient(number)).toBeNull();
      expect(customerAcknowledgementLinks(null, number, draft).whatsapp).toBeNull();
    }
  });
  it("constructs exactly one direct draft and uses the OS mail handler with no CC/BCC", () => {
    const links = customerAcknowledgementLinks("customer@example.com", "90000 00001", draft);
    const wa = new URL(links.whatsapp!);
    expect(wa.origin).toBe("https://wa.me");
    expect(wa.pathname).toBe("/919000000001");
    expect([...wa.searchParams.keys()]).toEqual(["text"]);
    expect(wa.searchParams.get("text")).toBe(draft.body);
    const mail = new URL(links.mailto!);
    expect(mail.protocol).toBe("mailto:");
    expect(mail.pathname).toBe("customer@example.com");
    expect([...mail.searchParams.keys()]).toEqual(["subject", "body"]);
    expect(mail.searchParams.get("subject")).toBe(draft.subject);
    expect(mail.searchParams.get("body")).toBe(draft.body);
    expect(customerAcknowledgementLinks(CONTACT.email, null, draft).mailto).toBeNull();
    expect(
      customerAcknowledgementLinks("a@example.com,b@example.com", null, draft).mailto,
    ).toBeNull();
  });
});
