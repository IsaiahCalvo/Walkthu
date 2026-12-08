/**
 * Icons for the Share menu rows that had none (#730, #900), so every row's
 * words line up. Download and the cloud match the rows beside them; Send to
 * Survey and Send to Plot wear the app they go to (SUITE-RULES, "One icon for
 * one thing": Lucide clipboard-check and drafting-compass).
 */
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

export function CloudRowIcon() {
  return (
    <svg {...ICON} strokeWidth={1.8} data-icon="cloud">
      <path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9.5a4.25 4.25 0 0 1-.5 8.5H7Z" />
    </svg>
  );
}

/** Lucide folder-open: a row that asks where a file goes. */
export function FolderRowIcon() {
  return (
    <svg {...ICON} strokeWidth={1.8} data-icon="folder-open">
      <path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

export function SendToSurveyIcon() {
  return (
    <svg {...ICON} strokeWidth={1.95} data-icon="clipboard-check">
      <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="m9 14 2 2 4-4" />
    </svg>
  );
}

export function SendToPlotIcon() {
  return (
    <svg {...ICON} strokeWidth={1.95} data-icon="drafting-compass">
      <path d="m12.99 6.74 1.93 3.44" />
      <path d="M19.136 12a10 10 0 0 1-14.271 0" />
      <path d="m21 21-2.16-3.84" />
      <path d="m3 21 8.02-14.26" />
      <circle cx="12" cy="5" r="2" />
    </svg>
  );
}

/** A thin line between two groups of rows, as Survey's export menu has. */
export function ShareMenuSeparator() {
  return <div role="separator" data-share-menu-separator="" className="mx-[-4px] my-1 h-px bg-[var(--rule)]" />;
}
