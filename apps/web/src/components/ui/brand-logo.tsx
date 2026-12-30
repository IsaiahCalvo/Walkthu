import type { CSSProperties } from "react";
import type { BrandLogoPicture } from "@/vendor/survey-look/brandLogos";
import type { SuiteIconShape } from "@/vendor/survey-look/suiteIcons";
import { SuiteIcon } from "./suite-icon";

/**
 * A logo: one of our apps, another maker's, or a kind of file (KAL-1072). They
 * come from Survey's one file (vendor/survey-look/brandLogos.js) and keep their
 * own colours. Every one is square.
 */
export function BrandLogo({ logo, size, className, style, ...data }: {
  logo: SuiteIconShape | BrandLogoPicture;
  /** Pixels; left out, the caller's CSS sizes it. */
  size?: number;
  className?: string;
  style?: CSSProperties;
  [data: `data-${string}`]: string | undefined;
}) {
  if ("body" in logo) return <SuiteIcon icon={logo} size={size} className={className} style={style} data-logo="" {...data} />;
  return <img src={logo.src} alt="" aria-hidden="true" draggable={false} width={size} height={size} className={className} style={style} data-logo="" {...data} />;
}
