import { act } from "react";
import { createRoot } from "react-dom/client";
import { it, expect, vi } from "vitest";
import { SellerPropertyForm } from "./SellerPropertyForm";
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  useBlocker: () => ({ status: "idle" }),
}));
const db = vi.hoisted(() => ({
  rpc: vi.fn().mockResolvedValue({ error: null }),
  remove: vi.fn(),
  createSignedUrls: vi.fn().mockResolvedValue({ data: [] }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: db.rpc,
    auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
    storage: { from: () => db },
  },
}));
it("saves a reordered seller draft separately without altering live photos or owner", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const done = vi.fn();
  try {
    await act(async () =>
      root.render(
        <SellerPropertyForm
          onCancel={vi.fn()}
          onSubmitted={done}
          revision={{ pid: "original", expected: null, listed_at: "now", restart: false }}
          initialApplication={{
            id: "original",
            title: "My apartment",
            city: "Pune",
            ref_code: "PR",
            status: "published",
            category: "residential",
            purpose: "sell",
            property_type: "Apartment",
            locality: "Kharadi",
            owner_name: "Owner",
            owner_phone: "9000000001",
            admin_notes: null,
            expected_price: 1200,
            details: { builtup_area: 980, carpet_area: 870, amenities: ["Gym"] },
            photo_paths: ["a", "b"],
          }}
        />,
      ),
    );
    async function advance() {
      await act(async () =>
        Array.from(host.querySelectorAll("button"))
          .find((button) => button.textContent?.trim() === "Continue")!
          .click(),
      );
    }
    await advance();
    await advance();
    expect(host.querySelector<HTMLInputElement>("[name=builtup_area]")?.value).toBe("980");
    await advance();
    await act(async () =>
      host
        .querySelector<HTMLButtonElement>('button[aria-label="Move Uploaded photo 2 earlier"]')!
        .click(),
    );
    await advance();
    await advance();
    await act(async () => host.querySelector<HTMLButtonElement>("button[value=draft]")!.click());
    expect(Array.from(host.querySelectorAll(":invalid"), (x) => x.outerHTML.slice(0, 150))).toEqual(
      [],
    );
    expect(db.rpc).toHaveBeenCalledWith(
      "save_revision_with_terms",
      expect.objectContaining({
        pid: "original",
        submit_review: false,
        accepted_terms: false,
        terms_version: "2027-01-02-v2",
        proposed: expect.objectContaining({
          photos: ["b", "a"],
          carpet_area: 870,
          builtup_area: 980,
          price: 1200,
          amenities: ["Gym"],
        }),
      }),
    );
    expect(db.rpc.mock.calls[0]?.[1].proposed).not.toHaveProperty("owner_phone");
    expect(db.remove).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
