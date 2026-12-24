// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ApplyToPagesDialog } from "./apply-to-pages-dialog";

afterEach(cleanup);

function open(pageCount = 8) {
  const onApply = vi.fn();
  const onClose = vi.fn();
  render(<ApplyToPagesDialog pageCount={pageCount} sourcePage={2} markCount={1} onApply={onApply} onClose={onClose} />);
  const apply = () => fireEvent.submit(screen.getByRole("dialog", { name: "Apply to pages" }));
  return { onApply, onClose, apply };
}

it("puts copies on every page but the mark's own", () => {
  const { onApply, onClose, apply } = open();
  apply();
  expect(onApply).toHaveBeenCalledWith([1, 3, 4, 5, 6, 7, 8]);
  expect(onClose).toHaveBeenCalled();
});

it("takes typed pages, and stays open on ones that don't exist", () => {
  const { onApply, onClose, apply } = open();
  fireEvent.click(screen.getByRole("radio", { name: "Pages" }));
  const pages = screen.getByRole("textbox", { name: "Pages" });
  fireEvent.change(pages, { target: { value: "20" } });
  apply();
  expect(onApply).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.change(pages, { target: { value: "2-4, 8" } });
  apply();
  expect(onApply).toHaveBeenCalledWith([3, 4, 8]);
});
