import { render, screen, fireEvent } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { SearchBar } from "./SearchBar";
const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate, useSearch: () => ({}) }));
it("uses the three hero purpose tabs and retains their selection in the real properties route", () => {
  render(<SearchBar hero />);
  expect(screen.getByRole("button", { name: "Buy" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Rent" }));
  fireEvent.change(screen.getByLabelText("Location or society"), {
    target: { value: "Dhanori" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Search properties" }));
  expect(navigate).toHaveBeenCalledTimes(1);
  const args = navigate.mock.calls[0]![0];
  expect(args.to).toBe("/properties");
  expect(args.search({ page: 3 })).toMatchObject({
    q: "Dhanori",
    purpose: "rent",
    page: undefined,
  });
});
