// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CreateTemplateForm } from "./template-navigation";

describe("New template (KAL-917): a dialog, so the cards never move", () => {
  afterEach(() => cleanup());

  it("names the template in a dialog with the field focused", () => {
    render(<CreateTemplateForm name="" pending={false} onNameChange={() => {}} onCancel={() => {}} onCreate={() => {}} />);
    const dialog = screen.getByRole("dialog", { name: "New template" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement).toBe(screen.getByLabelText("Name your template"));
    expect((screen.getByRole("button", { name: "Create" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("creates on Enter, cancels on Escape and on a click outside", () => {
    const onCreate = vi.fn();
    const onCancel = vi.fn();
    render(<CreateTemplateForm name="Lighting" pending={false} onNameChange={() => {}} onCancel={onCancel} onCreate={onCreate} />);
    const field = screen.getByLabelText("Name your template");
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onCreate).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(field, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.mouseDown(screen.getByRole("dialog").parentElement!);
    expect(onCancel).toHaveBeenCalledTimes(2);
    fireEvent.mouseDown(screen.getByRole("dialog"));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});
