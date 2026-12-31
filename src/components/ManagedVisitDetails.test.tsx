import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ManagedVisitDetails } from "./ManagedVisitDetails";
import type { ManagedVisitStop } from "@/lib/managed-visits";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

const freeStop: ManagedVisitStop = {
  appointment_id: "free-fixture",
  position: 1,
  reference: "QA",
  title: "Synthetic property",
  locality: "Dhanori",
  start: "2035-01-01T05:30:00Z",
  finish: "2035-01-01T06:00:00Z",
  access_status: "confirmed",
  access_version: "access-fixture",
  status: "awaiting_confirmation",
  duration_minutes: 30,
  grouping_approved: false,
  free_guided_visit: true,
  fee_paise: 0,
};

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: null });
});

it("presents a proposed time without loading checkout for a free visit", () => {
  render(<ManagedVisitDetails stops={[freeStop]} role="buyer" onChange={vi.fn()} />);

  expect(screen.getByText(/free guided visit/i)).toBeInTheDocument();
  expect(screen.getByText(/confirm schedule/i)).toHaveAttribute("aria-current", "step");
  expect(screen.getByText(/Dhanori ·/)).toBeInTheDocument();
  expect(screen.queryByText(/proposal and terms|quoted fee|payment/i)).not.toBeInTheDocument();
  expect(rpc).not.toHaveBeenCalled();
});

it("keeps an original paid booking on its legacy terms and payment path", async () => {
  render(
    <ManagedVisitDetails
      stops={[{ ...freeStop, free_guided_visit: false, fee_paise: 15000 }]}
      role="buyer"
      onChange={vi.fn()}
    />,
  );

  await waitFor(() => {
    expect(rpc).toHaveBeenCalledWith("managed_visit_terms", { appointment: "free-fixture" });
    expect(rpc).toHaveBeenCalledWith("managed_visit_payment_status", {
      appointment: "free-fixture",
    });
  });
  expect(screen.queryByText(/free guided visit/i)).not.toBeInTheDocument();
});
