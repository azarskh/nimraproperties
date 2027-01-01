import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
afterEach(() => vi.restoreAllMocks());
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

it("automatically attaches a verified private link on the Share click and opens the exact draft", async () => {
  const replace = vi.fn(),
    close = vi.fn();
  const popup = {
    opener: window,
    closed: false,
    close,
    location: { replace },
  } as unknown as Window;
  const open = vi.spyOn(window, "open").mockReturnValue(popup);
  const issue = vi.fn().mockResolvedValue(privateLink);
  render(
    <ServiceQuoteShare
      record={record}
      customer={{ ...customer, verified_at: "2027-01-01" }}
      ensurePrivateLink={issue}
    />,
  );
  expect(issue).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Share selected quotes on WhatsApp" }));
  await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
  expect(open).toHaveBeenCalledWith("about:blank", "_blank");
  expect(issue).toHaveBeenCalledTimes(1);
  const url = new URL(String(replace.mock.calls[0]?.[0]));
  expect(url.pathname).toBe("/919000987654");
  const text = url.searchParams.get("text");
  expect(text).toContain(privateLink);
  expect(text).toContain("Total for these items: " + serviceQuoteCurrency.format(124));
  expect(close).not.toHaveBeenCalled();
});
it("does not issue private links or leak capabilities to an unverified contact, and closes a failed popup", async () => {
  const replace = vi.fn(),
    close = vi.fn();
  vi.spyOn(window, "open").mockReturnValue({
    opener: null,
    closed: false,
    close,
    location: { replace },
  } as unknown as Window);
  const issue = vi
    .fn()
    .mockRejectedValue(new Error("Could not prepare a private link. Try again."));
  const { rerender } = render(
    <ServiceQuoteShare
      record={record}
      customer={customer}
      ensurePrivateLink={issue}
      privateLink={privateLink}
    />,
  );
  const plain = screen.getByRole("link", { name: "Share selected quotes on WhatsApp" });
  expect(new URL(plain.getAttribute("href")!).searchParams.get("text")).not.toContain(privateLink);
  expect(issue).not.toHaveBeenCalled();
  rerender(
    <ServiceQuoteShare
      record={record}
      customer={{ ...customer, verified_at: "2027-01-01" }}
      ensurePrivateLink={issue}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Share selected quotes on WhatsApp" }));
  expect(
    await screen.findByText("Could not prepare a private link. Try again."),
  ).toBeInTheDocument();
  expect(close).toHaveBeenCalledTimes(1);
  expect(replace).not.toHaveBeenCalled();
});
it("offers a direct prepared WhatsApp link if the browser blocks a popup and attaches the same link when copying", async () => {
  vi.spyOn(window, "open").mockReturnValue(null);
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  function Harness() {
    const [link, setLink] = useState("");
    return (
      <ServiceQuoteShare
        record={record}
        customer={{ ...customer, verified_at: "2027-01-01" }}
        privateLink={link}
        ensurePrivateLink={async () => {
          setLink(privateLink);
          return privateLink;
        }}
      />
    );
  }
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "Share selected quotes on WhatsApp" }));
  const prepared = await screen.findByRole("link", { name: "Open prepared WhatsApp draft" });
  expect(new URL(prepared.getAttribute("href")!).searchParams.get("text")).toContain(privateLink);
  fireEvent.click(screen.getByRole("button", { name: "Copy quotation text" }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining(privateLink)));
});
