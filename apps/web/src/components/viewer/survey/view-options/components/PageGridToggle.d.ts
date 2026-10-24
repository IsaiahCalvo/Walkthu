import type { ReactNode } from "react";
export function usePageGrid(): [boolean, () => void];
export function PageGridGlyph(props: { size?: number }): ReactNode;
export default function PageGridToggle(props: { render: (state: { on: boolean; toggle: () => void }) => ReactNode }): ReactNode;
