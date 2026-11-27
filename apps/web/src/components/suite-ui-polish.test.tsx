// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FIELD } from "./upload/home/home-control-classes";
import { SessionRow } from "./upload/home/settings-controls-primitives";
import { Dropzone } from "./upload/dropzone";
import { LayersPanel } from "./viewer/floor-rail-layers-panel";
import { FillControl } from "./viewer/annotation-tool-dock";

vi.mock("@/app/actions/annotation-layer-actions", () => ({
  saveAnnotationLayersAction: vi.fn(async () => ({ ok: true })),
}));

describe("SUITE-RULES.md UI polish regressions", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("uses readable --text-muted for enabled FIELD placeholders and reserves --text-off for disabled", () => {
    expect(FIELD).toContain("placeholder:text-[var(--text-muted)]");
    expect(FIELD).toContain("disabled:placeholder:text-[var(--text-off)]");
    expect(FIELD).not.toMatch(/(?<!disabled:)placeholder:text-\[var\(--text-off\)\]/);
  });

  it("renders LayersPanel radio controls with no nested interactive buttons or inputs", () => {
    render(<LayersPanel walkthroughId="walk-layers-test" />);

    const radios = screen.getAllByRole("radio");
    expect(radios.length).toBeGreaterThan(0);
    for (const radio of radios) {
      expect(radio.querySelector("button, input, a, select")).toBeNull();
    }

    const hideBtn = screen.getByRole("button", { name: "Hide Default layer" });
    expect(hideBtn.closest('[role="radio"]')).toBeNull();
  });

  it("renders Dropzone browse button without nested file input or remove button, and disables hover when disabled", () => {
    const onFilePicked = vi.fn();
    const { container, rerender } = render(
      <Dropzone variant="home" onFilePicked={onFilePicked} />,
    );

    const browseButton = screen.getByRole("button", {
      name: "Choose walkthrough floor plan file",
    });
    expect(browseButton.querySelector("button, input, a, select")).toBeNull();

    const fileInput = container.querySelector('input[type="file"]');
    expect(fileInput).not.toBeNull();
    fireEvent.change(fileInput!, {
      target: {
        files: [new File(["pdf"], "site-plan.pdf", { type: "application/pdf" })],
      },
    });

    const removeButton = screen.getByRole("button", { name: "Remove file" });
    expect(removeButton.closest("button")).toBe(removeButton);
    expect(browseButton.contains(removeButton)).toBe(false);

    rerender(<Dropzone variant="home" onFilePicked={onFilePicked} disabled />);
    const disabledZone = screen.getByTestId("dropzone");
    expect(disabledZone.className).toContain("cursor-not-allowed");
    expect(disabledZone.className).not.toContain("hover:bg-");
    expect(browseButton).toBeDisabled();
  });

  it("marks FillControl color swatches with data-plain-states and suppresses hover on disabled opacity buttons", () => {
    render(
      <FillControl
        color={undefined}
        opacity={0.3}
        onChange={vi.fn()}
        placement="floating"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Fill: none" }));

    const swatches = screen.getAllByRole("option");
    expect(swatches.length).toBeGreaterThan(0);
    for (const swatch of swatches) {
      expect(swatch).toHaveAttribute("data-plain-states", "");
    }

    const opacityBtn = screen.getByRole("button", { name: "Fill opacity 30%" });
    expect(opacityBtn).toBeDisabled();
    expect(opacityBtn.className).toContain("enabled:hover:bg-[var(--bg-elev-2)]");
    expect(opacityBtn.className).toContain("disabled:cursor-not-allowed");
  });

  it("prevents narrow-viewport horizontal overflow in SessionRow", () => {
    const { container } = render(
      <SessionRow
        device="This browser"
        meta="very.long.email.address.for.field.inspector@contractor-company.example.com"
        when="Active now"
        current
      />,
    );

    const row = container.firstElementChild as HTMLElement;
    expect(row.style.gridTemplateColumns).toBe("minmax(0, 1fr) auto auto");
    const emailEl = screen.getByText(/very\.long\.email/);
    expect(emailEl.className).toContain("break-words");
    expect(emailEl.parentElement?.className).toContain("min-w-0");
  });
});
