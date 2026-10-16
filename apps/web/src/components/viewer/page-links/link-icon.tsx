import { createElement } from "react";
import Link2 from "lucide/dist/esm/icons/link-2.mjs";
import Plus from "lucide/dist/esm/icons/plus.mjs";
import Search from "lucide/dist/esm/icons/search.mjs";
import X from "lucide/dist/esm/icons/x.mjs";

const ICONS = { link: Link2, plus: Plus, search: Search, close: X };

/** Render the installed ISC icon library's nodes, rather than authored SVG art. */
export function LinkIcon({ name, size = 18 }: { name: keyof typeof ICONS; size?: number }) {
  return createElement("svg", { width: size, height: size, viewBox: "0 0 24 24",
    fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round",
    strokeLinejoin: "round", "aria-hidden": true },
  ...ICONS[name].map(([tag, attrs], index) => createElement(tag, { ...attrs, key: index })));
}

export function PageLinkToolButton({ active, onClick, disabled = false }: { active: boolean; onClick: () => void; disabled?: boolean }) {
  return <button type="button" aria-label="Link pages" aria-pressed={active}
    onClick={onClick} disabled={disabled} className="plf-tool"><LinkIcon name="link" /></button>;
}
