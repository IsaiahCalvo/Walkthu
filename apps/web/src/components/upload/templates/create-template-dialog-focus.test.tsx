// @vitest-environment jsdom

import { StrictMode, useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CreateTemplateForm } from "./template-navigation";

function Page() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>New template</button>
      <button type="button">Behind</button>
      {open ? <CreateTemplateForm name="" pending={false} onNameChange={() => {}} onCancel={() => setOpen(false)} onCreate={() => {}} /> : null}
    </>
  );
}

describe("New template dialog keeps Walkthru's dialog focus rule (#951)", () => {
  afterEach(() => cleanup());

  it("wraps Tab inside, closes on Escape from any control, and gives focus back to New template", () => {
    render(<StrictMode><Page /></StrictMode>);
    const opener = screen.getByRole("button", { name: "New template" });
    opener.focus();
    fireEvent.click(opener);
    const field = screen.getByLabelText("Name your template");
    expect(document.activeElement).toBe(field);
    const cancel = screen.getByRole("button", { name: "Cancel" });
    cancel.focus();
    // Create is disabled with no name, so Cancel is the last stop: Tab wraps
    // to the ×, the first one.
    fireEvent.keyDown(cancel, { key: "Tab" });
    const close = screen.getByRole("button", { name: "Close" });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(cancel);
    fireEvent.keyDown(cancel, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});
