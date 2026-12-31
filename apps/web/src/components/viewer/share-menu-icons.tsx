import { createContext, useContext } from "react";
import { SuiteIcon } from "@/components/ui/suite-icon";
import { BrandLogo } from "@/components/ui/brand-logo";
import {
  logoCsv, logoExcel, logoGoogleDrive, logoOneDrive, logoPdf, logoPlot, logoPowerPoint, logoSurvey,
} from "@/vendor/survey-look/brandLogos";
import { iconDownload, iconPackage, iconPrinter, iconShare } from "@/vendor/survey-look/suiteIcons";

/**
 * The Share menu's icons (#730, #900), one per row so the words line up. An app,
 * a drive and a kind of file each wear their logo, the same one in all three
 * apps (KAL-1072; SUITE-RULES, "One icon for one thing").
 */
/** Lines under a row: they start under its words, and never widen the menu. */
export const SHARE_MENU_DETAIL =
  "w-0 min-w-full pr-2.5 pb-1 pl-[calc(var(--menu-item-pad-x)_+_14px_+_var(--menu-item-gap))] phone:pl-[calc(var(--menu-item-pad-x)_+_16px_+_var(--menu-item-gap))]";

/** A row of small word buttons under those lines; its first word starts where they do. */
export const SHARE_MENU_ACTIONS = "-mx-1 flex flex-wrap items-center gap-1 pointer-coarse:gap-x-4 pointer-coarse:py-2.5";

/** One of them. A finger gets 44px of room round the word. */
export const SHARE_MENU_ACTION =
  "relative shrink-0 cursor-pointer rounded px-1 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] active:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2 pointer-coarse:after:-inset-y-3.5 pointer-coarse:after:content-['']";

/** A row of the Share menu. */
export const SHARE_MENU_ROW =
  "menu-row flex h-[var(--menu-item-h)] w-full items-center rounded-[4px] text-left text-[var(--ink)] disabled:cursor-progress disabled:opacity-60";

const ROW_ICON = "h-4 w-4 shrink-0";

export function DownloadRowIcon() {
  return <SuiteIcon icon={iconDownload} className={ROW_ICON} data-icon="download" />;
}

export function ShareRowIcon() {
  return <SuiteIcon icon={iconShare} className={ROW_ICON} data-icon="share" />;
}

export function FilePdfRowIcon() {
  return <BrandLogo logo={logoPdf} className={ROW_ICON} data-icon="file-pdf" />;
}

export function PrintRowIcon() {
  return <SuiteIcon icon={iconPrinter} className={ROW_ICON} data-icon="print" />;
}

export function PowerPointRowIcon() {
  return <BrandLogo logo={logoPowerPoint} className={ROW_ICON} data-icon="powerpoint" />;
}

export function ExcelRowIcon() {
  return <BrandLogo logo={logoExcel} className={ROW_ICON} data-icon="excel" />;
}

export function CsvRowIcon() {
  return <BrandLogo logo={logoCsv} className={ROW_ICON} data-icon="file-csv" />;
}

export function OneDriveRowIcon() {
  return <BrandLogo logo={logoOneDrive} className={ROW_ICON} data-icon="onedrive" />;
}

export function GoogleDriveRowIcon() {
  return <BrandLogo logo={logoGoogleDrive} className={ROW_ICON} data-icon="google-drive" />;
}

export function PackageRowIcon() {
  return <SuiteIcon icon={iconPackage} className={ROW_ICON} data-icon="package" />;
}

export function SurveyAppRowIcon() {
  return <BrandLogo logo={logoSurvey} className={ROW_ICON} data-icon="survey-app" />;
}

export function PlotAppRowIcon() {
  return <BrandLogo logo={logoPlot} className={ROW_ICON} data-icon="plot-app" />;
}

/** True in the phone's Share drawer (share-drawer.tsx), where a tile has room for one short word. */
export const ShareDrawerLook = createContext(false);

/** A row's words. In the phone's drawer it shows `short`; its name stays the whole of `words`. */
export function ShareRowWords({ words, short }: { words: string; short?: string }) {
  if (!useContext(ShareDrawerLook)) return words;
  if (!short) return <span>{words}</span>;
  return (
    <>
      <span aria-hidden="true">{short}</span>
      <span className="sr-only">{words}</span>
    </>
  );
}

/** A thin line between two groups of rows, as Survey's export menu has. Gone when the group under it is empty. */
export function ShareMenuSeparator() {
  return <div role="separator" data-share-menu-separator="" className="my-1 h-px bg-[var(--rule)] has-[+[data-share-menu-group]:empty]:hidden" />;
}
