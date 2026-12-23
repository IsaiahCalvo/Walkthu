import { createContext } from 'react';

// Walkthru stand-in for Survey's src/components/Tooltip.jsx. The vendored
// parts only call `useTooltip()(label, side)` and spread what it returns;
// Walkthru's one tooltip (src/lib/tooltip-host.ts) reads data-tip.
const tip = (label, side = 'below') => ({ 'data-tip': label, 'data-tip-side': side });

export const TooltipContext = createContext(tip);

export function useTooltip() {
  return tip;
}

/** A control's own handlers beside its hint (Walkthru's hint has no handlers). */
export const withOwnHandlers = (tip, own) => ({ ...tip, ...own });
