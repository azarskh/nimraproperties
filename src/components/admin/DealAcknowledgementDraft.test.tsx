import { fireEvent, render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { DealAcknowledgementDraft } from "./DealAcknowledgementDraft";
describe("deal acknowledgement draft", () => {
  it("requires verified recipient and contains only own verified amounts, not an automatic sent claim", () => {
    const contact = { name: "QA Recipient", phone: "9000000001", email: "qa@example.invalid" };
    const finance = {
      party: "seeker" as const,
      fee: 10000000,
      paid: 10000000,
      retention_cap: 1500000,
      review: {
        retain: 1500000,
        refund: 8500000,
        refunded_at: null,
        category: "customer_cancelled",
      },
    };
    const { rerender } = render(
      <DealAcknowledgementDraft
        contact={contact}
        finance={finance}
        reference="DEAL-QA"
        propertyReference="PROP-QA"
        tokenConfirmed="2027-01-02T06:00:00Z"
        status="lost"
      />,
    );
    expect(screen.queryByRole("link", { name: "Open email draft" })).toBeNull();
    fireEvent.click(screen.getByLabelText(/verified this recipient/));
    const href = screen.getByRole("link", { name: "Open email draft" }).getAttribute("href")!;
    const body = new URL(href).searchParams.get("body");
    expect(body).toContain("Approved refund");
    expect(body).toContain("Refund payment is pending");
    expect(body).toContain("Please reply");
    expect(
      screen.getByRole("link", { name: "Open WhatsApp draft" }).getAttribute("href"),
    ).toContain("919000000001");
    rerender(
      <DealAcknowledgementDraft
        contact={contact}
        finance={{ ...finance, review: { ...finance.review, refunded_at: "2027-01-02T07:00:00Z" } }}
        reference="DEAL-QA"
        propertyReference="PROP-QA"
        tokenConfirmed="2027-01-02T06:00:00Z"
        status="lost"
      />,
    );
    expect(screen.queryByRole("link", { name: "Open email draft" })).toBeNull();
  });
});
