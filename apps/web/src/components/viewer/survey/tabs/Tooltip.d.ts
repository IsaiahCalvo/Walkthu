import type { ComponentType, ReactNode, HTMLAttributes } from "react";
export const TooltipProvider: ComponentType<{children:ReactNode}>;
export function resetTooltipTiming(): void;

export function useTooltip(): (text: string, placement?: "above" | "below" | "left" | "right") => HTMLAttributes<HTMLElement>;
