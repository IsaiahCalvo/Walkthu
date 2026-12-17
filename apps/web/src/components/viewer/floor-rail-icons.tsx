import { CloseIcon } from "@/components/ui/action-icons";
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
  | "cut"
  | "paste"
  | "bringFront"
  | "sendBack"
  | "lock"
  | "unlock"
  | "layers"
  | "comment";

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
          <circle cx="11" cy="11" r="7" stroke={color} strokeWidth="1.5" />
          <path d="M16.5 16.5 21 21" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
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
          <path d="M12 5v14M5 12h14" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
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
          <path d="M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M10 11v6M14 11v6" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case "comment":
      return (
        <svg {...common}>
          <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4 4v-4h-.5A1.5 1.5 0 0 1 4 14.5v-9Z" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      );
    case "layers":
      return (
        <svg {...common}>
          <path d="m12 3 9 5-9 5-9-5 9-5Z" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="m3 12 9 5 9-5M3 16l9 5 9-5" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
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
    case "copy":
      return (
        <svg {...common}>
          <rect x="8" y="8" width="12" height="12" rx="2" stroke={color} strokeWidth="1.6" />
          <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" stroke={color} strokeWidth="1.6" />
        </svg>
      );
    case "cut":
      return (
        <svg {...common}>
          <circle cx="6.5" cy="17.5" r="2.5" stroke={color} strokeWidth="1.6" />
          <circle cx="17.5" cy="17.5" r="2.5" stroke={color} strokeWidth="1.6" />
          <path d="M8.3 15.7 18 4M15.7 15.7 6 4" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case "paste":
      return (
        <svg {...common}>
          <path d="M9 4h6v3H9z" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M9 5.5H6.5a1.5 1.5 0 0 0-1.5 1.5v12a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5V7a1.5 1.5 0 0 0-1.5-1.5H15" stroke={color} strokeWidth="1.6" />
        </svg>
      );
    case "lock":
    case "unlock":
      return (
        <svg {...common}>
          <rect x="5" y="11" width="14" height="9" rx="1.5" stroke={color} strokeWidth="1.6" />
          <path d={name === "lock" ? "M8 11V8a4 4 0 0 1 8 0v3" : "M8 11V8a4 4 0 0 1 7.5-2"} stroke={color} strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case "bringFront":
      return (
        <svg {...common}>
          <rect x="4" y="9" width="11" height="11" rx="1.5" stroke={color} strokeWidth="1.6" strokeDasharray="2 2" />
          <rect x="9" y="4" width="11" height="11" rx="1.5" fill={color} fillOpacity="0.25" stroke={color} strokeWidth="1.6" />
        </svg>
      );
    case "sendBack":
      return (
        <svg {...common}>
          <rect x="9" y="4" width="11" height="11" rx="1.5" fill={color} fillOpacity="0.25" stroke={color} strokeWidth="1.6" />
          <rect x="4" y="9" width="11" height="11" rx="1.5" fill="var(--bg-chrome)" stroke={color} strokeWidth="1.6" />
        </svg>
      );
    case "rotateRight":
    case "rotateLeft":
      return (
        <svg {...common} style={name === "rotateLeft" ? { transform: "scaleX(-1)" } : undefined}>
          <path d="M19 8.5A8 8 0 1 0 20 13" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M19.5 3.5v5h-5" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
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
