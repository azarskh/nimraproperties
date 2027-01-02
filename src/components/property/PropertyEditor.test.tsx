import { it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { PropertyEditor } from "./PropertyEditor";
import type { Tables } from "@/integrations/supabase/types";
import { parsePhotoMetadata, amenitiesByCategory } from "@/lib/property-listing";
const db = vi.hoisted(() => ({ update: vi.fn(), remove: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => db, storage: { from: () => db } },
}));
it("keeps the category with its path and only the first photo as cover", () => {
  const photos = parsePhotoMetadata(
    [
      { path: "a", category: "Kitchen", is_cover: true },
      { path: "b", category: "Kitchen" },
    ],
    ["b", "a"],
  );
  expect(photos.map((p) => [p.category, p.is_cover])).toEqual([
    ["Kitchen", true],
    ["Kitchen", false],
  ]);
  expect(amenitiesByCategory(["Gym"])).toHaveLength(1);
});
it("edits price and cover without sending ownership fields or deleting retained photos", async () => {
  const saved = vi.fn();
  const q = {
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ error: null }),
  };
  db.update.mockReturnValue(q);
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
  await act(async () =>
    root.render(
      <PropertyEditor
        listing={
          {
            id: "one",
            category: "residential",
            title: "Flat",
            property_type: "Apartment",
            locality: "Kharadi",
            city: "Pune",
            purpose: "sell",
            price: 100,
            photos: ["a", "b"],
            amenities: ["Gym"],
            updated_at: "now",
          } as Tables<"properties">
        }
        urls={[]}
        close={vi.fn()}
        saved={saved}
      />,
    ),
  );
  host.querySelector<HTMLInputElement>('[name="price"]')!.value = "90";
  const click = async (label: string) => {
    await act(async () =>
      Array.from(host.querySelectorAll("button"))
        .find((b) => b.textContent === label)!
        .click(),
    );
  };
  await click("Make cover");
  for (let step = 0; step < 5; step++) await click("Continue");
  await click("Save changes");
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  expect(saved).toHaveBeenCalled();
  const patch = db.update.mock.calls[0]![0];
  expect(patch).toMatchObject({ price: 90, photos: ["b", "a"], amenities: ["Gym"] });
  expect(patch).not.toHaveProperty("seller_user_id");
  expect(patch).not.toHaveProperty("ref_code");
  expect(q.eq).toHaveBeenCalledWith("updated_at", "now");
  expect(db.remove).not.toHaveBeenCalled();
});
