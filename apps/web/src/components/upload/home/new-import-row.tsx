import type { ComponentPropsWithRef, ReactNode } from "react";
import { SuiteIcon } from "@/components/ui/suite-icon";
import type { SuiteIconShape } from "@/vendor/survey-look/suiteIcons";

/** One place a file can come from: a row of the New / Import window. */
export function ImportRow({ icon, iconSize = 18, words, small, side, ...button }: ComponentPropsWithRef<"button"> & {
  icon: SuiteIconShape | ReactNode;
  iconSize?: number;
  words: string;
  small?: ReactNode;
  side?: ReactNode;
}) {
  return (
    <button type="button" className="new-import__row" aria-label={side === "Connect" ? `Connect ${words}` : words} {...button}>
      <span className="new-import__icon">{isShape(icon) ? <SuiteIcon icon={icon} size={iconSize} /> : icon}</span>
      <span className="new-import__words">{words}{small}</span>
      {side ? <span className="new-import__side">{side}</span> : null}
    </button>
  );
}

const isShape = (icon: SuiteIconShape | ReactNode): icon is SuiteIconShape =>
  typeof icon === "object" && icon !== null && "body" in icon;

/** The makers' own marks, at the sizes Survey draws them. */
export const OneDriveLogo = () => <img src="/brand/onedrive-logo.svg" alt="" width={20} height={14} className="h-[14px] w-5 object-contain" />;
export const GoogleDriveLogo = () => <img src="/brand/googledrive-logo.svg" alt="" width={18} height={16} className="h-4 w-[18px] object-contain" />;
