import type { CSSProperties } from "react";
type TextStyleInput = { innerWidth: number | string; fontSize: number; fontFamily?: string; fontWeight?: string; fontStyle?: string; color?: string; textAlign?: string; verticalAlign?: string; underline?: boolean; linethrough?: boolean; lineHeight?: number };
export function buildPlainTextContentStyle(input: TextStyleInput & { innerDisplayHeight: number | string }): CSSProperties;
export function buildCalloutTextContentStyle(input: TextStyleInput & { boxHeightWithDescenders: number }): CSSProperties;
