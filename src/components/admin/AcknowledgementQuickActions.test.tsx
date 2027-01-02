import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NIMRA_TERMS_VERSION } from "@/lib/nimra-terms";
const api = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: api }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    params,
  }: {
    to: string;
    children: React.ReactNode;
    params?: Record<string, string>;
  }) => (
    <a
      href={Object.entries(params ?? {}).reduce(
        (path, [key, value]) => path.replace("$" + key, value),
        to,
      )}
    >
      {children}
    </a>
  ),
}));
import { OwnerListingAcknowledgement } from "./OwnerListingAcknowledgement";
import { VisitAcknowledgement } from "./VisitAcknowledgement";
const ownerRow = {
  id: "a",
  record_kind: "property_application",
  record_id: "application",
  action: "property_listing_submit",
  version: NIMRA_TERMS_VERSION,
  accepted_at: "2027-01-02T12:00:00Z",
  actor_id: "owner",
  actor_role: "owner",
  source: "website",
  assisted: false,
  subject_owner_contact_id: "contact",
  subject_owner_user_id: "owner",
  subject_matches_current_owner: true,
};
const ownerProps = {
  recordKind: "property_application" as const,
  recordId: "application",
  ownerUserId: "owner",
  ownerContactId: "contact",
  title: "Test property",
  reference: "NP-1",
  status: "pending_review",
  compact: true,
};
beforeEach(() => {
  api.rpc.mockReset();
  api.from.mockReset().mockImplementation((name: string) => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({
          error: null,
          data:
            name === "seller_contacts"
              ? {
                  full_name: "Asha",
                  email: "owner@example.com",
                  phone: "+919999999999",
                  whatsapp: null,
                  auth_user_id: "owner",
                }
              : { full_name: "Asha", email: "owner@example.com", phone: "+919999999999" },
        }),
      }),
    }),
  }));
});
describe("Overview acknowledgement actions", () => {
  it("prepares the linked recipient's compact draft without displaying raw contact details or forcing new consent", async () => {
    api.rpc.mockResolvedValue({ error: null, data: [ownerRow] });
    render(<OwnerListingAcknowledgement {...ownerProps} />);
    await screen.findByText(/Current Terms accepted/);
    expect(screen.queryByText("owner@example.com")).not.toBeInTheDocument();
    expect(screen.queryByText("+919999999999")).not.toBeInTheDocument();
    expect(screen.queryByText(/prepare private listing link/i)).not.toBeInTheDocument();
    const href = screen.getByRole("link", { name: "Email acknowledgement" }).getAttribute("href")!;
    const draft = new URL(href);
    expect(draft.protocol).toBe("mailto:");
    expect(draft.pathname).toBe("owner@example.com");
    expect(screen.getByRole("link", { name: "Email acknowledgement" })).not.toHaveAttribute(
      "target",
    );
    expect(screen.getAllByRole("link", { name: "WhatsApp acknowledgement" })).toHaveLength(1);
    expect(draft.searchParams.get("body")).toContain(NIMRA_TERMS_VERSION);
    expect(draft.searchParams.get("body")).not.toContain(
      "We can share a secure prefilled listing review link",
    );
    expect(api.rpc).toHaveBeenCalledWith("admin_nimra_terms", {
      record_kind: "property_application",
      record_id: "application",
    });
  });
  it("offers the private listing review path for stale/missing consent without creating or rotating a link", async () => {
    api.rpc.mockResolvedValue({
      error: null,
      data: [{ ...ownerRow, subject_matches_current_owner: false }],
    });
    render(<OwnerListingAcknowledgement {...ownerProps} />);
    await screen.findByText("Current Owner consent not recorded");
    expect(screen.getByRole("link", { name: /prepare private listing link/i })).toHaveAttribute(
      "href",
      "/admin/applications/application",
    );
    const draft = new URL(
      screen.getByRole("link", { name: "WhatsApp acknowledgement" }).getAttribute("href")!,
    );
    expect(draft.searchParams.get("text")).not.toContain("You acknowledged");
    expect(draft.searchParams.get("text")).toContain("secure prefilled listing review link");
    expect(api.rpc).toHaveBeenCalledTimes(1);
  });
  it("renders real requested-visit acknowledgements with neutral absence of consent and no phone text", async () => {
    api.rpc.mockResolvedValue({ error: null, data: [] });
    render(
      <VisitAcknowledgement
        compact
        row={{
          id: "visit",
          reference: "SV-1",
          property_title: "Home",
          locality: "Dhanori",
          seeker_name: "Seeker",
          seeker_email: "seeker@example.com",
          seeker_phone: "+918888888888",
          starts_at: null,
          ends_at: null,
          status: "requested",
        }}
      />,
    );
    await screen.findByText("Consent not recorded");
    expect(screen.queryByText("+918888888888")).not.toBeInTheDocument();
    const url = new URL(
      screen.getByRole("link", { name: "Email acknowledgement" }).getAttribute("href")!,
    );
    expect(url.searchParams.get("body")).toContain("received your request");
    expect(url.searchParams.get("body")).not.toContain("is confirmed.");
    expect(url.searchParams.get("body")).not.toContain("acceptance of Nimra");
    expect(api.rpc).toHaveBeenCalledWith("admin_nimra_terms", {
      record_kind: "visit",
      record_id: "visit",
    });
  });
});
