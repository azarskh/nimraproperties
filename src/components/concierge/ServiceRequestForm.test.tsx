import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ServiceRequestForm } from "./ServiceRequestForm";

const { rpc, getSession, applications } = vi.hoisted(() => ({
  rpc: vi.fn(),
  getSession: vi.fn(),
  applications: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc,
    auth: { getSession },
    from: () => ({
      select: () => ({
        eq: () => ({
          in: () => ({ is: applications }),
          maybeSingle: () =>
            Promise.resolve({
              data: {
                full_name: "Fixture Owner",
                phone: "9000987654",
                email: "owner@example.invalid",
              },
              error: null,
            }),
        }),
      }),
    }),
  },
}));
vi.mock("@/lib/public-services", () => ({
  usePublicServices: () => [
    { code: "cleaning", title: "Cleaning", includes: "Clean property" },
    { code: "photography", title: "Photography", includes: "Photo session" },
  ],
}));
vi.mock("@/lib/visual-preview", () => ({ visualPreview: false, visualPreviewNotice: "" }));

beforeEach(() => {
  rpc.mockReset();
  applications.mockResolvedValue({ data: [], error: null });
  getSession.mockResolvedValue({ data: { session: null } });
});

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

const pendingId = "12345678-1234-4234-8234-123456789abc";
const publishedId = "12345678-1234-4234-8234-123456789abd";
function ownerFixture() {
  getSession.mockResolvedValue({ data: { session: { user: { id: "owner" } } } });
  rpc.mockImplementation((name) =>
    Promise.resolve({
      error: null,
      data:
        name === "customer_kind"
          ? "seller"
          : name === "my_listings"
            ? [
                {
                  id: pendingId,
                  slug: "real-draft",
                  title: "Pending apartment",
                  locality: "Dhanori",
                  status: "draft",
                },
                {
                  id: publishedId,
                  slug: "real-published",
                  title: "Published property",
                  locality: "Kalas",
                  status: "published",
                },
                {
                  id: "12345678-1234-4234-8234-123456789abe",
                  slug: "demo-example",
                  title: "Demo property",
                  locality: "Pune",
                  status: "published",
                },
              ]
            : { id: "01234567-89ab-4cde-81ab-0123456789ab", reference: "CS-2027-0002" },
    }),
  );
}
function consentAndWork() {
  fireEvent.change(screen.getByLabelText(/Cleaning.*What work/), {
    target: { value: "Clean both rooms" },
  });
  fireEvent.click(screen.getByRole("checkbox", { name: /Nimra may follow up/ }));
  fireEvent.click(screen.getByRole("checkbox", { name: /I have read and agree/ }));
  fireEvent.click(screen.getByRole("button", { name: "Request services" }));
}
it("Owner can choose pending owned listing and submit in canonical quote workflow", async () => {
  ownerFixture();
  const saved = vi.fn();
  render(<ServiceRequestForm initial="cleaning" initialProperty={pendingId} onSaved={saved} />);
  const select = await screen.findByLabelText("Which property needs the service?");
  expect(select).toHaveValue(pendingId);
  expect(screen.getByRole("option", { name: /not yet published/ })).toBeTruthy();
  expect(screen.queryByRole("option", { name: /Demo property/ })).toBeNull();
  expect(screen.getByLabelText("Contact name")).toHaveValue("Fixture Owner");
  consentAndWork();
  await waitFor(() => expect(saved).toHaveBeenCalled());
  expect(rpc).toHaveBeenCalledWith(
    "submit_concierge_services_with_terms",
    expect.objectContaining({
      form: expect.objectContaining({
        property_id: pendingId,
        location: "Pending apartment, Dhanori",
      }),
      accepted_terms: true,
    }),
  );
});
it("Owner can explicitly enter private unlisted property without creating a listing", async () => {
  ownerFixture();
  const saved = vi.fn();
  render(<ServiceRequestForm initial="cleaning" onSaved={saved} />);
  await screen.findByLabelText("Which property needs the service?");
  expect(screen.getByText(/won't create a listing or listing application/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Property type"), { target: { value: "Apartment" } });
  fireEvent.change(screen.getByLabelText("Locality / area"), { target: { value: "Lohegaon" } });
  fireEvent.change(screen.getByLabelText("Building, society or property name (optional)"), {
    target: { value: "Private home" },
  });
  consentAndWork();
  await waitFor(() => expect(saved).toHaveBeenCalled());
  expect(rpc).toHaveBeenCalledWith(
    "submit_concierge_services_with_terms",
    expect.objectContaining({
      form: expect.objectContaining({
        property_id: null,
        location: "Apartment · Private home · Lohegaon",
      }),
      accepted_terms: true,
    }),
  );
  expect(rpc.mock.calls.map((c) => c[0])).toEqual([
    "customer_access",
    "customer_kind",
    "my_listings",
    "submit_concierge_services_with_terms",
  ]);
});

it("Owner can select an application-only pending property without submitting a new listing", async () => {
  ownerFixture();
  const appId = "12345678-1234-4234-8234-123456789abf";
  applications.mockResolvedValue({
    data: [
      {
        id: appId,
        ref_code: "APP-PRIVATE-01",
        title: "Awaiting approval apartment",
        locality: "Lohegaon",
        status: "under_verification",
        property_id: null,
      },
      {
        id: "12345678-1234-4234-8234-123456789ac0",
        ref_code: "APP-CONVERTED",
        title: "Already linked",
        locality: "Pune",
        status: "under_verification",
        property_id: publishedId,
      },
      {
        id: "12345678-1234-4234-8234-123456789ac1",
        ref_code: "APP-REJECTED",
        title: "Rejected property",
        locality: "Pune",
        status: "rejected",
        property_id: null,
      },
    ],
    error: null,
  });
  const saved = vi.fn();
  render(<ServiceRequestForm initial="cleaning" initialProperty={appId} onSaved={saved} />);
  const select = await screen.findByLabelText("Which property needs the service?");
  expect(select).toHaveValue("application:" + appId);
  expect(
    screen.getByRole("option", { name: /Awaiting approval apartment.*pending approval/ }),
  ).toBeTruthy();
  expect(screen.queryByRole("option", { name: /Already linked|Rejected property/ })).toBeNull();
  expect(screen.queryByLabelText("Property type")).toBeNull();
  consentAndWork();
  await waitFor(() => expect(saved).toHaveBeenCalled());
  expect(rpc).toHaveBeenCalledWith(
    "submit_concierge_services_with_terms",
    expect.objectContaining({
      form: expect.objectContaining({
        property_id: null,
        application_id: appId,
        location: "APP-PRIVATE-01, Awaiting approval apartment, Lohegaon",
      }),
    }),
  );
});
