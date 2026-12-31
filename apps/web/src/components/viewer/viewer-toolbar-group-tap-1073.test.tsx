// @vitest-environment jsdom
// KAL-1073: on a phone a second tap on the open group closes it and goes back
// to Pan, as in Survey and Drawboard; a computer keeps the row. Insert comes
// back to the tool used last, Page comment first.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({ on: true }));
vi.mock("./use-phone-width", () => ({
  PHONE_WIDTH_QUERY: "(max-width: 599px)",
  isPhoneWidth: () => phone.on,
  usePhoneWidth: () => phone.on,
}));
vi.mock("@/lib/use-web-feature", () => ({ useWebFeatureOn: () => true }));

import { ARM_PAGE_COMMENT_EVENT, getPagePins, putPageCommentDown, setPagePins } from "./comments/page-pins-store";
import { publishMarkups } from "./markups/markups-store";
import { openToolRow } from "./stroke-layer/measure-tool";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerToolbar, type ToolId } from "./viewer-toolbar";

let tool: ToolId = "pan";
let railBox: HTMLDivElement;
function Harness() {
  const [activeTool, setActiveTool] = useState<ToolId>("pan");
  tool = activeTool;
  return (
    <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
      <ViewerToolbar activeTool={activeTool} onToolChange={(next) => { putPageCommentDown(); setActiveTool(next); }}
        phoneToolRail={phone.on ? railBox : undefined} />
    </ViewerActiveStateProvider>
  );
}
// The group comes before its own tools, and Text names both.
const group = (name: string) => screen.getAllByRole("button", { name })[0]!;
const press = (name: string) => fireEvent.click(group(name));
const arm = (event: Event) => {
  event.preventDefault();
  setPagePins({ armedFor: "walk-1" });
};

beforeEach(() => {
  phone.on = true;
  railBox = document.createElement("div");
  document.body.appendChild(railBox);
  window.localStorage.clear();
  window.addEventListener(ARM_PAGE_COMMENT_EVENT, arm);
});
afterEach(() => {
  cleanup();
  railBox.remove();
  window.removeEventListener(ARM_PAGE_COMMENT_EVENT, arm);
  act(() => setPagePins({ readyFor: null, armedFor: null, draft: null }));
});

describe("a second press on the open tool group", () => {
  it.each([["Draw", "pen"], ["Shapes", "shape-rect"], ["Text", "text"], ["Measure", null], ["Insert", "hyperlink"]] as const)(
    "%s closes on a phone, back to Pan", (name, first) => {
      render(<Harness />);
      press(name);
      if (first) expect(tool).toBe(first);
      expect(group(name).getAttribute("aria-pressed")).toBe("true");
      press(name);
      expect(tool).toBe("pan");
      expect(group(name).getAttribute("aria-pressed")).toBe("false");
    });

  it("keeps the row on a computer", () => {
    phone.on = false;
    render(<Harness />);
    press("Draw");
    press("Draw");
    expect(tool).toBe("pen");
  });
});

describe("the Insert group", () => {
  it("keeps Page comment on when it is pressed again, as every other tool", () => {
    setPagePins({ readyFor: "walk-1" });
    render(<Harness />);
    press("Insert");
    fireEvent.click(within(screen.getByTestId("viewer-set-tools")).getByRole("button", { name: "Page comment" }));
    expect(getPagePins().armedFor).toBe("walk-1");
  });

  it("arms Page comment first, then the tool used last", () => {
    setPagePins({ readyFor: "walk-1" });
    render(<Harness />);
    press("Insert");
    expect(getPagePins().armedFor).toBe("walk-1");
    const row = within(screen.getByTestId("viewer-set-tools"));
    expect(row.getByRole("button", { name: "Page comment" }).getAttribute("aria-pressed")).toBe("true");
    press("Insert");
    expect(getPagePins().armedFor).toBeNull();
    press("Insert");
    fireEvent.click(within(screen.getByTestId("viewer-set-tools")).getByRole("button", { name: "Hyperlink" }));
    press("Draw");
    press("Insert");
    expect(tool).toBe("hyperlink");
  });

  it("folds once a stamp or signature is on the page and picked, and its save opens or shuts nothing", () => {
    const pick = (id: string) => act(() => publishMarkups("walk-1", { "f1:1": [{ id, stroke: { image: {} } }] } as never, new Set([id])));
    const lit = () => group("Insert").getAttribute("aria-pressed");
    render(<Harness />);
    act(() => openToolRow("insert"));
    expect(lit()).toBe("true");
    pick("optimistic-m1");
    expect(lit()).toBe("false");
    act(() => openToolRow("insert"));
    pick("m1");
    expect(lit()).toBe("true");
    act(() => publishMarkups("walk-1", {}, new Set()));
  });

  it("a press on the lit group leaves an armed comment alone on a computer", () => {
    phone.on = false;
    setPagePins({ readyFor: "walk-1" });
    render(<Harness />);
    press("Insert");
    press("Insert");
    expect(getPagePins().armedFor).toBe("walk-1");
  });
});
