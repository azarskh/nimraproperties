import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { TermsConsent } from "./TermsConsent";
import {
  NIMRA_TERMS_SECTIONS,
  NIMRA_TERMS_TEXT,
  NIMRA_TERMS_VERSION,
  NIMRA_BROKERAGE,
} from "@/lib/nimra-terms";
import { TransparentPricing } from "./public/TransparentPricing";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));
afterEach(() => vi.clearAllMocks());

describe("Public Nimra terms and explicit consent", () => {
  it("provides the complete current version and exact confirmed brokerage examples", () => {
    expect(NIMRA_TERMS_VERSION).toBe("2027-01-02-v2");
    expect(NIMRA_BROKERAGE.exampleSaleEach).toBe(
      (NIMRA_BROKERAGE.exampleSale * NIMRA_BROKERAGE.salePercentEach) / 100,
    );
    expect(NIMRA_TERMS_TEXT).toContain("Property Owner 2% and the Property Seeker 2%");
    expect(NIMRA_TERMS_TEXT).toContain("first month's agreed base rent");
    expect(NIMRA_TERMS_TEXT).toContain("rental Property Owner pays ₹0 brokerage");
    expect(NIMRA_TERMS_TEXT).toContain("A quotation is not proof of payment");
    expect(NIMRA_TERMS_TEXT).toContain("payable at the token-payment stage");
    expect(NIMRA_TERMS_TEXT).toContain("1.70% of the agreed sale consideration");
    expect(NIMRA_TERMS_TEXT).toContain("two-thirds of the brokerage paid by the Seeker");
    expect(NIMRA_TERMS_TEXT).toContain("at least 24 hours");
    expect(NIMRA_TERMS_TEXT).toContain("not automatic forfeitures");
    expect(NIMRA_TERMS_SECTIONS.map((section) => section.id)).toContain("documents");
  });
  it("requires an unchecked, affirmative action with a working read terms link", () => {
    function TestForm() {
      const [checked, setChecked] = useState(false);
      return (
        <form>
          <TermsConsent
            checked={checked}
            onCheckedChange={setChecked}
            action="request your visit"
          />
          <button type="submit" disabled={!checked}>
            Request visit
          </button>
        </form>
      );
    }
    render(<TestForm />);
    const checkbox = screen.getByRole("checkbox");
    expect(checkbox).not.toBeChecked();
    expect(checkbox).toBeRequired();
    expect(screen.getByRole("button", { name: "Request visit" })).toBeDisabled();
    expect(screen.getByRole("link", { name: /Read Terms & Conditions/ })).toHaveAttribute(
      "href",
      "/terms",
    );
    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    expect(screen.getByRole("button", { name: "Request visit" })).toBeEnabled();
  });
  it("labels staff attestation distinctly from the customer's online consent", () => {
    render(<TermsConsent checked={false} onCheckedChange={vi.fn()} assisted />);
    expect(screen.getByText(/received their explicit consent/)).toBeInTheDocument();
    expect(screen.getByText(/records your confirmation on their behalf/)).toBeInTheDocument();
  });
  it("publishes free listing and visit policy and both brokerage models on homepage", () => {
    render(<TransparentPricing />);
    expect(screen.getByText("Free property listing")).toBeInTheDocument();
    expect(screen.getByText("Free guided site visits")).toBeInTheDocument();
    expect(screen.getByText(/Rental Owners pay ₹0 brokerage/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Read our full Terms/ })).toHaveAttribute(
      "href",
      "/terms",
    );
    expect(screen.getByText(/Pay only for the services you explicitly accept/)).toBeInTheDocument();
  });
});
