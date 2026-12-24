// @vitest-environment node

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AUTH_LINK } from "@/components/auth/auth-look";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const css = read("./globals.css");
const landingNext = read("./page.tsx");
const landingSpa = read("../spa/pages.tsx");
const homeSidebar = read("../components/upload/home/home-sidebar.tsx");
const searchField = read("../components/upload/home/home-search-field.tsx");

// Suite rules, states table: every control has rest, hover and press, and a
// press never looks like its hover. A link drawn as a button is a control too.
describe("links drawn as buttons take the button steps (#945)", () => {
  it("globals.css lists data-state-control in the base, fill, hover and press rules", () => {
    const lists = css.match(/summary,\n\s*\[data-state-control\]\n/g) ?? [];
    expect(lists.length).toBe(4);
  });

  it("the landing page's Sign in and Create account links opt in, in both page copies", () => {
    for (const source of [landingNext, landingSpa]) {
      expect(source).toMatch(/className=\{AUTH_PRIMARY\} data-state-control>\s*Sign in/);
      expect(source).toMatch(/className=\{AUTH_PROVIDER\} data-state-control>\s*Create account/);
    }
  });

  it("a text link (Try it with no account) has a press step apart from its hover", () => {
    expect(AUTH_LINK).toContain("hover:text-[var(--ink)]");
    expect(AUTH_LINK).toContain("active:text-[var(--ink-muted)]");
    expect(AUTH_LINK).toContain("duration-[var(--motion-state)]");
  });

  it("the Home rail has no app links (KAL-917); its menu rows are menu items, so they take the menu's hover and press", () => {
    expect(homeSidebar).not.toMatch(/Open Survey|Open Plot|APP_LINK/);
    // One account menu for Home and the document's rail (KAL-1001).
    expect(homeSidebar).toContain("<AccountMenu");
    const accountMenu = read("../components/account-menu.tsx");
    expect(accountMenu).toContain('aria-label="Account menu"');
    expect(accountMenu).toContain('role={leaving ? undefined : "menu"}');
    expect(accountMenu).toContain('role="menuitem" data-plain-states="" className="hub-menu-row');
  });
});

// Tailwind 4: outline-none sets outline-style to none, so outline-2 alone
// draws nothing. The ring needs its style set back to solid (#946).
describe("the Home search field shows its focus ring (#946)", () => {
  it("sets a solid outline style on focus", () => {
    expect(searchField).toContain("focus-visible:outline-solid");
    expect(searchField).toContain("focus-visible:outline-[var(--focus)]");
  });
});

// The picture covers its whole button, so the button's own hover and press
// tints sat under it and press measured the same as hover (polish pass,
// Dec 8). The picture wears your own colour, so the steps are a ring round it.
describe("the account picture's press is not its hover (#948)", () => {
  const avatar = read("../components/viewer/floor-rail-foot.tsx");
  it("hovers to one ring and presses to another, at once", () => {
    expect(avatar).toContain("hover:shadow-[0_0_0_2px_var(--bg-elev-3)]");
    expect(avatar).toContain("active:shadow-[0_0_0_2px_var(--edge)]");
    expect(avatar).toContain("active:duration-0");
  });
});
