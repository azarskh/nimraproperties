import { render, screen, fireEvent } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { OwnerIntakeProgress } from "./OwnerIntakeProgress";

it("keeps all six progress markers visible in one horizontal timeline and only revisits previous steps", () => {
  const onBack = vi.fn();
  render(<OwnerIntakeProgress step={2} onBack={onBack} />);
  const list = screen.getByRole("list");
  expect(list.style.gridTemplateColumns).toBe("repeat(6, minmax(0, 1fr))");
  expect(screen.getAllByRole("listitem")).toHaveLength(6);
  expect(list.querySelector('[aria-current="step"]')).not.toBeNull();
  expect(screen.getAllByRole("button")).toHaveLength(2);
  expect(screen.getByText("Step 3 of 6", { exact: true })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Step 1: Property basics, completed" }));
  expect(onBack).toHaveBeenCalledWith(0);
  expect(screen.queryByRole("button", { name: /Photos/ })).toBeNull();
});
