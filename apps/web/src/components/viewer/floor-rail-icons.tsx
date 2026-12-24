import { CloseIcon } from "@/components/ui/action-icons";

/** Survey's rounded pick cursor (selection-cursor-rounded.svg). */
const CURSOR_PATH =
  "M9.80282 4.62973L15.8364 6.99069C19.3164 8.35243 21.0564 9.03329 20.9987 10.1133C20.941 11.1934 19.1251 11.6886 15.4933 12.6791C14.412 12.974 13.8713 13.1215 13.4964 13.4963C13.1215 13.8712 12.9741 14.4119 12.6791 15.4933C11.6887 19.125 11.1934 20.9409 10.1134 20.9986C9.03335 21.0563 8.35249 19.3163 6.99075 15.8363L4.62979 9.80276C3.20411 6.15934 2.49127 4.33764 3.41448 3.41442C4.3377 2.49121 6.15941 3.20405 9.80282 4.62973Z";

export type RailIconName =
  | "pages"
  | "search"
  | "bookmark"
  | "folder"
  | "chevronLeft"
  | "chevronRight"
  | "chevronDown"
  | "chevronUp"
  | "close"
  | "plus"
  | "edit"
  | "trash"
  | "grip"
  | "markups"
  | "download"
  | "rotateRight"
  | "rotateLeft"
  | "copy"
  | "duplicate"
  | "cut"
  | "paste"
  | "lock"
  | "layers"
  | "comment"
  | "group"
  | "ungroup"
  | "selectGroup"
  | "textSelect"
  | "measureScale"
  | "alignLeft"
  | "copyFormat"
  | "pasteFormat"
  | "expandMenu"
  | "reset"
  | "link"
  | "library"
  | "flipHorizontal"
  | "alignBottom";

export function RailIcon({
  name,
  size = 16,
  color = "currentColor",
}: {
  name: RailIconName;
  size?: number;
  color?: string;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    xmlns: "http://www.w3.org/2000/svg",
    "aria-hidden": true,
  };

  switch (name) {
    case "pages":
      return (
        <svg {...common} viewBox="0 0 24 19">
          <rect x="3" y="3" width="9" height="13" rx="1" stroke={color} strokeWidth="1.5" />
          <rect x="12" y="3" width="9" height="13" rx="1" stroke={color} strokeWidth="1.5" />
        </svg>
      );
    case "search":
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="8" stroke={color} strokeWidth="1.5" />
          <path d="M20 20 16 16" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case "bookmark":
      return (
        <svg {...common}>
          <path
            d="M19 21 12 16 5 21V5c0-.53.21-1.04.59-1.41C5.96 3.21 6.47 3 7 3h10c.53 0 1.04.21 1.41.59.38.37.59.88.59 1.41v16Z"
            stroke={color}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "folder":
      return (
        <svg {...common}>
          <path
            d="M3 7.5c0-.83.67-1.5 1.5-1.5h5l2 2h8c.83 0 1.5.67 1.5 1.5v8c0 .83-.67 1.5-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-10Z"
            stroke={color}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "chevronLeft":
      return (
        <svg {...common}>
          <path d="m15 18-6-6 6-6" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "chevronRight":
      return (
        <svg {...common}>
          <path d="m9 18 6-6-6-6" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "chevronDown":
      return (
        <svg {...common}>
          <path d="m6 9 6 6 6-6" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "chevronUp":
      return (
        <svg {...common}>
          <path d="m6 15 6-6 6 6" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "close":
      // The one close glyph (components/ui/action-icons.tsx), in this rail's colour.
      return (
        <span aria-hidden="true" className="inline-flex" style={{ color }}>
          <CloseIcon size={size} />
        </span>
      );
    case "plus":
      return (
        <svg {...common}>
          <g stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 5V19M5 12H19" />
          </g>
        </svg>
      );
    case "edit":
      return (
        <svg {...common}>
          <path
            d="M11 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-6"
            stroke={color}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5Z"
            stroke={color}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "trash":
      return (
        <svg {...common}>
          <g stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 6H21" />
            <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
            <path d="M10 11V17M14 11V17" />
          </g>
        </svg>
      );
    case "comment":
      return (
        <svg {...common}>
          <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.2 3.4a.5.5 0 0 1-.8-.4V16h0a1 1 0 0 1-1-1V5.5Z" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M8 8.5h8M8 11.5h5" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case "layers":
      return (
        <svg {...common}>
          <g stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12.83 2.18C12.3 1.94 11.7 1.94 11.17 2.18L2.6 6.08C1.8 6.44 1.8 7.56 2.6 7.92L11.17 11.82C11.7 12.06 12.3 12.06 12.83 11.82L21.4 7.92C22.2 7.56 22.2 6.44 21.4 6.08L12.83 2.18Z" />
            <path d="M22 12.65L12.83 16.81C12.3 17.05 11.7 17.05 11.17 16.81L2 12.65" />
            <path d="M22 17.65L12.83 21.81C12.3 22.05 11.7 22.05 11.17 21.81L2 17.65" />
          </g>
        </svg>
      );
    case "markups":
      return (
        <svg {...common}>
          {/* A list of marks: a circle, a square and a triangle lead the
              rows. The suite's one Annotations glyph (SUITE-RULES, "One icon
              for one thing"); the old checklist matched Summary. */}
          <g stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="5.5" cy="5.75" r="2.25" />
            <rect x="3.25" y="9.75" width="4.5" height="4.5" rx="0.5" />
            <path d="M5.5 16.5 7.9 20.75H3.1Z" />
            <path d="M11 6h9.5M11 12h9.5M11 18.5h9.5" />
          </g>
        </svg>
      );
    case "download":
      return (
        <svg {...common}>
          <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "duplicate":
      return (
        <svg {...common} stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 12V18M12 15H18" />
          <rect width="14" height="14" x="8" y="8" rx="1.56" ry="1.56" />
          <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
        </svg>
      );
    case "reset":
      return (
        <svg {...common}>
          <g stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3a9.75 9.75 0 0 0-6.74 2.74" />
            <path d="M5.26 5.74 3 8" />
            <path d="M3 8V3" />
            <path d="M16.5 19.794c6-3.464 6-12.124 0-15.588" />
            <path d="M16.5 4.206A9 9 0 0 0 12 3" />
            <path d="M12 7v5l4 2" />
            <path d="M10 20.775A9 9 0 0 0 12 21" />
            <path d="M5 17.656a9 9 0 0 0 1.5 1.456" />
            <path d="M3 12a9 9 0 0 0 .228 2" />
            <path d="M3 8h5" />
          </g>
        </svg>
      );
    case "copy":
      return (
        <svg {...common}>
          <g stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <rect width="14" height="14" x="8" y="8" rx="1.56" ry="1.56" />
            <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
          </g>
        </svg>
      );
    case "cut":
      return (
        <svg {...common}>
          <g stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="6" cy="6" r="3" />
            <path d="M8.12 8.12 12 12M20 4 8.12 15.88" />
            <circle cx="6" cy="18" r="3" />
            <path d="M14.8 14.8 20 20" />
          </g>
        </svg>
      );
    case "paste":
      return (
        <svg {...common}>
          <g stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <rect width="8" height="4" x="8" y="2" rx="0.44" ry="0.44" />
            <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
          </g>
        </svg>
      );
    case "lock":
      return (
        <svg {...common}>
          <g stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <rect x="4" y="11" width="16" height="10" rx="1.11" />
            <path d="M8 11V7A4 4 0 0 1 16 7V11" />
          </g>
        </svg>
      );
    // The menus wear Survey's own glyphs (its Icons.jsx), by its names but for
    // copyFormat (brush), pasteFormat (paintBucket) and cut (scissors).
    case "selectGroup":
      return (
        <svg {...common}>
          <path d={CURSOR_PATH} stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "group":
      return (
        <svg {...common}>
          <g stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 7V5c0-1.1.9-2 2-2h2M17 3h2c1.1 0 2 .9 2 2v2M21 17v2c0 1.1-.9 2-2 2h-2M7 21H5c-1.1 0-2-.9-2-2v-2" />
            <path d="M8 7h5a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z" />
            <path d="M11 12v4a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1v-3a1 1 0 0 0-1-1h-2" />
          </g>
        </svg>
      );
    case "ungroup":
      return (
        <svg {...common}>
          <g stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 4h6a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
            <path d="M12 14h6a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z" />
          </g>
        </svg>
      );
    case "textSelect":
      return (
        <svg {...common}>
          <g transform="translate(1.2 -.85) scale(.9)" stroke={color} strokeWidth="1.667" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 6V18M9 6C9 4.89543 9.89543 4 11 4M9 6C9 4.89543 8.10457 4 7 4M9 18C9 19.1046 9.89543 20 11 20M9 18C9 19.1046 8.10457 20 7 20" />
            <path d="M12 8H18C19.8856 8 20.8284 8 21.4142 8.58579C22 9.17157 22 10.1144 22 12C22 13.8856 22 14.8284 21.4142 15.4142C20.8284 16 19.8856 16 18 16H12M6 16C4.11438 16 3.17157 16 2.58579 15.4142C2 14.8284 2 13.8856 2 12C2 10.1144 2 9.17157 2.58579 8.58579C3.17157 8 4.11438 8 6 8" />
          </g>
          <path transform="translate(14.95 14.95) scale(.3)" d={CURSOR_PATH} stroke={color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "measureScale":
      return (
        <svg {...common}>
          <g stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="m12.99 6.74 1.93 3.44M19.136 12a10 10 0 0 1-14.271 0M21 21l-2.16-3.84M3 21l8.02-14.26" />
            <path d="M12 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" />
          </g>
        </svg>
      );
    case "alignLeft":
      return (
        <svg {...common}>
          <path d="M4 6H20M4 12H14M4 18H18" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "alignBottom":
      return (
        <svg {...common}>
          <path d="M4 19H20M7 14H17M7 9H17" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "library":
      return (
        <svg {...common}>
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20V22H6.5A2.5 2.5 0 0 1 4 19.5V4.5A2.5 2.5 0 0 1 6.5 2Z" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "flipHorizontal":
      return (
        <svg {...common}>
          <g stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 14v2M12 20v2M12 2v2M12 8v2" />
            <path d="M20.288 16.703A1 1 0 0022 16V8a1 1 0 00-1.712-.703l-3.99 3.991a1 1 0 00-.001 1.424z" />
            <path d="M3.712 16.703A1 1 0 012 16V8a1 1 0 011.712-.703l3.99 3.991a1 1 0 01.001 1.424z" />
          </g>
        </svg>
      );
    case "copyFormat":
      return (
        <svg {...common}>
          <g stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="m11 10 3 3" />
            <path d="M6.5 21A3.5 3.5 0 1 0 3 17.5a2.62 2.62 0 0 1-.708 1.792A1 1 0 0 0 3 21z" />
            <path d="M9.969 17.031 21.378 5.624a1 1 0 0 0-3.002-3.002L6.967 14.031" />
          </g>
        </svg>
      );
    case "pasteFormat":
      return (
        <svg {...common}>
          <g stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 11L11 3L2.4 11.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 11Z" />
            <path d="M5 2L10 7M2 13H17" />
            <path d="M22 20a2 2 0 1 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4Z" />
          </g>
        </svg>
      );
    case "expandMenu":
      return (
        <svg {...common}>
          <rect x="3.5" y="4.5" width="17" height="15" rx="1.67" stroke={color} strokeWidth="1.5" />
          <path d="M14 4.5V19.5" stroke={color} strokeWidth="1.5" />
          <path d="M16.5 9H18M16.5 12H18M16.5 15H18" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case "rotateRight":
      return (
        <svg {...common}>
          <g stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 12A8 8 0 1 1 17.6 6.3" />
            <path d="M21 3V8H16" />
          </g>
        </svg>
      );
    case "rotateLeft":
      return (
        <svg {...common}>
          <g stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 12A8 8 0 1 0 6.4 6.3" />
            <path d="M3 3V8H8" />
          </g>
        </svg>
      );
    case "grip":
      return (
        <svg {...common}>
          <path
            d="M9 5.5h.01M15 5.5h.01M9 12h.01M15 12h.01M9 18.5h.01M15 18.5h.01"
            stroke={color}
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}
