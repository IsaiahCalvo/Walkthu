import type { PageSide } from "@/lib/indoor-page-links";
import { DEMO_PAGES } from "./fixtures";
export const SIDE_LABEL: Record<PageSide, string> = {
  top: "Above",
  right: "Right",
  bottom: "Below",
  left: "Left",
};
export const ARROWS: Record<PageSide, string> = {
  top: "↑",
  right: "→",
  bottom: "↓",
  left: "←",
};
export function pageFor(key: string) {
  return DEMO_PAGES.find((page) => page.key === key)!;
}
