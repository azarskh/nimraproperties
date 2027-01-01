import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { PropertyPhotoPlaceholder } from "./PropertyPhotoPlaceholder";

it("labels actual missing photos transparently and displays real configuration", () => {
  const { container } = render(
    <PropertyPhotoPlaceholder
      property={{ category: "residential", property_type: "Apartment", bhk: "2 BHK" }}
    />,
  );
  expect(screen.getByText("Photos coming soon")).toBeInTheDocument();
  expect(screen.getByText("2 BHK Apartment")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: /not a property photograph/ })).toHaveAttribute(
    "data-motif",
    "apartment",
  );
  expect(container.querySelector("img")).toBeNull();
});

it("uses category-specific motifs without inventing a configuration", () => {
  const { rerender } = render(
    <PropertyPhotoPlaceholder
      property={{ category: "commercial", property_type: "Office", bhk: "Not applicable" }}
      size="detail"
    />,
  );
  expect(screen.getByText("Office")).toBeInTheDocument();
  expect(screen.getByRole("img")).toHaveAttribute("data-motif", "commercial");
  rerender(
    <PropertyPhotoPlaceholder
      property={{ category: "residential", property_type: "Independent House", bhk: "3 BHK" }}
      size="compact"
    />,
  );
  expect(screen.getByText("3 BHK Independent House")).toBeInTheDocument();
  expect(screen.getByRole("img")).toHaveAttribute("data-motif", "house");
  rerender(
    <PropertyPhotoPlaceholder
      property={{ category: "plot", property_type: "Plot", bhk: null }}
      size="thumbnail"
    />,
  );
  expect(screen.getByRole("img")).toHaveAttribute("data-motif", "plot");
  expect(screen.getByText("Photos coming soon")).toBeInTheDocument();
});
