import type { ReactNode } from "react";
export function useAnnotationSnapping(): [boolean, () => void];
export function useSnappingShortcut(enabled?: boolean): void;
export function snappingLabel(on: boolean): string;
export function SnappingGlyph(props: { size?: number; off?: boolean }): ReactNode;
export default function SnappingToggle(props: { render: (state: { on: boolean; toggle: () => void }) => ReactNode }): ReactNode;
