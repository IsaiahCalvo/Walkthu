import type { ReactNode, Ref } from "react";

type PanelState = { open: boolean; panel: string };
export function ToolbarsGlyph(props: { size?: number }): ReactNode;
export function ToolbarsMenu(props: {
  pinnedToolsOn?: boolean;
  panelState?: PanelState | null;
  onApplyPanel?: ((next: PanelState) => void) | null;
  renderButton: (state: {
    open: boolean;
    on: boolean;
    ref: Ref<HTMLButtonElement>;
    onClick: () => void;
  }) => ReactNode;
}): ReactNode;
