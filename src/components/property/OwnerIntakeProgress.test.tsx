import { render, screen, fireEvent } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { OwnerIntakeProgress } from "./OwnerIntakeProgress";

it("keeps all five progress markers visible in one horizontal timeline and only revisits previous steps", () => {
  const onBack = vi.fn();
  render(<OwnerIntakeProgress step={2} onBack={onBack} />);
  const list = screen.getByRole("list");
  expect(list.className).toContain("grid-cols-5");
  expect(screen.getAllByRole("listitem")).toHaveLength(5);
  expect(list.querySelector('[aria-current="step"]')).not.toBeNull();
  expect(screen.getAllByRole("button")).toHaveLength(2);
  expect(screen.getByText("Step 3 of 5", { exact: true })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Step 1: Property basics, completed" }));
  expect(onBack).toHaveBeenCalledWith(0);
  expect(screen.queryByRole("button", { name: /Photos/ })).toBeNull();
});
