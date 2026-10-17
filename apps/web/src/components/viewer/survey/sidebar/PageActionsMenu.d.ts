import type { ComponentType } from "react";
import type { PageMenuEntry } from "./pageMenuItems";
export const PageMenuList: ComponentType<{ items: PageMenuEntry[]; mobile?: boolean; onPick: (key: string) => void; hoverBg?: string; dangerHoverBg?: string; onLayout?: () => void }>;
