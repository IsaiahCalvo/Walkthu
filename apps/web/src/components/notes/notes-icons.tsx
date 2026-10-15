import type { SVGProps } from "react";

// List, table, text, and paperclip metaphors follow the approved Notes study.
// Lucide-derived glyphs: ISC license, Copyright Lucide Contributors.
export type NotesIconName =
  | "select" | "pan" | "text" | "table" | "shapes" | "draw"
  | "inline" | "text-box" | "callout" | "body" | "title" | "lists"
  | "bullet" | "number" | "check" | "rectangle" | "ellipse"
  | "polygon" | "polyline" | "line" | "arrow" | "pen" | "highlighter" | "eraser"
  | "erase-partial" | "erase-whole"
  | "bold" | "italic" | "underline" | "strike" | "chevron"
  | "align-left" | "align-center" | "align-right"
  | "undo" | "redo" | "plus" | "minus" | "fit" | "home" | "more"
  | "row" | "column" | "document" | "canvas";

const paths: Record<NotesIconName, React.ReactNode> = {
  select: <path d="m9.8 4.6 6 2.4c3.5 1.4 5.3 2.1 5.2 3.1-.1 1.1-1.9 1.6-5.5 2.6-1.1.3-1.6.4-2 .8-.4.4-.5.9-.8 2-1 3.6-1.5 5.4-2.6 5.5-1 .1-1.7-1.7-3.1-5.2l-2.4-6C3.2 6.2 2.5 4.3 3.4 3.4c.9-.9 2.8-.2 6.4 1.2Z" />,
  pan: <path d="M8 13.5V5a1.5 1.5 0 0 1 3 0v5M11 5V3.5a1.5 1.5 0 0 1 3 0V11m0-5.5a1.5 1.5 0 0 1 3 0V12m0-4.5a1.5 1.5 0 0 1 3 0V16c0 2-1 3.5-3 5-2 .8-6 .8-8 0L5 16c-1-1.5-1.5-2.5-.5-3.5L8 9" />,
  text: <><path d="M3 7V5a2 2 0 0 1 2-2h2m10 0h2a2 2 0 0 1 2 2v2m0 10v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" /><path d="M7 8h8M7 12h10M7 16h6" /></>,
  table: <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M12 3v18M3 9h18M3 15h18" /></>,
  shapes: <><circle cx="6.7" cy="6.7" r="4.2" /><rect x="13.5" y="4.7" width="8" height="8" rx=".9" /><path d="m11 14.2 4.8 7.2H6.2Z" /></>,
  draw: <><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.4 2.6a2.1 2.1 0 0 1 3 3l-9 9-3.7 1.3 1.3-3.7Z" /></>,
  inline: <path d="M4 6h16M4 12h16M4 18h10" />,
  "text-box": <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M7 8h8M7 12h10M7 16h6" /></>,
  callout: <><rect x="9" y="2" width="12" height="11" rx="2" /><path d="M12 6h6M12 9h4M9 10H7L3 21m0-5v5h5" /></>,
  body: <path d="M4 6h16M4 10h16M4 14h16M4 18h10" />,
  title: <path d="M4 5h16M12 5v15M8 20h8" />,
  lists: <path d="M8 5h13M13 12h8M13 19h8M3 10a2 2 0 0 0 2 2h3M3 5v12a2 2 0 0 0 2 2h3" />,
  bullet: <><path d="M8 5h13M8 12h13M8 19h13" /><path d="M3 5h.01M3 12h.01M3 19h.01" strokeWidth="3" /></>,
  number: <><path d="M11 5h10M11 12h10M11 19h10" /><g strokeWidth="1"><path d="M4 3h1v4M4 7h2M3.6 10.5c.5-1.4 3-1.4 3 0 0 1.2-3 2-3 3.5h3M3.6 17h1.7a1 1 0 0 1 0 2H4.2m1.1 0a1 1 0 0 1 0 2H3.6" /></g></>,
  check: <><path d="M13 5h8M13 12h8M13 19h8" /><rect x="3.5" y="2.5" width="5" height="5" rx=".8" /><path d="m3.5 12 1.6 1.6 3.4-3.4m-5 8.8 1.6 1.6 3.4-3.4" /></>,
  rectangle: <rect x="3" y="3" width="18" height="18" rx="2" />,
  ellipse: <circle cx="12" cy="12" r="9.3" />,
  polygon: <><path d="m12.8 5.4-5 1.2M5.7 9.1 5 14.7m1.7 2.6 5 1.3m3.2-1 3-3.3m.3-3.2-2.5-4.4" /><circle cx="14.7" cy="4.9" r="2" /><circle cx="5.9" cy="7.1" r="2" /><circle cx="4.8" cy="16.7" r="2" /><circle cx="13.6" cy="19.1" r="2" /><circle cx="19.2" cy="12.8" r="2" /></>,
  polyline: <><path d="m5.5 16.5 2.8-6.8m2.4-.6 1.9 1.5m2.8-.3L18 7.2" /><circle cx="4.8" cy="18.3" r="2" /><circle cx="9.1" cy="7.8" r="2" /><circle cx="14.2" cy="11.8" r="2" /><circle cx="19.3" cy="5.7" r="2" /></>,
  line: <path d="M3 21 21 3" />,
  arrow: <path d="M3 21 21 3M12 3h9v9" />,
  pen: <><path d="M21.2 6.8a2.8 2.8 0 0 0-4-4L3.8 16.2l-1.8 5.7 5.7-1.7Z" /><path d="m15 5 4 4" /></>,
  highlighter: <><path d="m17.5 3 3.5 3.5-10 12-3.5-1.7L4 21l-2-1 3-3-1-3Z" /><path d="m7.5 10 6 6M5 17l2.5 1.5" /></>,
  eraser: <g transform="rotate(45 12 12)"><rect x="7" y="4" width="10" height="16" rx="1.1" /><path d="M7 10h10" /></g>,
  "erase-partial": <><path d="M3 17c1-6 4-6 6 0m6 0c2-6 5-6 6 0" /><path d="m12 5-3 4 4 3 3-4Z" /></>,
  "erase-whole": <><path d="M3 17c3-8 6-8 9 0s6 8 9 0" strokeDasharray="2 3" /><path d="m12 5-3 4 4 3 3-4Z" /></>,
  bold: <path d="M7 4h6a4 4 0 0 1 0 8H7m0-8v16h7a4 4 0 0 0 0-8H7" />,
  italic: <path d="M19 4h-9m4 16H5M15 4 9 20" />,
  underline: <><path d="M6 3v8a6 6 0 0 0 12 0V3M4 21h16" /></>,
  strike: <path d="M18 5c-1-2-3-2-6-2-5 0-8 6-3 8l6 2c5 2 3 8-3 8-3 0-5-1-6-3M3 12h18" />,
  "align-left": <path d="M3 5h18M3 10h12M3 15h18M3 20h12" />,
  "align-center": <path d="M3 5h18M6 10h12M3 15h18M6 20h12" />,
  "align-right": <path d="M3 5h18M9 10h12M3 15h18M9 20h12" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  undo: <><path d="m8 5-5 5 5 5M3 10h10a7 7 0 0 1 0 14" transform="translate(0 -2)" /></>,
  redo: <><path d="m16 5 5 5-5 5M21 10H11a7 7 0 0 0 0 14" transform="translate(0 -2)" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  fit: <><path d="M3 8V3h5m8 0h5v5m0 8v5h-5M8 21H3v-5" /><rect x="7" y="7" width="10" height="10" rx="1" /></>,
  home: <><path d="M4 20V4h16M5 5l10 10M15 8v7H8" /></>,
  more: <><circle cx="5" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="19" cy="12" r="1" fill="currentColor" /></>,
  row: <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M3 15h18M12 3v12m-3 3h6m-3-2v4" /></>,
  column: <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 3v18M15 3v18M3 12h12m3-3v6m-2-3h4" /></>,
  document: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6M8 13h8M8 17h6" /></>,
  canvas: <><rect x="3" y="3" width="18" height="18" rx="2" /><rect x="6" y="6" width="7" height="5" rx="1" /><circle cx="16.5" cy="16.5" r="3" /></>,
};

export function NotesIcon({ name, ...props }: SVGProps<SVGSVGElement> & { name: NotesIconName }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...props}>{paths[name]}</svg>;
}
