import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import VariantNotesIndicator from "./variantNotesIndicator";

const label = "Variant notes available — open details";

it.each([undefined, null, "", " \n\t "])(
  "omits the document button for blank notes (%p)",
  (notes) => {
    render(<VariantNotesIndicator record={{ uid: "event-1", notes }} onOpen={jest.fn()} label={label} />);
    expect(screen.queryByRole("button", { name: label })).not.toBeInTheDocument();
  },
);

it("previews populated variant notes as text and opens that variant in detail mode", async () => {
  const record = { uid: "event-1", notes: "Review this variant\n<script>not markup</script>" };
  const onOpen = jest.fn();
  render(<VariantNotesIndicator record={record} onOpen={onOpen} label={label} />);
  const button = screen.getByRole("button", { name: label });

  fireEvent.mouseOver(button);
  const tooltip = await screen.findByRole("tooltip");
  expect(tooltip).toHaveTextContent("Review this variant <script>not markup</script>");
  expect(tooltip.querySelector("script")).toBeNull();

  fireEvent.click(button);
  expect(onOpen).toHaveBeenCalledTimes(1);
  expect(onOpen).toHaveBeenCalledWith(record, "detail");
});

it("updates the document button when effective notes are saved or cleared", () => {
  const onOpen = jest.fn();
  const { rerender } = render(<VariantNotesIndicator record={{ uid: "event-1" }} onOpen={onOpen} label={label} />);
  expect(screen.queryByRole("button", { name: label })).not.toBeInTheDocument();

  rerender(<VariantNotesIndicator record={{ uid: "event-1", notes: "Saved note" }} onOpen={onOpen} label={label} />);
  expect(screen.getByRole("button", { name: label })).toBeInTheDocument();

  rerender(<VariantNotesIndicator record={{ uid: "event-1", notes: "" }} onOpen={onOpen} label={label} />);
  expect(screen.queryByRole("button", { name: label })).not.toBeInTheDocument();
});
