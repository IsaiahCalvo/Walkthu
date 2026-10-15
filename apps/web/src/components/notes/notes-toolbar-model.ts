import type { NotesCommand, NotesEngineState, NotesStyle, NotesSubTool, NotesTool } from "@walkthrough/notes-engine";
import type { NotesIconName } from "./notes-icons";

export interface NotesToolChoice {
  id: NotesSubTool;
  label: string;
  icon: NotesIconName;
  command?: NotesCommand;
}

export const NOTES_PRIMARY_TOOLS: readonly { id: NotesTool; label: string; icon: NotesIconName }[] = [
  { id: "select", label: "Select", icon: "select" },
  { id: "pan", label: "Pan", icon: "pan" },
  { id: "text", label: "Text", icon: "text" },
  { id: "shapes", label: "Shapes", icon: "shapes" },
  { id: "draw", label: "Draw", icon: "draw" },
];

const choices: Partial<Record<NotesTool, readonly NotesToolChoice[]>> = {
  text: [
    { id: "check", label: "Checklist", icon: "check", command: "list-check" },
    { id: "text-box", label: "Text box", icon: "text-box" },
    { id: "callout", label: "Callout", icon: "callout" },
  ],
  shapes: [
    { id: "rectangle", label: "Rectangle", icon: "rectangle" },
    { id: "ellipse", label: "Circle", icon: "ellipse" },
    { id: "polygon", label: "Polygon", icon: "polygon" },
    { id: "polyline", label: "Polyline", icon: "polyline" },
    { id: "line", label: "Line", icon: "line" },
    { id: "arrow", label: "Arrow", icon: "arrow" },
  ],
  draw: [
    { id: "pen", label: "Pen", icon: "pen" },
    { id: "highlighter", label: "Highlighter", icon: "highlighter" },
    { id: "eraser", label: "Eraser", icon: "eraser" },
  ],
};

export const NOTES_LIST_TOOLS: readonly NotesToolChoice[] = [
  { id: "bullet", label: "Bullet", icon: "bullet", command: "list-bullet" },
  { id: "number", label: "Number", icon: "number", command: "list-number" },
  { id: "check", label: "Checklist", icon: "check", command: "list-check" },
];

export const NOTES_MARKS: readonly { command: NotesCommand; label: string; icon: NotesIconName }[] = [
  { command: "bold", label: "Bold", icon: "bold" },
  { command: "italic", label: "Italic", icon: "italic" },
  { command: "underline", label: "Underline", icon: "underline" },
  { command: "strike", label: "Strikethrough", icon: "strike" },
];

export const NOTES_ALIGNMENTS: readonly { command: NotesCommand; value: "left" | "center" | "right"; label: string; icon: NotesIconName }[] = [
  { command: "align-left", value: "left", label: "Align left", icon: "align-left" },
  { command: "align-center", value: "center", label: "Align center", icon: "align-center" },
  { command: "align-right", value: "right", label: "Align right", icon: "align-right" },
];

export const NOTES_TABLE_COMMANDS: readonly { command: NotesCommand; label: string }[] = [
  { command: "table-row-above", label: "Add row above" },
  { command: "table-row-below", label: "Add row below" },
  { command: "table-column-left", label: "Add column left" },
  { command: "table-column-right", label: "Add column right" },
  { command: "table-merge", label: "Merge cells" },
  { command: "table-split", label: "Split cell" },
  { command: "table-delete-row", label: "Delete row" },
  { command: "table-delete-column", label: "Delete column" },
  { command: "table-delete", label: "Delete table" },
];

export const NOTES_WIDTHS = [1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 32, 50] as const;
export const NOTES_ERASER_SIZES = [1, 4, 8, 12, 16, 24, 32, 48, 64, 80, 100] as const;
export const NOTES_COLORS = [
  { value: "#ff0000", label: "Red" },
  { value: "#0000ff", label: "Blue" },
  { value: "#000000", label: "Black" },
] as const;

export function notesToolChoices(state: NotesEngineState, group: NotesTool): readonly NotesToolChoice[] {
  return (choices[group] ?? []).filter(choice => state.capabilities.tools[choice.id] === true
    && (!choice.command || state.capabilities.commands[choice.command] === true));
}

export function notesListChoices(state: NotesEngineState): readonly NotesToolChoice[] {
  return NOTES_LIST_TOOLS.filter(choice => state.capabilities.tools[choice.id] === true);
}

export function notesListPressed(state: NotesEngineState, choice: NotesSubTool): boolean {
  return state.textKind !== undefined ? state.textKind === choice : state.subTool === choice;
}

export function notesColumnWidths(width: number | undefined): number[] {
  return width !== undefined && Number.isFinite(width) && width >= 24 && width <= 10_000
    ? notesSizeChoices(width, [80, 120, 160, 180, 240, 320, 480, 640], 10_000) : [];
}

export function notesSizeChoices(value: number, presets: readonly number[], max: number): number[] {
  const values = presets.filter(size => Number.isFinite(size) && size > 0 && size <= max);
  if (Number.isFinite(value) && value > 0 && value <= max) values.push(value);
  return [...new Set(values)].sort((a, b) => a - b);
}

export function notesMarkPressed(state: NotesEngineState, command: NotesCommand): boolean {
  return command === "bold" ? state.style.bold
    : command === "italic" ? state.style.italic
      : command === "underline" ? state.style.underline
        : command === "strike" ? state.style.strike : false;
}

export function notesStyleAvailable(state: NotesEngineState, style: keyof NotesStyle): boolean {
  return state.capabilities.styles ? state.capabilities.styles[style] === true : true;
}

export interface NotesHsv { h: number; s: number; v: number }

const colorClamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const hexPair = (value: number) => Math.round(colorClamp(value, 0, 255)).toString(16).padStart(2, "0");

export function notesNormalizeHex(value: string): string | null {
  const hex = value.trim().replace(/^#/, "");
  if (/^[0-9a-f]{6}$/i.test(hex)) return `#${hex.toLowerCase()}`;
  if (/^[0-9a-f]{3}$/i.test(hex)) return `#${hex.split("").map(letter => letter + letter).join("").toLowerCase()}`;
  return null;
}

export function notesHexToHsv(hex: string): NotesHsv {
  const value = parseInt((notesNormalizeHex(hex) ?? "#000000").slice(1), 16);
  const r = ((value >> 16) & 255) / 255;
  const g = ((value >> 8) & 255) / 255;
  const b = (value & 255) / 255;
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  let hue = 0;
  if (delta) hue = 60 * (max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4);
  return { h: hue < 0 ? hue + 360 : hue, s: max ? delta / max * 100 : 0, v: max * 100 };
}

export function notesHsvToHex({ h, s, v }: NotesHsv): string {
  const hue = ((h % 360) + 360) % 360;
  const saturation = colorClamp(s, 0, 100) / 100;
  const value = colorClamp(v, 0, 100) / 100;
  const channel = (n: number) => {
    const k = (n + hue / 60) % 6;
    return value - value * saturation * Math.max(Math.min(k, 4 - k, 1), 0);
  };
  return `#${hexPair(channel(5) * 255)}${hexPair(channel(3) * 255)}${hexPair(channel(1) * 255)}`;
}

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const light = lightness / 100;
  const chroma = (1 - Math.abs(2 * light - 1)) * saturation / 100;
  const h = hue / 60;
  const x = chroma * (1 - Math.abs(h % 2 - 1));
  const channels = h < 1 ? [chroma, x, 0] : h < 2 ? [x, chroma, 0] : h < 3 ? [0, chroma, x]
    : h < 4 ? [0, x, chroma] : h < 5 ? [x, 0, chroma] : [chroma, 0, x];
  const m = light - chroma / 2;
  return `#${channels.map(channel => hexPair((channel + m) * 255)).join("")}`;
}

// Survey's approved eight-column grid: six lightness rows, seven hues + grey.
export const NOTES_COLOR_GRID = [88, 72, 56, 44, 32, 20].flatMap((lightness, row) => [
  ...Array.from({ length: 7 }, (_, column) => hslToHex(Math.round(column * 360 / 7), 85, lightness)),
  hslToHex(0, 0, [100, 80, 60, 45, 25, 8][row]!),
]);

export function notesColorSwatch(value: string): { ring: string; check: string; hairline: boolean } {
  const hex = notesNormalizeHex(value);
  if (!hex) return { ring: "#d7dce5", check: "#ffffff", hairline: false };
  const number = parseInt(hex.slice(1), 16);
  const linear = (channel: number) => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  const luminance = .2126 * linear(((number >> 16) & 255) / 255) + .7152 * linear(((number >> 8) & 255) / 255) + .0722 * linear((number & 255) / 255);
  const contrast = (Math.max(luminance, .0107) + .05) / (Math.min(luminance, .0107) + .05);
  return { ring: contrast < 1.6 ? "#d7dce5" : value, check: luminance > .45 ? "#0b0d12" : "#ffffff", hairline: contrast < 1.6 };
}
