/**
 * The Share menu's icons (#730, #900), one per row so the words line up. A
 * file wears its kind, as in Plot's menu (its src/shell/icons.ts); Send to
 * Survey and Send to Plot wear the app they go to (SUITE-RULES, "One icon for
 * one thing": Lucide clipboard-check and drafting-compass).
 */
/** Lines under a row: they start under its words, and never widen the menu. */
export const SHARE_MENU_DETAIL =
  "w-0 min-w-full pr-2.5 pb-1 pl-[calc(var(--menu-item-pad-x)_+_14px_+_var(--menu-item-gap))]";

/** A row of the Share menu. */
export const SHARE_MENU_ROW =
  "menu-row flex h-[var(--menu-item-h)] w-full items-center rounded-[4px] text-left text-[var(--ink)] disabled:cursor-progress disabled:opacity-60";

const ICON = {
  "aria-hidden": true,
  className: "h-4 w-4 shrink-0",
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  viewBox: "0 0 24 24",
} as const;

export function DownloadRowIcon() {
  return (
    <svg {...ICON} strokeWidth={1.5} data-icon="download">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="M7 10l5 5 5-5" />
      <path d="M12 15V3" />
    </svg>
  );
}

export function ShareRowIcon() {
  return (
    <svg {...ICON} strokeWidth={1.5} data-icon="share">
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.59 13.51 6.83 3.98" />
      <path d="m15.41 6.51-6.82 3.98" />
    </svg>
  );
}

export function FilePdfRowIcon() {
  return (
    <svg {...ICON} strokeWidth={1.5} data-icon="file-pdf">
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
      <path d="M10 9H8" />
      <path d="M16 13H8" />
      <path d="M16 17H8" />
    </svg>
  );
}

export function PrintRowIcon() {
  return (
    <svg {...ICON} strokeWidth={1.5} data-icon="print">
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <path d="M6 9V3h12v6" />
      <rect x="6" y="14" width="12" height="8" rx="1" />
    </svg>
  );
}

export function PresentationRowIcon() {
  return (
    <svg {...ICON} strokeWidth={1.5} data-icon="presentation">
      <path d="M2 3h20" />
      <path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3" />
      <path d="m7 21 5-5 5 5" />
    </svg>
  );
}

export function SpreadsheetRowIcon() {
  return (
    <svg {...ICON} strokeWidth={1.5} data-icon="file-spreadsheet">
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
      <path d="M8 13h2" />
      <path d="M14 13h2" />
      <path d="M8 17h2" />
      <path d="M14 17h2" />
    </svg>
  );
}

export function ListRowIcon() {
  return (
    <svg {...ICON} strokeWidth={1.5} data-icon="list">
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle cx="4.5" cy="6" r="1" />
      <circle cx="4.5" cy="12" r="1" />
      <circle cx="4.5" cy="18" r="1" />
    </svg>
  );
}

export function CloudUploadRowIcon() {
  return (
    <svg {...ICON} strokeWidth={1.5} data-icon="cloud-upload">
      <path d="M12 13v8" />
      <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />
      <path d="m8 17 4-4 4 4" />
    </svg>
  );
}

export function DriveUploadRowIcon() {
  return (
    <svg {...ICON} strokeWidth={1.5} data-icon="drive-upload">
      <path d="m16 6-4-4-4 4" />
      <path d="M12 2v8" />
      <rect width="20" height="8" x="2" y="14" rx="2" />
      <path d="M6 18h.01" />
      <path d="M10 18h.01" />
    </svg>
  );
}

export function PackageRowIcon() {
  return (
    <svg {...ICON} strokeWidth={1.5} data-icon="package">
      <path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z" />
      <path d="M12 22V12" />
      <path d="m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7" />
      <path d="m7.5 4.27 9 5.15" />
    </svg>
  );
}

/** Lucide folder-open: a row that asks where a file goes. */
export function FolderRowIcon() {
  return (
    <svg {...ICON} strokeWidth={1.5} data-icon="folder-open">
      <path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

export function SendToSurveyIcon() {
  return (
    <svg {...ICON} strokeWidth={1.5} data-icon="clipboard-check">
      <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="m9 14 2 2 4-4" />
    </svg>
  );
}

export function SendToPlotIcon() {
  return (
    <svg {...ICON} strokeWidth={1.5} data-icon="drafting-compass">
      <path d="m12.99 6.74 1.93 3.44" />
      <path d="M19.136 12a10 10 0 0 1-14.271 0" />
      <path d="m21 21-2.16-3.84" />
      <path d="m3 21 8.02-14.26" />
      <circle cx="12" cy="5" r="2" />
    </svg>
  );
}

/** A thin line between two groups of rows, as Survey's export menu has. Gone when the group under it is empty. */
export function ShareMenuSeparator() {
  return <div role="separator" data-share-menu-separator="" className="mx-[-4px] my-1 h-px bg-[var(--rule)] has-[+[data-share-menu-group]:empty]:hidden" />;
}
