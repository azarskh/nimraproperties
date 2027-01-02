import { render, screen, fireEvent } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { ServiceQueueToolbar } from "./ServiceQueueToolbar";
it("keeps one list/calendar switch and filter control, hides list-only filters in calendar", () => {
  const onView = vi.fn(),
    onQuery = vi.fn();
  const { rerender } = render(
    <ServiceQueueToolbar
      view="list"
      onView={onView}
      query=""
      onQuery={onQuery}
      filters={<button>Filters</button>}
      filterCount={1}
      summary="All requests"
    />,
  );
  expect(screen.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.change(screen.getByRole("textbox", { name: "Search requests" }), {
    target: { value: "paint" },
  });
  expect(onQuery).toHaveBeenCalledWith("paint");
  fireEvent.click(screen.getByRole("button", { name: "Calendar" }));
  expect(onView).toHaveBeenCalledWith("calendar");
  rerender(
    <ServiceQueueToolbar
      view="calendar"
      onView={onView}
      query=""
      onQuery={onQuery}
      filters={<button>Filters</button>}
      filterCount={1}
    />,
  );
  expect(screen.queryByRole("textbox", { name: "Search requests" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Filters" })).toBeNull();
  expect(screen.getByRole("button", { name: "Calendar" })).toHaveAttribute("aria-pressed", "true");
});
