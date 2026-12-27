import { SuiteIcon } from "@/components/ui/suite-icon";
import {
  iconCloudUpload,
  iconDownload,
  iconDriveUpload,
  iconFilePdf,
  iconFileSpreadsheet,
  iconListRows,
  iconPackage,
  iconPresentation,
  iconPrinter,
  iconSendToPlot,
  iconShare,
} from "@/vendor/survey-look/suiteIcons";

/**
 * The Share menu's icons (#730, #900), one per row so the words line up. A
 * file wears its kind; Send to Survey and Send to Plot wear the app they go to
 * (SUITE-RULES, "One icon for one thing": Lucide clipboard-check and
 * drafting-compass). All but two come from Survey's icon file.
 */
/** Lines under a row: they start under its words, and never widen the menu. */
export const SHARE_MENU_DETAIL =
  "w-0 min-w-full pr-2.5 pb-1 pl-[calc(var(--menu-item-pad-x)_+_14px_+_var(--menu-item-gap))]";

/** A row of the Share menu. */
export const SHARE_MENU_ROW =
  "menu-row flex h-[var(--menu-item-h)] w-full items-center rounded-[4px] text-left text-[var(--ink)] disabled:cursor-progress disabled:opacity-60";

const ROW_ICON = "h-4 w-4 shrink-0";

const ICON = {
  "aria-hidden": true,
  className: ROW_ICON,
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  viewBox: "0 0 24 24",
} as const;

export function DownloadRowIcon() {
  return <SuiteIcon icon={iconDownload} className={ROW_ICON} data-icon="download" />;
}

export function ShareRowIcon() {
  return <SuiteIcon icon={iconShare} className={ROW_ICON} data-icon="share" />;
}

export function FilePdfRowIcon() {
  return <SuiteIcon icon={iconFilePdf} className={ROW_ICON} data-icon="file-pdf" />;
}

export function PrintRowIcon() {
  return <SuiteIcon icon={iconPrinter} className={ROW_ICON} data-icon="print" />;
}

export function PresentationRowIcon() {
  return <SuiteIcon icon={iconPresentation} className={ROW_ICON} data-icon="presentation" />;
}

export function SpreadsheetRowIcon() {
  return <SuiteIcon icon={iconFileSpreadsheet} className={ROW_ICON} data-icon="file-spreadsheet" />;
}

export function ListRowIcon() {
  return <SuiteIcon icon={iconListRows} className={ROW_ICON} data-icon="list" />;
}

export function CloudUploadRowIcon() {
  return <SuiteIcon icon={iconCloudUpload} className={ROW_ICON} data-icon="cloud-upload" />;
}

export function DriveUploadRowIcon() {
  return <SuiteIcon icon={iconDriveUpload} className={ROW_ICON} data-icon="drive-upload" />;
}

export function PackageRowIcon() {
  return <SuiteIcon icon={iconPackage} className={ROW_ICON} data-icon="package" />;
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
  return <SuiteIcon icon={iconSendToPlot} className={ROW_ICON} data-icon="drafting-compass" />;
}

/** A thin line between two groups of rows, as Survey's export menu has. Gone when the group under it is empty. */
export function ShareMenuSeparator() {
  return <div role="separator" data-share-menu-separator="" className="mx-[-4px] my-1 h-px bg-[var(--rule)] has-[+[data-share-menu-group]:empty]:hidden" />;
}
