// Walkthru stand-in for Survey's src/components/Tooltip.jsx. The vendored
// parts only call `useTooltip()(label, side)` and spread what it returns;
// Walkthru's one tooltip (src/lib/tooltip-host.ts) reads data-tip.
export function useTooltip() {
  return (label, side = 'below') => ({ 'data-tip': label, 'data-tip-side': side });
}
