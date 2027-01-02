import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ServiceRequestForm } from "./ServiceRequestForm";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc, auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } },
}));
vi.mock("@/lib/public-services", () => ({
  usePublicServices: () => [
    { code: "cleaning", title: "Cleaning", includes: "Clean property" },
    { code: "photography", title: "Photography", includes: "Photo session" },
  ],
}));
vi.mock("@/lib/visual-preview", () => ({ visualPreview: false, visualPreviewNotice: "" }));

it("submits both services from the WhatsApp-linked public form with website source and WhatsApp preference", async () => {
  rpc.mockResolvedValue({
    data: { id: "01234567-89ab-4cde-81ab-0123456789ab", reference: "CS-2027-0002" },
    error: null,
  });
  const onSaved = vi.fn();
  render(<ServiceRequestForm preferredContact="whatsapp" onSaved={onSaved} />);
  expect(screen.getByLabelText("Preferred contact")).toHaveValue("whatsapp");
  fireEvent.click(screen.getByRole("checkbox", { name: "Cleaning" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Photography" }));
  fireEvent.change(screen.getByLabelText(/Cleaning.*What work/), {
    target: { value: "Clean two rooms" },
  });
  fireEvent.change(screen.getByLabelText(/Photography.*What work/), {
    target: { value: "Photograph rooms" },
  });
  fireEvent.change(screen.getByLabelText("Property and locality"), {
    target: { value: "Synthetic locality" },
  });
  fireEvent.change(screen.getByLabelText("Contact name"), {
    target: { value: "Synthetic customer" },
  });
  fireEvent.change(screen.getByLabelText("Mobile number"), { target: { value: "9000987654" } });
  fireEvent.click(screen.getByRole("checkbox", { name: /Nimra may follow up/ }));
  expect(screen.getByRole("button", { name: "Request services" })).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox", { name: /I have read and agree/ }));
  fireEvent.click(screen.getByRole("button", { name: "Request services" }));
  await waitFor(() =>
    expect(onSaved).toHaveBeenCalledWith(
      "01234567-89ab-4cde-81ab-0123456789ab",
      expect.stringMatching(/^[0-9a-f]{64}$/),
    ),
  );
  expect(rpc).toHaveBeenCalledWith(
    "submit_concierge_services_with_terms",
    expect.objectContaining({
      terms_version: "2027-01-03-v3",
      accepted_terms: true,
      assisted: false,
      form: expect.objectContaining({
        source: "website",
        contact_via: "whatsapp",
        consent: true,
        items: [
          { code: "cleaning", notes: "Clean two rooms" },
          { code: "photography", notes: "Photograph rooms" },
        ],
      }),
    }),
  );
});

it("defaults contact preference to WhatsApp for staff recording a WhatsApp-origin request", () => {
  render(<ServiceRequestForm staff onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Where did this request come from?"), {
    target: { value: "whatsapp" },
  });
  expect(screen.getByLabelText("Preferred contact")).toHaveValue("whatsapp");
  expect(screen.getByRole("button", { name: "Save request and open record" })).toBeInTheDocument();
});
