import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { RepresentativePhotoLabel, isRepresentativePhoto } from "./RepresentativePhotoLabel";

it("shows an explicit disclosure only for representative storage paths", () => {
  const { rerender } = render(
    <RepresentativePhotoLabel path="representative/property/image.jpg" />,
  );
  expect(screen.getByText("Representative image")).toBeInTheDocument();
  expect(screen.getByText(/not an actual photograph/)).toBeInTheDocument();
  rerender(<RepresentativePhotoLabel path="owner/actual-image.jpg" />);
  expect(screen.queryByText("Representative image")).toBeNull();
  expect(isRepresentativePhoto(undefined)).toBe(false);
  expect(isRepresentativePhoto("actual/representative.jpg")).toBe(false);
  expect(isRepresentativePhoto("representative/example.jpg")).toBe(true);
});
