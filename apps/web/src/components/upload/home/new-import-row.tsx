import type { ComponentPropsWithRef, ReactNode } from "react";
import { BrandLogo } from "@/components/ui/brand-logo";
import { SuiteIcon } from "@/components/ui/suite-icon";
import { logoGoogleDrive, logoOneDrive, logoPlot, logoSurvey } from "@/vendor/survey-look/brandLogos";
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

/** The makers' own logos, at the size Survey draws them. */
export const OneDriveLogo = () => <BrandLogo logo={logoOneDrive} size={18} />;
export const GoogleDriveLogo = () => <BrandLogo logo={logoGoogleDrive} size={18} />;
/** The app a file comes from. */
export const AppLogo = ({ app }: { app: "Survey" | "Plot" }) => <BrandLogo logo={app === "Plot" ? logoPlot : logoSurvey} size={18} />;
