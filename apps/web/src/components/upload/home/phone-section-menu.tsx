"use client";

import { useRef, useState } from "react";
import { useMenuKeyboard } from "@/lib/menu-keyboard";
import { useBackLayer } from "@/lib/back-layer";
import { HomeIcon, type HomeIconName } from "./home-icons";
import type { HomeSection } from "./home-types";

/** The phone's sections (Survey's primaryNavItems): Archive is not one of
 * them, it sits in the avatar menu (owner call, Survey 2026-08-07). */
export const PHONE_SECTIONS: ReadonlyArray<{ key: HomeSection; icon: HomeIconName; label: string }> = [
  { key: "home", icon: "document", label: "Documents" },
  { key: "projects", icon: "folder", label: "Projects" },
  { key: "templates", icon: "template", label: "Templates" },
  { key: "library", icon: "library", label: "Library" },
];

/** The title the phone header shows for a section. */
export function phoneSectionTitle(section: HomeSection): string {
  if (section === "archive") return "Archive";
  if (section === "settings") return "Settings";
  return PHONE_SECTIONS.find((item) => item.key === section)?.label ?? "Documents";
}

/**
 * Survey's phone section switcher (HubShell MobileRailNav, KAL-907 round 5):
 * the title is the navigation. A 20px menu glyph (stroke 2, quiet until
 * hovered or open) left of the 22px bold title, one button with a 44px
 * reach; it opens a small menu 10px under it listing the OTHER sections, in
 * 44px rows of 600 12px words with a 14px quiet glyph. The menu fades and
 * slides 4px over 140ms; arrows, Home and End move in it, Escape closes it
 * onto the button, Tab or a press outside closes it.
 */
export function PhoneSectionMenu({
  section,
  onChange,
}: {
  section: HomeSection;
  onChange: (section: HomeSection) => void;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useBackLayer(open, close);
  const onMenuKeyDown = useMenuKeyboard({ open, menuRef, triggerRef: buttonRef, onClose: close });
  const options = PHONE_SECTIONS.filter((item) => item.key !== section);
  const title = phoneSectionTitle(section);
  const menuId = `home-section-menu-${section}`;

  return (
    <div className={`home-section-switch${open ? " is-open" : ""}`} data-testid="home-section-switch">
      {open ? (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[1]"
          onPointerDown={(event) => {
            event.preventDefault();
            close();
          }}
        />
      ) : null}
      <h1 className="m-0 min-w-0">
        <button
          ref={buttonRef}
          type="button"
          className="home-section-switch__button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={menuId}
          data-testid="home-section-switch-button"
          onClick={() => setOpen((value) => !value)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
            }
          }}
        >
          <HomeIcon name="menu" size={20} className="home-section-switch__menu" />
          <span className="home-section-switch__label">{title}</span>
        </button>
      </h1>
      <div
        ref={menuRef}
        id={menuId}
        role="menu"
        aria-label="Go to"
        className="home-section-menu"
        data-plain-states=""
        onKeyDown={(event) => {
          if (event.key === "Tab") close();
          onMenuKeyDown(event);
        }}
      >
        {options.map((item) => (
          <button
            key={item.key}
            type="button"
            role="menuitem"
            tabIndex={-1}
            data-home-section={item.key}
            onClick={() => {
              close();
              onChange(item.key);
            }}
          >
            <HomeIcon name={item.icon} size={14} />
            <span>{item.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
