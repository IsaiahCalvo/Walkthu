// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PhoneHeaderPages } from "./phone-header-pages";
import { ViewerModeProvider } from "./viewer-mode";
import { marksHidden, setMarksHidden } from "./marks-hidden";

const flags = new Set<string>(["page-grid", "dark-pages"]);
vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => flags.has(key),
}));

let phone = true;
beforeEach(() => {
  phone = true;
  window.matchMedia = ((query: string) => ({
    matches: query.includes("max-device-width: 599px") ? phone : false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  flags.delete("view-strip");
  flags.delete("suite-match");
  flags.delete("page-spreads");
  delete document.documentElement.dataset.pageGrid;
  delete document.documentElement.dataset.darkPages;
});

function setup(overrides: Partial<Parameters<typeof PhoneHeaderPages>[0]> = {}, mode: "edit" | "readonly" = "edit") {
  const props = {
    activePageNumber: 2,
    pageCount: 5,
    scale: 1.5,
    zoomMode: "fit-width" as const,
    onPageNumberChange: vi.fn(),
    onZoomIn: vi.fn(),
    onZoomOut: vi.fn(),
    onZoomPercentChange: vi.fn(),
    onFitPage: vi.fn(),
    onFitWidth: vi.fn(),
    onFitHeight: vi.fn(),
    ...overrides,
  };
  render(
    <ViewerModeProvider value={{ mode }}>
      <PhoneHeaderPages {...props} />
    </ViewerModeProvider>,
  );
  return props;
}

describe("phone header page and fit (Nightly suite-match)", () => {
  it("opens Survey's View drawer with Snapping, Fit and the zoom, and no Pages or Scroll chooser", async () => {
    flags.add("view-strip").add("suite-match").add("page-spreads");
    const props = setup();
    await act(async () => {});
    const trigger = screen.getByRole("button", { name: "View" });
    fireEvent.click(trigger);
    const view = await screen.findByRole("dialog", { name: "View" });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(within(view).queryByRole("radiogroup", { name: "Pages" })).toBeNull();
    for (const name of ["Across", "Down", "Page by page"]) {
      expect(within(view).queryByRole("radio", { name })).toBeNull();
    }
    const snap = within(view).getByRole("switch", { name: "Snapping" });
    expect(snap.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(snap);
    expect(snap.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(within(view).getByRole("radio", { name: "Fit height" }));
    expect(props.onFitHeight).toHaveBeenCalledOnce();
    expect(within(view).getByRole("slider", { name: "Zoom" })).toBeTruthy();
    const field = within(view).getByRole("textbox", { name: "Zoom percent" });
    fireEvent.change(field, { target: { value: "250" } });
    fireEvent.blur(field);
    expect(props.onZoomPercentChange).toHaveBeenLastCalledWith(250, { animate: true });
  });

  it("a share link's View drawer has Fit and the zoom only", async () => {
    flags.add("view-strip").add("suite-match");
    setup({}, "readonly");
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "View" }));
    const view = await screen.findByRole("dialog", { name: "View" });
    expect(within(view).getByRole("radio", { name: "Fit width" }).getAttribute("aria-checked")).toBe("true");
    expect(within(view).queryByRole("switch", { name: "Snapping" })).toBeNull();
    expect(within(view).queryByRole("button", { name: "Page grid" })).toBeNull();
  });

  it("shows only on a phone", () => {
    phone = false;
    setup();
    expect(screen.queryByTestId("phone-header-pages")).toBeNull();
  });

  it("steps pages with the two chevrons, as Survey's header does", () => {
    const props = setup();
    const cluster = screen.getByTestId("phone-header-pages");
    expect(within(cluster).getByRole("button", { name: "Jump to page" }).textContent).toBe("2/ 5");
    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
    expect(props.onPageNumberChange).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(props.onPageNumberChange).toHaveBeenCalledWith(3);
  });

  it("gives both page arrows, the page jump and the zoom chevron room for a 44px tap", () => {
    setup();
    const sheet = document.createElement("style");
    sheet.textContent = readFileSync(join(__dirname, "phone-header-pages.css"), "utf8");
    document.head.appendChild(sheet);
    try {
      for (const name of ["Previous page", "Next page"]) {
        const style = getComputedStyle(screen.getByRole("button", { name }));
        expect(parseFloat(style.width)).toBeGreaterThanOrEqual(44);
        expect(parseFloat(style.height)).toBeGreaterThanOrEqual(44);
      }

      for (const name of ["Jump to page", "Zoom and fit options"]) {
        const control = screen.getByRole("button", { name });
        const style = getComputedStyle(control);
        expect(parseFloat(style.minWidth)).toBeGreaterThanOrEqual(44);
        expect(parseFloat(style.height)).toBeGreaterThanOrEqual(44);
      }
    } finally {
      sheet.remove();
    }
  });

  it("the fraction opens a typed page jump; Enter goes there once", () => {
    const props = setup();
    fireEvent.click(screen.getByRole("button", { name: "Jump to page" }));
    const field = screen.getByRole("textbox", { name: "Page number" }) as HTMLInputElement;
    expect(document.activeElement).toBe(field);
    field.value = "9";
    fireEvent.keyDown(field, { key: "Enter" });
    expect(props.onPageNumberChange).toHaveBeenCalledTimes(1);
    expect(props.onPageNumberChange).toHaveBeenCalledWith(5);
    expect(screen.queryByRole("textbox", { name: "Page number" })).toBeNull();
  });

  it("the chevron opens zoom and the three fits; a fit closes the menu", () => {
    const props = setup();
    const chevron = screen.getByRole("button", { name: "Zoom and fit options" });
    fireEvent.click(chevron);
    expect(chevron.getAttribute("aria-expanded")).toBe("true");
    const menu = screen.getByTestId("phone-header-zoom-menu");
    expect(within(menu).getByText("150%")).toBeTruthy();
    fireEvent.click(within(menu).getByRole("button", { name: "Zoom in" }));
    fireEvent.click(within(menu).getByRole("button", { name: "Zoom out" }));
    expect(props.onZoomIn).toHaveBeenCalled();
    expect(props.onZoomOut).toHaveBeenCalled();
    const fits = within(menu).getAllByRole("option");
    expect(fits.map((o) => o.textContent)).toEqual(["Fit Page", "Fit Width", "Fit Height"]);
    expect(fits[1].getAttribute("aria-selected")).toBe("true");
    fireEvent.click(fits[2]);
    expect(props.onFitHeight).toHaveBeenCalled();
    expect(screen.queryByTestId("phone-header-zoom-menu")).toBeNull();
  });

  it("the menu holds the page grid and dark pages in edit mode", async () => {
    setup();
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Zoom and fit options" }));
    const menu = screen.getByTestId("phone-header-zoom-menu");
    fireEvent.click(within(menu).getByRole("button", { name: "Dark pages" }));
    expect(document.documentElement.dataset.darkPages).toBe("on");
    fireEvent.click(within(menu).getByRole("button", { name: "Page grid" }));
    expect(document.documentElement.dataset.pageGrid).toBe("on");
    fireEvent.click(within(menu).getByRole("radio", { name: "Wide, 1 in" }));
    expect(within(menu).getByRole("radio", { name: "Wide, 1 in" }).getAttribute("aria-checked")).toBe("true");
  });

  it("the menu keeps Survey's Hide marks, which closes it and flips to Show marks", async () => {
    setup();
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Zoom and fit options" }));
    fireEvent.click(within(screen.getByTestId("phone-header-zoom-menu")).getByRole("button", { name: "Hide marks" }));
    expect(marksHidden()).toBe(true);
    expect(screen.queryByTestId("phone-header-zoom-menu")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Zoom and fit options" }));
    expect(within(screen.getByTestId("phone-header-zoom-menu")).getByRole("button", { name: "Show marks" }).getAttribute("aria-pressed")).toBe("true");
    act(() => setMarksHidden(false));
  });

  it("a share link's menu has page and fit only", async () => {
    setup({}, "readonly");
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Zoom and fit options" }));
    const menu = screen.getByTestId("phone-header-zoom-menu");
    expect(within(menu).queryByRole("button", { name: "Dark pages" })).toBeNull();
    expect(within(menu).queryByRole("button", { name: "Page grid" })).toBeNull();
  });

  it("the viewer drops the floating pill with the flag and puts this in the header", () => {
    const source = readFileSync(join(__dirname, "walkthrough-viewer.tsx"), "utf8");
    expect(source).toMatch(/\{!isEmpty && !suiteMatch \? \(\s*<DocumentViewPill/);
    expect(source).toMatch(/\{suiteMatch && !isEmpty \? \(\s*<PhoneHeaderPages/);
  });

  it("puts Undo and Redo beside the tools on narrow phones, clear of the page buttons", () => {
    const css = readFileSync(join(__dirname, "markup-chrome.css"), "utf8");
    const toolbar = readFileSync(join(__dirname, "viewer-toolbar.tsx"), "utf8");
    expect(toolbar).toContain("viewer-toolbar-history");
    expect(toolbar).toContain("viewer-toolbar-actions");
    const narrowPhone = css.slice(css.indexOf("and (max-width: 439px) {"));
    expect(narrowPhone).toMatch(/\.viewer-toolbar-actions\s*\{\s*grid-column: 1 \/ -1;\s*grid-row: 1;/);
    expect(narrowPhone).toMatch(/\.viewer-toolbar-history\s*\{\s*grid-column: 1;\s*grid-row: 2;/);
    expect(narrowPhone).toMatch(/\.viewer-tool-row-scroller\s*\{\s*grid-column: 2 \/ -1;/);
  });

  it("draws Survey's 28px pill face with a 12px divider, the tap zones still 44px (KAL-967)", () => {
    const css = readFileSync(join(__dirname, "phone-header-pages.css"), "utf8");
    expect(css).toMatch(/\.phone-header-pages__pill \{[^}]*height: 28px;[^}]*border-radius: 8px;/);
    expect(css).toMatch(/\.phone-header-pages__chevron::before \{[^}]*height: 12px;[^}]*border-left: 1px solid/);
    expect(css).toMatch(/\.phone-header-pages \{[^}]*gap: 0;/);
  });

  it("goes back to one header row on a phone held sideways, as Survey's short-screen rule", () => {
    const css = readFileSync(join(__dirname, "markup-chrome.css"), "utf8");
    const at = css.indexOf("(orientation: landscape) and (max-height: 500px)");
    expect(at).toBeGreaterThan(css.indexOf("and (max-width: 439px) {"));
    const landscape = css.slice(css.lastIndexOf("@media", at), css.indexOf("\n}\n", at));
    expect(landscape).toContain("max-device-width: 599px");
    expect(landscape).toMatch(/\.viewer-toolbar-grid \{\s*height: 48px;\s*grid-template-rows: 48px;/);
    expect(landscape).toMatch(/\.viewer-tool-row-scroller \{\s*grid-column: 2;\s*grid-row: 1;/);
  });

  it("gives the tool row its own line under the header, so it is never squeezed to nothing (#537)", () => {
    const css = readFileSync(join(__dirname, "markup-chrome.css"), "utf8");
    const toolbar = readFileSync(join(__dirname, "viewer-toolbar.tsx"), "utf8");
    expect(toolbar).toMatch(/className="viewer-toolbar-grid grid /);
    // The top bar's row (no rail given); KAL-948 moves it into the left rail on a phone.
    expect(toolbar).toMatch(/"viewer-tool-row-scroller flex /);
    expect(css).toMatch(
      /\.viewer-toolbar-bar:has\(\[data-testid="phone-header-pages"\]\) \.viewer-tool-row-scroller \{\s*grid-column: 1 \/ -1;\s*grid-row: 2;/,
    );
  });

  it("keeps the zoom menu clear of the bottom dock (KAL-948)", () => {
    const css = readFileSync(join(__dirname, "phone-header-pages.css"), "utf8");
    const menu = /\n\.phone-header-pages__menu \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(menu).toMatch(/max-height: calc\(100dvh - 104px - var\(--phone-dock-bar, 0px\)\);/);
  });

  it("is one header row, Survey's, once the tools stand in the left rail (KAL-948)", () => {
    const css = readFileSync(join(__dirname, "markup-chrome.css"), "utf8");
    const rule = (selector: string) =>
      new RegExp(`\\.viewer-toolbar-bar\\[data-tools-in-rail\\]\\[data-tools-in-rail\\] ${selector} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";
    expect(rule("\\.viewer-toolbar-grid")).toMatch(/grid-template-rows: 44px;/);
    expect(rule('\\[data-testid="viewer-top-bar"\\]')).toMatch(/grid-column: 1;/);
    expect(rule('\\[data-testid="phone-header-pages"\\]')).toMatch(/grid-column: 2;/);
    expect(rule("\\.viewer-toolbar-history")).toMatch(/grid-column: 3;/);
    // After the two-row rules, so it wins on every phone.
    expect(css.indexOf("[data-tools-in-rail][data-tools-in-rail]")).toBeGreaterThan(
      css.lastIndexOf('.viewer-toolbar-bar:has([data-testid="phone-header-pages"])'),
    );
  });
});

it("boosts thin lines in the phone View menu", async () => {
  flags.add("view-strip").add("suite-match").add("page-spreads");
  setup();
  await act(async () => {});
  fireEvent.click(screen.getByRole("button", { name: "View" }));
  const view = within(await screen.findByRole("dialog", { name: "View" }));
  fireEvent.click(view.getByRole("button", { name: "Thin PDF lines" }));
  const medium = screen.getByRole("radio", { name: "Medium" });
  fireEvent.click(medium);
  expect(medium.getAttribute("aria-checked")).toBe("true");
  fireEvent.click(screen.getByRole("radio", { name: "Off" }));
});

describe("the page pill keeps its width while you type (KAL-1018)", () => {
  it("reserves Survey's room and draws the raised field at the pill's own size", () => {
    const css = readFileSync(join(process.cwd(), "src/components/viewer/phone-header-pages.css"), "utf8");
    expect(css).toMatch(/\.phone-header-pages__pill \{[^}]*min-width: max\(90px, calc\(60px \+ var\(--phone-page-digits, 1\) \* 16px\)\);/);
    // 11 of 16: the field is 16px on a phone, the pill's numbers are 11px.
    expect(css).toMatch(/margin-inline: calc\(var\(--phone-page-input-raised-w\) \* -0\.15625\);\s*transform: scale\(0\.6875\);/);
  });
});
