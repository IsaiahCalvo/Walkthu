"use client";

import { useState } from "react";
import { inNativeShell } from "@/lib/native-shell-session";
import { HomeIcon } from "./home-icons";
import { useHomePhone } from "./home-pointer";
import { PHONE_SECTIONS } from "./phone-section-menu";
import type { HomeSection } from "./home-types";

/**
 * Inside Walkthru's phone app, Home's sections are a tab bar at the foot,
 * as Survey's phone app has them (HubShell `?mobileNav=tabs`) and as the
 * native Walkthru Home had them (KAL-962). The phone web page keeps the
 * title menu, as Survey's phone web does. The shell is set before the page
 * loads and never changes, so it is read once.
 */
export function useHomeTabsNav(): boolean {
  const phone = useHomePhone();
  const [shell] = useState(() => inNativeShell());
  return phone && shell;
}

/**
 * Survey's .mobile-home-tabs: one row of equal tabs on the ground under a
 * hairline, a 16px icon over 11px words in a 48px button; the open section
 * has the raised-2 fill and a 2px accent line across its top, drawn inside
 * the button so it keeps the button's round corners. The bar runs down to
 * the screen's edge under the home indicator.
 */
export function PhoneHomeTabs({
  section,
  onChange,
}: {
  section: HomeSection;
  onChange: (section: HomeSection) => void;
}) {
  return (
    <nav
      aria-label="Home sections"
      data-testid="phone-home-tabs"
      className="relative z-10 grid shrink-0 auto-cols-[minmax(0,1fr)] grid-flow-col items-end border-t px-3 pt-1"
      style={{
        background: "var(--paper-deep)",
        borderColor: "var(--rule)",
        // The app frame stops above the home indicator; the bar's fill
        // reaches past it to the screen's edge, its tabs stay above it.
        marginBottom: "calc(-1 * var(--app-safe-bottom, 0px))",
        paddingBottom: "calc(4px + var(--app-safe-bottom, 0px))",
      }}
    >
      {PHONE_SECTIONS.map((item) => {
        const active = section === item.key;
        return (
          <button
            key={item.key}
            type="button"
            data-home-tab={item.key}
            aria-current={active ? "page" : undefined}
            onClick={() => {
              if (!active) onChange(item.key);
            }}
            className={`flex h-12 min-w-0 flex-col items-center justify-center gap-[3px] rounded-[10px] text-[11px] leading-none transition-[background-color,color] duration-[var(--motion-state)] ease-[var(--ease-state)] active:duration-0 ${
              active
                ? "cursor-default bg-[var(--bg-elev-3)] text-[var(--ink)] shadow-[inset_0_2px_var(--accent)]"
                : "cursor-pointer text-[var(--ink-muted)] active:bg-[var(--pressed-ground)]"
            }`}
          >
            <HomeIcon name={item.icon} size={16} />
            <span className="max-w-full truncate">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
