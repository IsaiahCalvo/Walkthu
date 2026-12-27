import type { ReactElement } from "react";

type TextAlign = "left" | "center" | "right";
type VerticalAlign = "top" | "middle" | "bottom";

/** A missing or unknown value reads as "left" and "top". */
type Spot = {
  textAlign?: string;
  verticalAlign?: string;
  mixed?: boolean;
};

export function TextAlignGlyph(props: Spot & { size?: number }): ReactElement;

export default function TextAlignGrid(
  props: Spot & {
    canMoveUpDown?: boolean;
    onPick?: (align: { textAlign: TextAlign; verticalAlign: VerticalAlign }) => void;
    tip?: (label: string, side: string) => Record<string, string>;
    focusOnOpen?: boolean;
  },
): ReactElement;
