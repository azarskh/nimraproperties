import { render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("./DealAcknowledgementDraft", async () => {
  const { z } = await import("zod");
  return {
    dealMessageContactSchema: z.object({}),
    DealAcknowledgementDraft: () => <p>Agreement message</p>,
  };
});
import { ConciergeDealWorkspace } from "./ConciergeDealWorkspace";
const base = {
  property_reference: "Property A",
  agreement_version: "v3",
  owner_fee_paise: 10000,
  seeker_fee_paise: 10000,
  final_value_paise: 5000000,
  transaction_kind: "resale",
  brokerage_stage: "token",
  brokerage_policy_version: "2027-01-03-v3",
  token_confirmed_at: null,
  parties: ["seeker"],
  owner_finance: { party: "owner", fee: 10000, paid: 0, retention_cap: 0, review: null },
  seeker_finance: { party: "seeker", fee: 10000, paid: 0, retention_cap: 0, review: null },
};
describe("deal workspace focused actions", () => {
  it("shows compact independent records and opens only selected agreement/token next action", async () => {
    rpc.mockResolvedValue({
      error: null,
      data: [
        { ...base, id: "d1", reference: "D-001", status: "awaiting_agreement" },
        {
          ...base,
          id: "d2",
          reference: "D-002",
          property_reference: "Property B",
          status: "agreement_recorded",
          parties: ["seeker", "owner"],
        },
      ],
    });
    render(
      <ConciergeDealWorkspace
        requirement="r1"
        properties={[{ id: "p", title: "Property A", locality: "Pune" }]}
        closed={false}
        onChange={() => {}}
      />,
    );
    await screen.findByRole("heading", { name: "Property A" });
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(screen.queryByText("Signed document or acknowledgement reference")).toBeNull();
    expect(screen.queryByText("Direct-party token evidence reference")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Record agreement" }));
    const agreement = await screen.findByRole("dialog");
    expect(within(agreement).getByRole("heading", { name: /D-001/ })).toBeTruthy();
    expect(
      within(agreement).getByText("Signed document or acknowledgement reference"),
    ).toBeTruthy();
    expect(within(agreement).queryByText("Direct-party token evidence reference")).toBeNull();
    fireEvent.click(within(agreement).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Record token arrangement" }));
    const token = await screen.findByRole("dialog");
    expect(within(token).getByRole("heading", { name: /D-002/ })).toBeTruthy();
    expect(within(token).getByText("Direct-party token evidence reference")).toBeTruthy();
    expect(within(token).getByRole("tab", { name: "owner" })).toBeTruthy();
    expect(within(token).getByRole("tab", { name: "seeker" })).toBeTruthy();
    expect(within(token).queryByText("Signed document or acknowledgement reference")).toBeNull();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("opens the pending review party before an already approved refund payout", async () => {
    rpc.mockResolvedValue({
      error: null,
      data: [
        {
          ...base,
          id: "d3",
          reference: "D-003",
          status: "cancelled_after_closure",
          parties: ["owner", "seeker"],
          token_confirmed_at: "2027-01-01T00:00:00Z",
          cancellation_responsibility: "owner",
          owner_finance: {
            party: "owner",
            fee: 10000,
            paid: 10000,
            retention_cap: 1500,
            review: {
              retain: 1500,
              refund: 8500,
              refunded_at: null,
              category: "customer_cancelled",
            },
          },
          seeker_finance: {
            party: "seeker",
            fee: 10000,
            paid: 10000,
            retention_cap: 0,
            review: null,
          },
        },
      ],
    });
    render(
      <ConciergeDealWorkspace requirement="r1" properties={[]} closed={true} onChange={() => {}} />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Review refund" }));
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByRole("tab", { name: "seeker" }).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(within(drawer).getByText("Reviewed amount to retain (₹)")).toBeTruthy();
    expect(within(drawer).queryByText("Refund transaction reference")).toBeNull();
  });
});
