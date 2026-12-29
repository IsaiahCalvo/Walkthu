// @vitest-environment jsdom
// Walkthru #951 (suite keyboard pass, Dec 8): Escape on New / Import sent
// focus to the page, Tab left the dialog once a round, and the View card's
// first Tab landed on the page. Focus now goes back to the button that
// opened the dialog, Tab wraps inside it, and the View card comes after its
// button, so Tab from View goes into it.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPortal } from "react-dom";
import { useDialogFocus, useModalTrap, useTabKeptIn } from "./dialog-focus";
import { useLightPopover } from "./dismiss-rules";
import { tabStops } from "./menu-keyboard";
import { ZoomFitMenu } from "@/components/viewer/zoom-fit-menu";

vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => ["view-strip", "page-grid", "dark-pages"].includes(key),
}));

afterEach(cleanup);

function Dialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const keepFocus = useDialogFocus(ref);
  return (
    <div ref={ref} role="dialog" aria-label="New" onKeyDown={keepFocus}>
      <button type="button" onClick={onClose}>Close</button>
      <input aria-label="Name" />
      <button type="button" disabled>Busy</button>
      <button type="button">Plot</button>
    </div>
  );
}

it("closes on Escape when the button that had focus turned off (KAL-1017)", () => {
  const onClose = vi.fn();
  function Working() {
    const ref = useRef<HTMLDivElement>(null);
    const keepFocus = useDialogFocus(ref);
    const [busy, setBusy] = useState(false);
    return (
      <div ref={ref} role="dialog" aria-label="Move" onKeyDown={(event) => (event.key === "Escape" ? onClose() : keepFocus(event))}>
        <button type="button" disabled={busy} onClick={() => setBusy(true)}>Move here</button>
      </div>
    );
  }
  render(<Working />);
  const move = screen.getByText("Move here");
  // A browser drops focus on the page when the button turns off; jsdom doesn't.
  move.focus();
  move.blur();
  fireEvent.click(move);
  expect(document.activeElement).toBe(document.body);
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(onClose).toHaveBeenCalledTimes(1);
});

function Opener() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>New / Import</button>
      <button type="button">Next on the page</button>
      {open ? <Dialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

describe("a dialog keeps focus (#951)", () => {
  it("wraps Tab and Shift+Tab inside it", () => {
    render(<Opener />);
    const opener = screen.getByRole("button", { name: "New / Import" });
    opener.focus();
    fireEvent.click(opener);
    const close = screen.getByRole("button", { name: "Close" });
    const plot = screen.getByRole("button", { name: "Plot" });
    plot.focus();
    fireEvent.keyDown(plot, { key: "Tab" });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(plot);
  });

  it("leaves a Tab in the middle to the browser", () => {
    render(<Opener />);
    fireEvent.click(screen.getByRole("button", { name: "New / Import" }));
    const close = screen.getByRole("button", { name: "Close" });
    close.focus();
    const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    close.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it("gives focus back to the button that opened it when it goes", () => {
    render(<Opener />);
    const opener = screen.getByRole("button", { name: "New / Import" });
    opener.focus();
    fireEvent.click(opener);
    screen.getByRole("button", { name: "Plot" }).focus();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});

describe("a native modal dialog (#951, tester on 956)", () => {
  it("is closed before focus goes back, since the page behind an open modal takes no focus", () => {
    function Modal({ onClose }: { onClose: () => void }) {
      const ref = useRef<HTMLDialogElement>(null);
      useDialogFocus(ref);
      return <dialog ref={ref} open><button type="button" onClick={onClose}>Close</button></dialog>;
    }
    function Page() {
      const [open, setOpen] = useState(true);
      return <>{open ? <Modal onClose={() => setOpen(false)} /> : null}</>;
    }
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();
    const closed: string[] = [];
    const close = HTMLDialogElement.prototype.close;
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
      closed.push(document.activeElement === opener ? "focus already back" : "closed first");
      this.open = false;
    };
    try {
      render(<Page />);
      const button = screen.getByRole("button", { name: "Close" });
      button.focus();
      fireEvent.click(button);
      expect(closed).toEqual(["closed first"]);
      expect(document.activeElement).toBe(opener);
    } finally {
      HTMLDialogElement.prototype.close = close;
      opener.remove();
    }
  });
});

describe("where focus lands in a modal dialog (KAL-1001)", () => {
  function Modal({ children }: { children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null);
    useModalTrap(ref);
    return <div ref={ref} role="dialog"><button type="button">Close</button>{children}</div>;
  }

  it("goes to the first field, so a Rename box can be typed in at once", () => {
    render(<Modal><input aria-label="Name" /></Modal>);
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Name" }));
  });

  it("goes to the marked control when there is one, else to the first button", () => {
    const { unmount } = render(<Modal><input aria-label="Name" /><button type="button" data-autofocus="">Save</button></Modal>);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Save" }));
    unmount();
    render(<Modal><button type="button">OK</button></Modal>);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" }));
  });
});

describe("the View card comes after its button (#951)", () => {
  it("so the first Tab from View goes into the card", async () => {
    const { container } = render(
      <ZoomFitMenu zoomMode="fit-page" placement="floating" railOpen={false} onFitPage={vi.fn()} onFitWidth={vi.fn()} onFitHeight={vi.fn()} />,
    );
    await act(async () => {});
    const view = screen.getByRole("button", { name: "View" });
    fireEvent.click(view);
    await act(async () => {});
    const card = screen.getByRole("dialog", { name: "View" });
    const stops = tabStops(container as HTMLElement);
    const next = stops[stops.indexOf(view) + 1];
    expect(next).toBeTruthy();
    expect(card.contains(next!)).toBe(true);
  });
});

describe("a modal trap and a list portaled out of the dialog (KAL-945)", () => {
  function TrapDialog() {
    const ref = useRef<HTMLDivElement>(null);
    useModalTrap(ref);
    const [listOpen, setListOpen] = useState(false);
    const list = useRef<HTMLDivElement>(null);
    useLightPopover(listOpen, { refs: [list], close: () => setListOpen(false) });
    return (
      <>
        <div ref={ref} role="dialog" aria-label="Move">
          <button type="button" onClick={() => setListOpen(true)}>Pick a project</button>
          <button type="button">Move</button>
        </div>
        {listOpen
          ? createPortal(
              <div ref={list} role="listbox" aria-label="Projects">
                <button type="button">Office</button>
                <button type="button">Shop</button>
              </div>,
              document.body,
            )
          : null}
      </>
    );
  }

  it("leaves Tab inside the open list to the list, and pulls focus on the page back in", () => {
    render(<TrapDialog />);
    fireEvent.click(screen.getByText("Pick a project"));
    const office = screen.getByText("Office");
    office.focus();
    const inList = fireEvent.keyDown(office, { key: "Tab" });
    expect(inList).toBe(true);
    expect(document.activeElement).toBe(office);

    (document.activeElement as HTMLElement).blur();
    const onPage = fireEvent.keyDown(document.body, { key: "Tab" });
    expect(onPage).toBe(false);
    expect(document.activeElement).toBe(screen.getByText("Pick a project"));
  });
});

describe("useTabKeptIn", () => {
  function Photo() {
    const ref = useRef<HTMLDivElement>(null);
    return (
      <div ref={ref} role="dialog" aria-label="Photo 1 of 1" onKeyDown={useTabKeptIn(ref)}>
        <button type="button">Close media viewer</button>
      </div>
    );
  }

  it("keeps Tab on the only button of a window", () => {
    render(<Photo />);
    const close = screen.getByText("Close media viewer");
    close.focus();
    expect(fireEvent.keyDown(close, { key: "Tab" })).toBe(false);
    expect(fireEvent.keyDown(close, { key: "Tab", shiftKey: true })).toBe(false);
    expect(document.activeElement).toBe(close);
  });
});
