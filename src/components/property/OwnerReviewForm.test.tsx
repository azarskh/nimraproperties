import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Route } from "@/routes/listing-review.$reviewId";

const reviewId = "11111111-1111-4111-8111-111111111111";
const token = "a".repeat(64);
const api = vi.hoisted(() => ({ rpc: vi.fn(), auth: { getSession: vi.fn() } }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (configuration: { component: unknown }) => ({
    ...configuration,
    useParams: () => ({ reviewId: "11111111-1111-4111-8111-111111111111" }),
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: api }));
vi.mock("@/components/public/PublicLayout", () => ({
  PublicLayout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/lib/visual-preview", () => ({ visualPreview: false }));
vi.mock("@/components/property/OwnerReviewMedia", () => ({
  OwnerReviewMedia: () => <div>Photos</div>,
}));
const listing = {
  title: "Garden home",
  locality: "Dhanori",
  city: "Pune",
  property_type: "Apartment",
  category: "residential",
  price: 5000000,
  purpose: "sell",
  bhk: "2 BHK",
  description: null,
  furnishing: "Unfurnished",
  parking: null,
  carpet_area: 700,
  builtup_area: 800,
  amenities: ["Lift"],
  maintenance: null,
  deposit: null,
  possession_status: "Ready to Move",
  listing_terms: {},
  price_negotiable: false,
  private_pricing: { minimum: 4900000 },
  visit_availability: {},
};

function setup(role: string) {
  window.history.replaceState(null, "", "#" + token);
  api.rpc.mockReset();
  api.auth.getSession.mockResolvedValue({
    data: { session: role === "guest" ? null : { user: { id: "fake" } } },
    error: null,
  });
  api.rpc.mockImplementation((name: string) => {
    if (name === "customer_kind") return Promise.resolve({ data: role, error: null });
    if (name === "open_concierge_listing_review")
      return Promise.resolve({
        data: { status: "awaiting_owner", revision: 1, listing },
        error: null,
      });
    return Promise.resolve({ error: null });
  });
  const Component =
    Route.options?.component ?? (Route as unknown as { component: React.ComponentType }).component;
  render(<Component />);
}

it("submits only changed property data and permission in one Owner review call", async () => {
  setup("guest");
  const title = await screen.findByLabelText("Property title");
  fireEvent.change(title, { target: { value: "Garden home revised" } });
  for (let step = 0; step < 5; step++)
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  fireEvent.click(screen.getByLabelText(/I have authority to list/));
  expect(
    screen.getByRole("button", { name: /Save changes and submit for Nimra approval/ }),
  ).toHaveProperty("disabled", true);
  fireEvent.click(screen.getByLabelText(/I have read and agree to Nimra/));
  fireEvent.click(
    screen.getByRole("button", { name: /Save changes and submit for Nimra approval/ }),
  );
  await waitFor(() =>
    expect(api.rpc).toHaveBeenCalledWith("submit_concierge_owner_review_with_terms", {
      terms_version: "2027-01-03-v3",
      accepted_terms: true,
      review: reviewId,
      token,
      patch: { title: "Garden home revised" },
      notes: "",
      permission: true,
      expected_revision: 1,
    }),
  );
  expect(screen.queryByText("Private pricing notes")).toBeNull();
  expect(api.rpc).not.toHaveBeenCalledWith("customer_kind");
});

it("keeps Admin preview read-only even when the private token is present", async () => {
  setup("admin");
  expect((await screen.findByLabelText("Property title")).closest("fieldset")?.disabled).toBe(true);
  expect(
    screen.queryByRole("button", { name: /Save changes and submit for Nimra approval/ }),
  ).toBeNull();
});
