// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DialogScrim } from "./dialog-presence";
import { openDialogCount } from "@/lib/dialog-focus";
import { useLightPopover } from "@/lib/dismiss-rules";

afterEach(async () => {
  cleanup();
  await Promise.resolve();
  document.body.innerHTML = "";
});

function escape() {
  const target = document.activeElement ?? document.body;
  fireEvent.keyDown(target, { key: "Escape" });
}

function tab(shift = false) {
  // jsdom moves no focus on Tab: the trap does it, or nothing does.
  const target = document.activeElement ?? document.body;
  fireEvent.keyDown(target, { key: "Tab", shiftKey: shift });
}

function Dialog({ label, onClose, busy = false }: { label: string; onClose?: () => void; busy?: boolean }) {
  return (
    <DialogScrim onClose={onClose} busy={busy}>
      <div role="dialog" aria-modal="true" aria-label={label}>
        <button type="button">{`${label} first`}</button>
        <button type="button">{`${label} last`}</button>
      </div>
    </DialogScrim>
  );
}

function Opener({ children }: { children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        open
      </button>
      {open ? children(() => setOpen(false)) : null}
    </>
  );
}

describe("the dialog shell keeps Survey's DialogCard rules (DialogScrim)", () => {
  it("moves focus in, wraps Tab inside, and gives focus back to the opener when it goes", async () => {
    render(<Opener>{(close) => <Dialog label="Versions" onClose={close} />}</Opener>);
    const opener = screen.getByText("open");
    opener.focus();
    await act(async () => opener.click());
    expect(openDialogCount()).toBe(1);
    expect(document.activeElement).toBe(screen.getByText("Versions first"));
    tab(true);
    expect(document.activeElement).toBe(screen.getByText("Versions last"));
    tab();
    expect(document.activeElement).toBe(screen.getByText("Versions first"));
    await act(async () => escape());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(openDialogCount()).toBe(0);
    expect(document.activeElement).toBe(opener);
  });

  it("brings focus back inside when it was left on the page", async () => {
    render(<Dialog label="Share" onClose={() => {}} />);
    (document.activeElement as HTMLElement | null)?.blur();
    tab();
    expect(document.activeElement).toBe(screen.getByText("Share first"));
  });

  it("never closes on Escape while busy", async () => {
    const onClose = vi.fn();
    render(<Dialog label="Save" onClose={onClose} busy />);
    await act(async () => escape());
    expect(onClose).not.toHaveBeenCalled();
  });

  it("R5: Escape closes only the topmost of two dialogs", async () => {
    const lower = vi.fn();
    const upper = vi.fn();
    render(
      <>
        <Dialog label="Save" onClose={lower} />
        <Dialog label="Confirm" onClose={upper} />
      </>,
    );
    await act(async () => escape());
    expect(upper).toHaveBeenCalledTimes(1);
    expect(lower).not.toHaveBeenCalled();
  });

  it("R5: a popover left open under a dialog does not take the dialog's Escape", async () => {
    const menuClosed = vi.fn();
    const dialogClosed = vi.fn();
    function Menu() {
      const ref = useRef<HTMLDivElement>(null);
      useLightPopover(true, { refs: [ref], close: menuClosed });
      return <div ref={ref}>menu</div>;
    }
    render(
      <>
        <Menu />
        <Dialog label="Save" onClose={dialogClosed} />
      </>,
    );
    await act(async () => escape());
    expect(dialogClosed).toHaveBeenCalledTimes(1);
    expect(menuClosed).not.toHaveBeenCalled();
  });

  it("leaves Escape to a dialog that handles it itself (no onClose)", async () => {
    const own = vi.fn();
    const under = vi.fn();
    render(
      <>
        <Dialog label="Save" onClose={under} />
        <DialogScrim>
          <div role="alertdialog" aria-modal="true" tabIndex={-1} onKeyDown={(event) => event.key === "Escape" && own()}>
            <button type="button">Keep</button>
          </div>
        </DialogScrim>
      </>,
    );
    screen.getByText("Keep").focus();
    await act(async () => escape());
    expect(own).toHaveBeenCalledTimes(1);
    expect(under).not.toHaveBeenCalled();
  });
});
