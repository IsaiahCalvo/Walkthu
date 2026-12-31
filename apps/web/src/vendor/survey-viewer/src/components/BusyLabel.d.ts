import type { ReactNode } from "react";

/** The words on a button that works for a while: the button keeps its width. */
export default function BusyLabel(props: {
  busy?: boolean;
  /** What a screen reader hears meanwhile. */
  doing: string;
  children: ReactNode;
}): ReactNode;
