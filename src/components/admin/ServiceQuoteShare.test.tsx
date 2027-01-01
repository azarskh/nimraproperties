import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ServiceQuoteShare } from "./ServiceQuoteShare";
import {
  serviceQuoteCurrency,
  serviceQuoteReference,
  type ServiceQuoteRecord,
} from "@/lib/service-quotes";

const record: ServiceQuoteRecord = {
  reference: "CS-2027-0001",
  location: "Synthetic property",
  preferred_date: null,
  lines: [
    {
      id: "z-line",
      title: "Cleaning",
      request_notes: "Synthetic request",
      quote: {
        id: "q-clean",
        scope: "Clean two rooms and kitchen.",
        amount: 7400,
        version: 1,
        status: "offered",
        response: null,
      },
    },
    {
      id: "a-line",
      title: "Photography",
      request_notes: "Synthetic request",
      quote: {
        id: "q-photo",
        scope: "Photograph all rooms and upload.",
        amount: 5000,
        version: 2,
        status: "offered",
        response: null,
      },
    },
  ],
};
const customer = {
  full_name: "Synthetic customer",
  phone: "9000987654",
  contact_via: "whatsapp",
  verified_at: null,
};
const privateLink = "https://nimraproperties.vercel.app/service-status/private#synthetic-secret";

it("shows the exact itemized quotation to an unverified WhatsApp contact with no private capability", () => {
  render(<ServiceQuoteShare record={record} customer={customer} privateLink={privateLink} />);
  const link = screen.getByRole("link", { name: "Share selected quotes on WhatsApp" });
  const url = new URL(link.getAttribute("href")!);
  expect(url.pathname).toBe("/919000987654");
  let text = url.searchParams.get("text")!;
  expect(text).toContain("CS-2027-0001-Q02-V1 | Cleaning");
  expect(text).toContain("CS-2027-0001-Q01-V2 | Photography");
  expect(text).toContain("Clean two rooms and kitchen.");
  expect(text).toContain("Photograph all rooms and upload.");
  expect(text).toContain("Total for these items: " + serviceQuoteCurrency.format(124));
  expect(text).not.toContain(privateLink);
  fireEvent.click(screen.getByRole("checkbox", { name: /Photography/ }));
  fireEvent.change(screen.getByLabelText("Additional WhatsApp message (optional)"), {
    target: { value: "We can visit Friday." },
  });
  text = new URL(link.getAttribute("href")!).searchParams.get("text")!;
  expect(text).toContain("We can visit Friday.");
  expect(text).toContain("Total for these items: " + serviceQuoteCurrency.format(74));
  expect(text).not.toContain("Photography");
  expect(text).not.toContain(privateLink);
});

it("can copy the complete quote and shares a tracking link only after verification", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const { rerender } = render(<ServiceQuoteShare record={record} customer={customer} />);
  fireEvent.click(screen.getByRole("button", { name: "Copy quotation text" }));
  expect(await screen.findByText("Quotation copied.")).toBeInTheDocument();
  expect(writeText).toHaveBeenCalledWith(expect.stringContaining("CS-2027-0001-Q01-V2"));
  rerender(
    <ServiceQuoteShare
      record={record}
      customer={{ ...customer, verified_at: "2027-01-01" }}
      privateLink={privateLink}
    />,
  );
  const draft = screen.getByRole("link", { name: "Share selected quotes on WhatsApp" });
  expect(new URL(draft.getAttribute("href")!).searchParams.get("text")).toContain(privateLink);
  const reordered = { ...record, lines: [...record.lines].reverse() };
  expect(serviceQuoteReference(reordered, reordered.lines[0]!)).toBe("CS-2027-0001-Q01-V2");
});
