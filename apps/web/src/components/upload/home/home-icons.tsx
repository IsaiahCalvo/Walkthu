import type { CSSProperties, ReactNode } from "react";
import { BrandLogo } from "@/components/ui/brand-logo";
import { SuiteIcon } from "@/components/ui/suite-icon";
import { logoCsv, logoPlot, logoSurvey } from "@/vendor/survey-look/brandLogos";
import {
  iconAvailableOffline,
  iconCheck,
  iconChevronDown,
  iconChevronLeft,
  iconChevronRight,
  iconClock,
  iconClose,
  iconCloud,
  iconCopy,
  iconDocument,
  iconDownload,
  iconDuplicate,
  iconEdit,
  iconEditListDone,
  iconFilter,
  iconFolder,
  iconGrip,
  iconImage,
  iconInfoCircle,
  iconKeyboard,
  iconLibrary,
  iconListChecks,
  iconListRows,
  iconLock,
  iconLockOpen,
  iconLogin,
  iconMail,
  iconMenu,
  iconMonitorDown,
  iconMore,
  iconMoveTo,
  iconPages,
  iconPaperclip,
  iconPaste,
  iconPlus,
  iconSearch,
  iconSettings,
  iconShare,
  iconSignout,
  iconTag,
  iconTemplate,
  iconTrash,
  iconUpload,
  iconUserRole,
  iconUsers,
} from "@/vendor/survey-look/suiteIcons";

/** Home's glyphs: Survey's, by the names Home calls them. */
const SUITE_GLYPHS = {
  search: iconSearch,
  close: iconClose,
  check: iconCheck,
  more: iconMore,
  edit: iconEdit,
  plus: iconPlus,
  download: iconDownload,
  upload: iconUpload,
  filter: iconFilter,
  chevronRight: iconChevronRight,
  chevronDown: iconChevronDown,
  chevronLeft: iconChevronLeft,
  settings: iconSettings,
  cloud: iconCloud,
  keyboard: iconKeyboard,
  monitorDown: iconMonitorDown,
  infoCircle: iconInfoCircle,
  login: iconLogin,
  signout: iconSignout,
  document: iconDocument,
  folder: iconFolder,
  template: iconTemplate,
  clock: iconClock,
  listChecks: iconListChecks,
  listView: iconListRows,
  editListDone: iconEditListDone,
  pages: iconPages,
  menu: iconMenu,
  users: iconUsers,
  userRole: iconUserRole,
  mail: iconMail,
  share: iconShare,
  tag: iconTag,
  trash: iconTrash,
  grip: iconGrip,
  copy: iconCopy,
  paste: iconPaste,
  duplicate: iconDuplicate,
  moveTo: iconMoveTo,
  lock: iconLock,
  lockOpen: iconLockOpen,
  availableOffline: iconAvailableOffline,
  image: iconImage,
  paperclip: iconPaperclip,
  library: iconLibrary,
} as const;

/** The app a row sends to, and a file's kind (KAL-1072). */
const LOGOS = { surveyApp: logoSurvey, plotApp: logoPlot, fileCsv: logoCsv } as const;

const STROKE = {
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

/** The three Survey's file has no icon for. */
const OWN_GLYPHS = {
  openExternal: <path {...STROKE} d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />,
  link: <path {...STROKE} d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />,
  gridView: (
    <g {...STROKE} strokeWidth={2.25} strokeLinecap="butt">
      <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
    </g>
  ),
} satisfies Record<string, ReactNode>;

export type HomeIconName = keyof typeof LOGOS | keyof typeof SUITE_GLYPHS | keyof typeof OWN_GLYPHS;

/** One of Home's glyphs at `size` px (sized by the caller's CSS when size is left out). */
export function HomeIcon({
  name,
  size,
  className,
  style,
}: {
  name: HomeIconName;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  if (name in LOGOS) {
    return <BrandLogo logo={LOGOS[name as keyof typeof LOGOS]} size={size} className={className} style={style} data-home-icon={name} />;
  }
  if (name in SUITE_GLYPHS) {
    return (
      <SuiteIcon
        icon={SUITE_GLYPHS[name as keyof typeof SUITE_GLYPHS]}
        size={size}
        className={className}
        style={style}
        data-home-icon={name}
      />
    );
  }
  return (
    <svg
      aria-hidden="true"
      data-home-icon={name}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      style={style}
    >
      {OWN_GLYPHS[name as keyof typeof OWN_GLYPHS]}
    </svg>
  );
}
