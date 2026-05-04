"use client";

import {
  type CSSProperties,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { shouldPulseAdjustIconButton } from "./templates-panel-behavior";
import {
  createSignedUploadUrlForNodeTypeIconAction,
  createTemplateAction,
  createTemplateNodeTypeAction,
  updateTemplateAction,
  updateTemplateNodeTypeAction,
} from "@/app/actions";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";

type Props = {
  templates: TemplateRecord[];
};

const DEFAULT_RING = "#e07a5e";
// White fill matches the Default-node tile in the viewer dock so a freshly-
// created category looks the same as the Default node until the user picks
// otherwise. Existing categories whose `fill_color` was set to the prior
// dark default (`#1c1c1e`) keep that value — change them via the Templates
// page's Fill swatches.
const DEFAULT_FILL = "#ffffff";

// Pure black + white pinned to the front so they're always findable —
// they're the most common defaults a user reaches for.
const PRESET_COLORS = [
  "#000000",
  "#ffffff",
  "#dc2626",
  "#d97706",
  "#ca8a04",
  "#16a34a",
  "#0891b2",
  "#2563eb",
  "#7c3aed",
  "#db2777",
  "#525252",
];

// Default glyph derived from a category name when the user hasn't typed a
// custom one and no icon image is uploaded. Preserves the case the user
// chose — a category named "alarms" defaults to "a", not "A". Letters,
// numbers, and special chars all pass through unchanged.
// YIQ luminance → black or white. Used to pick a glyph color that
// contrasts well against the ring when fill is transparent (the user
// intentionally asked for "no fill" so the glyph sits over the page
// surface). YIQ is the practical color-theory choice here — matches
// what eyes perceive without the WCAG formula's gamma overhead.
function pickContrastTextColor(bgHex: string): "#000000" | "#ffffff" {
  const m = bgHex.trim().replace("#", "");
  if (m.length !== 6) return "#000000";
  const r = parseInt(m.slice(0, 2), 16);
  const g = parseInt(m.slice(2, 4), 16);
  const b = parseInt(m.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return "#000000";
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 128 ? "#000000" : "#ffffff";
}

function glyphFor(name: string | null | undefined) {
  if (!name) return "·";
  const c = name.trim().charAt(0);
  return c || "·";
}

// Pick a ring color for a fresh category. Prefers PRESET_COLORS that are
// not already in use within the template so each new category visually
// differentiates without manual editing. Falls back to any preset (random)
// once the curated palette is exhausted.
function pickUniqueRingColor(
  templateNodeTypes: ReadonlyArray<{ color: string | null }>,
): string {
  const used = new Set(
    templateNodeTypes.map((t) => (t.color ?? "").toLowerCase()),
  );
  const available = PRESET_COLORS.filter((c) => !used.has(c.toLowerCase()));
  const pool = available.length > 0 ? available : PRESET_COLORS;
  return pool[Math.floor(Math.random() * pool.length)];
}

// Resolve what to actually render inside a node circle. Source of truth, in
// priority order: uploaded icon image → custom glyph text → first-letter
// fallback derived from the name. Mirrors the rules used by <Pin> on the
// canvas and <NodeDock> in the viewer so the three views always agree.
export function resolveNodeGlyph(
  nodeType:
    | {
        name?: string | null;
        glyph?: string | null;
        iconSignedUrl?: string | null;
      }
    | null
    | undefined,
): { kind: "icon"; url: string } | { kind: "glyph"; text: string } {
  const iconUrl = nodeType?.iconSignedUrl ?? null;
  if (iconUrl) return { kind: "icon", url: iconUrl };
  const customGlyph = nodeType?.glyph?.trim();
  if (customGlyph) return { kind: "glyph", text: customGlyph.slice(0, 2) };
  return { kind: "glyph", text: glyphFor(nodeType?.name) };
}

function NodePin({
  type,
  size = 28,
}: {
  type: {
    color: string | null;
    fill: string | null;
    textColor: string | null;
    glyph: string | null;
    iconUrl: string | null;
    name: string | null;
    iconMode?: "inset" | "fullbleed" | null;
    iconOffsetX?: number | null;
    iconOffsetY?: number | null;
    iconScale?: number | null;
  };
  size?: number;
}) {
  // Both `""` (editor state) and `null` (canonical DB value) mean
  // "explicit transparent" — render no ring / no fill in either case.
  // Only `undefined` (e.g. test fixtures that omit the field) falls
  // through to the app defaults.
  const ringIsTransparent = type.color === "" || type.color === null;
  const fillIsTransparent = type.fill === "" || type.fill === null;
  const ring = ringIsTransparent ? null : (type.color ?? DEFAULT_RING);
  const fill = fillIsTransparent ? null : (type.fill ?? DEFAULT_FILL);
  // Glyph text color contract:
  //   - explicit value  → use it
  //   - fill transparent → auto-contrast off the ring (or default to
  //                        white when ring is also transparent)
  //   - else            → use the ring color (matches established UX)
  const text = type.textColor
    ? type.textColor
    : fillIsTransparent
      ? ring
        ? pickContrastTextColor(ring)
        : "#ffffff"
      : (ring ?? "#000000");
  const resolved = resolveNodeGlyph({
    name: type.name,
    glyph: type.glyph,
    iconSignedUrl: type.iconUrl,
  });
  const isFullbleed = type.iconMode === "fullbleed" && resolved.kind === "icon";
  const offX = type.iconOffsetX ?? 0;
  const offY = type.iconOffsetY ?? 0;
  const scale = type.iconScale ?? 1;
  const iconTransform = `translate(${offX * 50}%, ${offY * 50}%) scale(${scale})`;

  // Fullbleed: the image IS the node. No circle, no clip, no border. Whatever
  // shape the upload has — a transparent-PNG camera, an arrow, a logo — that
  // is the node. We use object-contain so the full image is visible (a
  // transparent camera-shaped PNG should look like a camera, not be cropped
  // to a circle).
  if (isFullbleed) {
    return (
      <span
        className="inline-flex shrink-0 items-center justify-center"
        style={{ width: size, height: size }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- signed URL is runtime data */}
        <img
          src={resolved.url}
          alt=""
          className="h-full w-full object-contain"
          style={{ transform: iconTransform, transformOrigin: "center center" }}
          draggable={false}
        />
      </span>
    );
  }

  // White glyph on transparent fill needs a black outline so it stays
  // readable against light surfaces. -webkit-text-stroke + paint-order
  // gives a vector-crisp 1px outline (no antialiasing artifacts that
  // text-shadow produces at small font sizes). Works in Chrome / Edge /
  // Safari / Firefox 49+.
  const needsOutline = fillIsTransparent && text.toLowerCase() === "#ffffff";
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-mono"
      style={{
        width: size,
        height: size,
        border: ring
          ? `${Math.max(2, size * 0.11)}px solid ${ring}`
          : "0",
        background: fill ?? "transparent",
        color: text,
        fontSize: size * 0.42,
        fontWeight: 600,
        letterSpacing: 0,
        WebkitTextStroke: needsOutline ? "1px #000" : undefined,
        paintOrder: needsOutline ? "stroke fill" : undefined,
      } as CSSProperties}
    >
      {resolved.kind === "icon" ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed URL is runtime data
        <img
          src={resolved.url}
          alt=""
          className="h-full w-full object-cover"
          style={{ transform: iconTransform, transformOrigin: "center center" }}
          draggable={false}
        />
      ) : (
        resolved.text
      )}
    </span>
  );
}

function FloorSnippet({
  pinColor,
  pinFill,
  pinTextColor,
  glyph,
  iconUrl,
  name,
  iconMode,
  iconOffsetX,
  iconOffsetY,
  iconScale,
}: {
  pinColor: string;
  pinFill: string;
  pinTextColor: string | null;
  glyph: string | null;
  iconUrl: string | null;
  name: string | null;
  iconMode?: "inset" | "fullbleed" | null;
  iconOffsetX?: number | null;
  iconOffsetY?: number | null;
  iconScale?: number | null;
}) {
  return (
    <div
      className="relative aspect-[4/3] w-full overflow-hidden rounded-[2px] border"
      style={{
        background: "var(--paper-deep)",
        borderColor: "var(--rule)",
      }}
    >
      <svg
        viewBox="0 0 200 150"
        className="absolute inset-0 h-full w-full"
        fill="none"
        stroke="currentColor"
        strokeWidth="0.8"
        style={{ color: "var(--rule-strong)" }}
      >
        <rect x="10" y="10" width="180" height="130" />
        <line x1="10" y1="60" x2="120" y2="60" />
        <line x1="120" y1="10" x2="120" y2="100" />
        <line x1="120" y1="100" x2="190" y2="100" />
        <line x1="60" y1="60" x2="60" y2="140" />
      </svg>
      <div
        className="absolute"
        style={{ left: "62%", top: "38%", transform: "translate(-50%, -50%)" }}
      >
        <NodePin
          type={{
            color: pinColor,
            fill: pinFill,
            textColor: pinTextColor,
            glyph,
            iconUrl,
            name,
            iconMode,
            iconOffsetX,
            iconOffsetY,
            iconScale,
          }}
          size={28}
        />
      </div>
    </div>
  );
}

// Reusable color picker — palette + native color input + hex paste field.
// Used for ring, fill, and glyph text color so all three controls behave
// identically. `value` may be empty to mean "no color" / "fall back at
// render time" (used by the text color which defaults to the ring color).
function ColorEditor({
  value,
  onChange,
  swatches,
  allowEmpty = false,
  emptyLabel = "Auto",
}: {
  value: string;
  onChange: (next: string) => void;
  swatches: readonly string[];
  allowEmpty?: boolean;
  emptyLabel?: string;
}) {
  const isEmpty = value === "";
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {allowEmpty ? (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label={emptyLabel}
            title={emptyLabel}
            className="flex h-6 w-6 items-center justify-center rounded-full border-2"
            style={{
              borderColor: isEmpty ? "var(--ink)" : "var(--rule-strong)",
              outline: isEmpty ? "1px solid var(--ink)" : "1px solid var(--rule)",
              background:
                "linear-gradient(45deg, var(--paper) 47%, var(--accent) 47%, var(--accent) 53%, var(--paper) 53%)",
            }}
          />
        ) : null}
        {swatches.map((c) => {
          const active = !isEmpty && value.toLowerCase() === c.toLowerCase();
          return (
            <button
              key={c}
              type="button"
              onClick={() => onChange(c)}
              aria-label={c}
              title={c}
              className="h-6 w-6 rounded-full border-2 transition-transform"
              style={{
                background: c,
                borderColor: active ? "var(--ink)" : "var(--paper)",
                outline: active ? "1px solid var(--ink)" : "1px solid var(--rule)",
              }}
            />
          );
        })}
        <label
          className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-dashed"
          style={{ borderColor: "var(--rule-strong)" }}
          title="Custom color"
        >
          <input
            type="color"
            value={isEmpty ? "#000000" : value}
            onChange={(e) => onChange(e.target.value)}
            className="h-0 w-0 opacity-0"
          />
          <svg
            viewBox="0 0 16 16"
            className="h-3 w-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            style={{ color: "var(--ink-muted)" }}
          >
            <path d="M3 13 L13 3 M10 3 H13 V6" />
          </svg>
        </label>
      </div>
      <input
        type="text"
        value={value}
        placeholder={allowEmpty ? "auto · paste hex" : "#000000 — paste hex"}
        onChange={(e) => onChange(e.target.value.trim())}
        spellCheck={false}
        className="rounded-[2px] border bg-transparent px-2 py-1 font-mono text-[11px] focus:outline-none"
        style={{ borderColor: "var(--rule)", color: "var(--ink)" }}
      />
    </div>
  );
}

function ColorPreviewSwatch({ value }: { value: string }) {
  const isTransparent = value.trim() === "";
  return (
    <span
      className="h-4 w-4 rounded-full border"
      style={{
        background: isTransparent
          ? "linear-gradient(45deg, transparent 46%, var(--accent) 46%, var(--accent) 54%, transparent 54%)"
          : value,
        borderColor: isTransparent ? "var(--rule-strong)" : "var(--paper)",
        outline: "1px solid var(--rule-strong)",
      }}
    />
  );
}

function CollapsibleSection({
  label,
  open,
  onToggle,
  preview,
  disabled = false,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  preview?: React.ReactNode;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-[var(--paper-deep)]"
        aria-disabled={disabled}
      >
        <span
          className="font-mono text-[10px] uppercase tracking-[0.12em]"
          style={{ color: "var(--ink-quiet)" }}
        >
          {label}
        </span>
        <span className="flex items-center gap-2">
          {preview}
          <svg
            viewBox="0 0 16 16"
            aria-hidden="true"
            className="h-3 w-3 transition-transform"
            style={{
              color: "var(--ink-muted)",
              opacity: disabled ? 0.35 : 1,
              transform: open ? "rotate(180deg)" : "rotate(0deg)",
            }}
          >
            <path
              d="M4 6 L8 10 L12 6"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>
      {open ? (
        <div
          className="border-t px-3 py-2"
          style={{ borderColor: "var(--rule)" }}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

// Drag-to-pan + slider-to-scale icon framing editor. Modal-style; commits
// state via parent callbacks on every change so the live <NodePin> preview
// updates in real time. Persistence is on the parent's Save button.
function IconFramingModal({
  iconUrl,
  ringColor,
  fillColor,
  iconMode,
  setIconMode,
  offsetX,
  offsetY,
  setOffsetX,
  setOffsetY,
  scale,
  setScale,
  onClose,
}: {
  iconUrl: string;
  ringColor: string;
  fillColor: string;
  iconMode: "inset" | "fullbleed";
  setIconMode: (m: "inset" | "fullbleed") => void;
  offsetX: number;
  offsetY: number;
  setOffsetX: (n: number) => void;
  setOffsetY: (n: number) => void;
  scale: number;
  setScale: (n: number) => void;
  onClose: () => void;
}) {
  const previewRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    baseOffsetX: number;
    baseOffsetY: number;
  } | null>(null);
  const PREVIEW_PX = 220;
  const isFullbleed = iconMode === "fullbleed";
  const transform = `translate(${offsetX * 50}%, ${offsetY * 50}%) scale(${scale})`;

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseOffsetX: offsetX,
      baseOffsetY: offsetY,
    };
  }
  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragStartRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    // Movement in px → fraction of preview, then * 2 because offset = -1..1
    // covers ±50% transform (i.e. half of the box).
    const dx = (e.clientX - drag.startX) / PREVIEW_PX;
    const dy = (e.clientY - drag.startY) / PREVIEW_PX;
    setOffsetX(Math.max(-1, Math.min(1, drag.baseOffsetX + dx * 2)));
    setOffsetY(Math.max(-1, Math.min(1, drag.baseOffsetY + dy * 2)));
  }
  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStartRef.current = null;
  }

  return (
    <div
      role="dialog"
      aria-label="Adjust icon framing"
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.65)" }}
      onClick={onClose}
    >
      <div
        className="rounded-[2px] border p-6"
        style={{
          background: "var(--paper)",
          borderColor: "var(--rule-strong)",
          width: 320,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3
          className="mb-1 font-mono text-[10px] uppercase tracking-[0.14em]"
          style={{ color: "var(--ink-quiet)" }}
        >
          Adjust icon
        </h3>
        <p className="mb-4 text-[12px]" style={{ color: "var(--ink-muted)" }}>
          Drag the icon to pan. Use the slider to zoom.
        </p>
        <div className="flex justify-center">
          <div
            ref={previewRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className={`relative cursor-grab touch-none active:cursor-grabbing ${
              isFullbleed ? "" : "overflow-hidden"
            }`}
            style={{
              width: PREVIEW_PX,
              height: PREVIEW_PX,
              borderRadius: isFullbleed ? 0 : "50%",
              border: isFullbleed ? "0" : `${Math.max(4, PREVIEW_PX * 0.06)}px solid ${ringColor}`,
              background: isFullbleed ? "transparent" : fillColor,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- signed URL */}
            <img
              src={iconUrl}
              alt=""
              draggable={false}
              className={`absolute left-0 top-0 h-full w-full select-none ${
                isFullbleed ? "object-contain" : "object-cover"
              }`}
              style={{ transform, transformOrigin: "center center" }}
            />
          </div>
        </div>

        <div className="mt-4 grid gap-2">
          <label
            className="font-mono text-[10px] uppercase tracking-[0.12em]"
            style={{ color: "var(--ink-quiet)" }}
          >
            Zoom · {scale.toFixed(2)}×
          </label>
          <input
            type="range"
            min={0.5}
            max={3}
            step={0.05}
            value={scale}
            onChange={(e) => setScale(parseFloat(e.target.value))}
            className="w-full"
          />
        </div>

        <div className="mt-4 grid gap-2">
          <span
            className="font-mono text-[10px] uppercase tracking-[0.12em]"
            style={{ color: "var(--ink-quiet)" }}
          >
            Form factor
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setIconMode("inset")}
              data-active={!isFullbleed}
              className="flex-1 rounded-[2px] border px-3 py-1.5 text-[12px] transition-colors"
              style={{
                background: !isFullbleed ? "var(--ink)" : "transparent",
                color: !isFullbleed ? "var(--paper)" : "var(--ink-muted)",
                borderColor: !isFullbleed ? "var(--ink)" : "var(--rule-strong)",
              }}
            >
              Inset · ringed
            </button>
            <button
              type="button"
              onClick={() => setIconMode("fullbleed")}
              data-active={isFullbleed}
              className="flex-1 rounded-[2px] border px-3 py-1.5 text-[12px] transition-colors"
              style={{
                background: isFullbleed ? "var(--ink)" : "transparent",
                color: isFullbleed ? "var(--paper)" : "var(--ink-muted)",
                borderColor: isFullbleed ? "var(--ink)" : "var(--rule-strong)",
              }}
            >
              No ring
            </button>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setOffsetX(0);
              setOffsetY(0);
              setScale(1);
            }}
            className="text-[12px]"
            style={{ color: "var(--ink-muted)" }}
          >
            Recenter
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[2px] px-4 py-1.5 text-[12px] font-medium"
            style={{ background: "var(--ink)", color: "var(--paper)" }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

const editorialVars: CSSProperties & Record<`--${string}`, string> = {
  "--paper": "#1c1c1e",
  "--paper-deep": "#131315",
  "--paper-overlay": "#1c1c1ecc",
  "--ink": "#e8e7e2",
  "--ink-soft": "#d2d1cc",
  "--ink-muted": "#8c8c8a",
  "--ink-quiet": "#5c5c5a",
  "--rule": "#2c2c2f",
  "--rule-strong": "#3f3f43",
  "--accent": "#e07a5e",
  "--accent-tint": "#e07a5e26",
};

export function TemplatesPanel({ templates }: Props) {
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    templates[0]?.id ?? "",
  );
  const [selectedTypeId, setSelectedTypeId] = useState(
    templates[0]?.nodeTypes[0]?.id ?? "",
  );
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [typeName, setTypeName] = useState("");
  const [creatingType, setCreatingType] = useState(false);
  // Inline rename state. Two independent rename targets:
  //  - `renamingTypeId` — the category whose name is being edited in the
  //    right-side identity row (the big NodePin + name + Save button block).
  //  - `renamingTemplate` — true when the H2 template heading is being
  //    edited. Only one is ever open at a time. Both share Enter-to-commit /
  //    Escape-to-cancel / blur-to-commit semantics.
  const [renamingTypeId, setRenamingTypeId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [renamingTemplate, setRenamingTemplate] = useState(false);
  const [templateRenameDraft, setTemplateRenameDraft] = useState("");
  // Optimistic node types — added at the moment "Add" is clicked so the
  // tile shows up instantly without waiting on router.refresh(). Once the
  // server round-trip lands, the real entry with the same id arrives via
  // props and the merge below dedupes it out automatically.
  const [pendingTypes, setPendingTypes] = useState<NodeTypeRecord[]>([]);
  // Optimistic field-level patches keyed by node-type id. Applied at render
  // time over the canonical record from props, so renames + appearance
  // edits surface instantly across every tile + preview without waiting
  // on the server round-trip. Dropped on the next props update once the
  // canonical record catches up to each patched field.
  const [appearancePatches, setAppearancePatches] = useState<
    Record<string, Partial<NodeTypeRecord>>
  >({});

  const [ringColor, setRingColor] = useState(DEFAULT_RING);
  const [fillColor, setFillColor] = useState(DEFAULT_FILL);
  // Empty string means "use ring color" — render-time fallback. Persisted as
  // null when empty, otherwise as the entered hex string.
  const [textColor, setTextColor] = useState<string>("");
  const [glyph, setGlyph] = useState<string>("C");
  const [iconMode, setIconMode] = useState<"inset" | "fullbleed">("inset");
  // Icon framing — pan offset in [-1, 1], scale in [0.1, 4]. Live preview
  // tracks these in real time; only persisted when the user hits Save.
  const [iconOffsetX, setIconOffsetX] = useState(0);
  const [iconOffsetY, setIconOffsetY] = useState(0);
  const [iconScale, setIconScale] = useState(1);
  const [framingOpen, setFramingOpen] = useState(false);
  const [iconOnlyNotice, setIconOnlyNotice] = useState(false);
  // Collapsible color sections — closed by default to keep the panel short.
  const [openSection, setOpenSection] = useState<"ring" | "fill" | "text" | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const selectedTemplate = useMemo(() => {
    const real = templates.find((t) => t.id === selectedTemplateId) ?? null;
    if (!real) return null;
    // Step 1 — apply field patches over the canonical records (rename,
    // colors, glyph, icon framing).
    const patched = real.nodeTypes.map((nt) => {
      const patch = appearancePatches[nt.id];
      return patch ? { ...nt, ...patch } : nt;
    });
    // Step 2 — append optimistic new tiles that the server hasn't yet
    // confirmed.
    if (pendingTypes.length === 0) return { ...real, nodeTypes: patched };
    const existingIds = new Set(patched.map((t) => t.id));
    const additions = pendingTypes.filter(
      (p) => p.template_id === real.id && !existingIds.has(p.id),
    );
    if (additions.length === 0) return { ...real, nodeTypes: patched };
    return { ...real, nodeTypes: [...patched, ...additions] };
  }, [templates, selectedTemplateId, pendingTypes, appearancePatches]);

  // Drop pending entries once the canonical templates prop catches up so the
  // optimistic list doesn't grow unbounded across many adds.
  useEffect(() => {
    if (pendingTypes.length === 0) return;
    const realIds = new Set(
      templates.flatMap((t) => t.nodeTypes.map((nt) => nt.id)),
    );
    setPendingTypes((prev) => prev.filter((p) => !realIds.has(p.id)));
  }, [templates, pendingTypes.length]);

  // Drop patch fields whose canonical value now matches the patched value
  // (server has caught up). Keeps the patch map small over many edits.
  useEffect(() => {
    if (Object.keys(appearancePatches).length === 0) return;
    setAppearancePatches((prev) => {
      const next: Record<string, Partial<NodeTypeRecord>> = {};
      const allRecords = templates.flatMap((t) => t.nodeTypes);
      for (const [id, patch] of Object.entries(prev)) {
        const real = allRecords.find((nt) => nt.id === id);
        if (!real) {
          next[id] = patch;
          continue;
        }
        const remaining: Partial<NodeTypeRecord> = {};
        let kept = false;
        for (const [k, v] of Object.entries(patch)) {
          // Blob URLs never equal the canonical signed URL — drop the
          // patch as soon as the server has issued any iconSignedUrl so
          // we stop showing the (memory-bound) blob.
          if (
            k === "iconSignedUrl" &&
            typeof v === "string" &&
            v.startsWith("blob:") &&
            real.iconSignedUrl
          ) {
            try {
              URL.revokeObjectURL(v);
            } catch {
              /* ignore */
            }
            continue;
          }
          const realVal = (real as Record<string, unknown>)[k];
          // For color fields, "" (editor state) and null (DB) are
          // semantically the same "transparent" — treat them as equal so
          // the patch can be dropped once the server confirms.
          const isColorField =
            k === "color" || k === "fill_color" || k === "text_color";
          const colorEquivalent =
            isColorField &&
            ((v === "" && realVal === null) || (v === null && realVal === ""));
          if (realVal !== v && !colorEquivalent) {
            (remaining as Record<string, unknown>)[k] = v;
            kept = true;
          }
        }
        if (kept) next[id] = remaining;
      }
      return next;
    });
  }, [templates]);
  const selectedType = useMemo(
    () =>
      selectedTemplate?.nodeTypes.find((t) => t.id === selectedTypeId) ??
      selectedTemplate?.nodeTypes[0] ??
      null,
    [selectedTemplate, selectedTypeId],
  );
  const selectedTypeHasIcon = Boolean(selectedType?.iconSignedUrl);
  const iconOnlyMode = selectedTypeHasIcon && iconMode === "fullbleed";
  const pulseAdjustIconButton = shouldPulseAdjustIconButton({
    iconOnlyMode,
    rejectedDropdownPulse: iconOnlyNotice,
  });

  function showIconOnlyNotice() {
    setIconOnlyNotice(true);
  }

  function setIconModeAndSync(nextMode: "inset" | "fullbleed") {
    setIconMode(nextMode);
    if (nextMode === "fullbleed") {
      setRingColor("");
      setFillColor("");
      setTextColor("");
      setOpenSection(null);
    }
  }

  function toggleColorSection(section: "ring" | "fill" | "text") {
    if (iconOnlyMode) {
      showIconOnlyNotice();
      return;
    }
    setOpenSection(openSection === section ? null : section);
  }

  useEffect(() => {
    if (!iconOnlyNotice) return;
    const timeout = window.setTimeout(() => setIconOnlyNotice(false), 2200);
    return () => window.clearTimeout(timeout);
  }, [iconOnlyNotice]);

  useEffect(() => {
    if (!iconOnlyMode) return;
    setRingColor("");
    setFillColor("");
    setTextColor("");
    setOpenSection(null);
  }, [iconOnlyMode]);

  useEffect(() => {
    if (selectedTemplateId || templates.length === 0) return;
    setSelectedTemplateId(templates[0]?.id ?? "");
  }, [selectedTemplateId, templates]);

  useEffect(() => {
    if (!selectedTemplate) return;
    if (
      selectedTypeId &&
      selectedTemplate.nodeTypes.some((t) => t.id === selectedTypeId)
    ) {
      return;
    }
    setSelectedTypeId(selectedTemplate.nodeTypes[0]?.id ?? "");
  }, [selectedTemplate, selectedTypeId]);

  useEffect(() => {
    if (!selectedType) return;
    // Empty string in editor state mirrors null in DB (= "transparent") so
    // dirty-checks and round-trips line up. We only fall back to the app
    // default if both are missing for some legacy reason.
    setRingColor(selectedType.color ?? "");
    setFillColor(selectedType.fill_color ?? "");
    setTextColor(selectedType.text_color ?? "");
    setGlyph(selectedType.glyph?.trim() || glyphFor(selectedType.name));
    setIconMode(selectedType.icon_mode === "fullbleed" ? "fullbleed" : "inset");
    setIconOffsetX(selectedType.icon_offset_x ?? 0);
    setIconOffsetY(selectedType.icon_offset_y ?? 0);
    setIconScale(selectedType.icon_scale ?? 1);
    // Re-sync only when the user picks a different category — otherwise
    // optimistic patches would clobber whatever the user is currently
    // typing/dragging.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedType?.id]);

  // Save button gating: enabled only when at least one appearance field
  // diverges from the persisted record. After a successful save the parent
  // refresh re-runs the sync effect above, so this naturally returns to false
  // without an explicit reset.
  const isAppearanceDirty = useMemo(() => {
    if (!selectedType) return false;
    const baseGlyph = selectedType.glyph?.trim() || glyphFor(selectedType.name);
    const baseTextColor = selectedType.text_color ?? "";
    const baseIconMode =
      selectedType.icon_mode === "fullbleed" ? "fullbleed" : "inset";
    // Editor state holds "" when canonical is null ("transparent"), so a
    // direct equality compare is enough.
    const ringMatchesCurrent = ringColor === (selectedType.color ?? "");
    const fillMatchesCurrent = fillColor === (selectedType.fill_color ?? "");
    // A queued rename also counts as dirty so Save lights up after a
    // double-click rename even if no other field changed.
    const queuedNameDifferent =
      typeof appearancePatches[selectedType.id]?.name === "string" &&
      appearancePatches[selectedType.id]?.name !== selectedType.name;
    return (
      !ringMatchesCurrent ||
      !fillMatchesCurrent ||
      textColor !== baseTextColor ||
      glyph !== baseGlyph ||
      iconMode !== baseIconMode ||
      iconOffsetX !== (selectedType.icon_offset_x ?? 0) ||
      iconOffsetY !== (selectedType.icon_offset_y ?? 0) ||
      iconScale !== (selectedType.icon_scale ?? 1) ||
      queuedNameDifferent
    );
  }, [
    selectedType,
    ringColor,
    fillColor,
    textColor,
    glyph,
    iconMode,
    iconOffsetX,
    iconOffsetY,
    iconScale,
    appearancePatches,
  ]);

  // Cancel: discard local edits + drop any optimistic patch for this
  // category, re-syncing both back to the canonical record. Used by the
  // Cancel button under the floor preview.
  function cancelEdits() {
    if (!selectedType) return;
    const id = selectedType.id;
    setAppearancePatches((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    // Look up the canonical record (props), not the patched view, since
    // the patched view still holds the in-flight edits.
    const canonical = templates
      .find((t) => t.id === selectedTemplateId)
      ?.nodeTypes.find((nt) => nt.id === id);
    if (!canonical) return;
    setRingColor(canonical.color ?? "");
    setFillColor(canonical.fill_color ?? "");
    setTextColor(canonical.text_color ?? "");
    setGlyph(canonical.glyph?.trim() || glyphFor(canonical.name));
    setIconMode(canonical.icon_mode === "fullbleed" ? "fullbleed" : "inset");
    setIconOffsetX(canonical.icon_offset_x ?? 0);
    setIconOffsetY(canonical.icon_offset_y ?? 0);
    setIconScale(canonical.icon_scale ?? 1);
  }

  function createTemplate() {
    startTransition(async () => {
      setError(null);
      const result = await createTemplateAction({ name: newName });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      console.log("[templates] created", { id: result.templateId });
      setNewName("");
      setCreating(false);
      setSelectedTemplateId(result.templateId);
      setSelectedTypeId("");
      router.refresh();
    });
  }

  function commitRename(typeId: string, draft: string) {
    const trimmed = draft.trim();
    const existing = selectedTemplate?.nodeTypes.find((t) => t.id === typeId);
    setRenamingTypeId(null);
    setRenameDraft("");
    if (!existing) return;
    if (trimmed.length === 0 || trimmed === existing.name) return;
    if (typeId.startsWith("temp-")) return;
    // Stage the new name as an optimistic patch only — the user must hit
    // Save under the preview to persist it server-side. saveAppearance
    // reads patch.name and forwards it in the same updateAction call as
    // the appearance fields.
    setAppearancePatches((prev) => ({
      ...prev,
      [typeId]: { ...(prev[typeId] ?? {}), name: trimmed },
    }));
  }

  function commitTemplateRename(draft: string) {
    const trimmed = draft.trim();
    const tpl = selectedTemplate;
    setRenamingTemplate(false);
    setTemplateRenameDraft("");
    if (!tpl) return;
    if (trimmed.length === 0 || trimmed === tpl.name) return;
    startTransition(async () => {
      setError(null);
      const result = await updateTemplateAction({
        templateId: tpl.id,
        name: trimmed,
      });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      console.log("[templates] template:renamed", {
        id: tpl.id,
        name: trimmed,
      });
      router.refresh();
    });
  }

  function createCategory() {
    const trimmed = typeName.trim();
    if (!trimmed || !selectedTemplate) return;
    // Step 1 — render the new tile SYNCHRONOUSLY with a temp id so it
    // appears the instant the user clicks Add (zero perceived latency).
    // The server round-trip happens in the background; we swap the temp id
    // for the real one when it returns. While the temp id is in flight,
    // rename + appearance updates skip the network call (see the temp-id
    // guards in commitRename / saveAppearance / clearIcon / uploadIcon).
    const tempId = `temp-${
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`
    }`;
    const ringColor = pickUniqueRingColor(selectedTemplate.nodeTypes);
    const optimistic: NodeTypeRecord = {
      id: tempId,
      template_id: selectedTemplateId,
      walkthrough_id: null,
      name: trimmed,
      color: ringColor,
      fill_color: DEFAULT_FILL,
      // text_color stays null so it falls back to the ring color at render
      // time — the user explicitly asked for new categories' text to match
      // their ring without having to set it manually.
      text_color: null,
      glyph: null,
      icon_storage_path: null,
      icon_mode: null,
      icon_offset_x: null,
      icon_offset_y: null,
      icon_scale: null,
      iconSignedUrl: null,
    };
    setPendingTypes((prev) => [...prev, optimistic]);
    setSelectedTypeId(tempId);
    setTypeName("");
    setCreatingType(false);
    setError(null);

    // Step 2 — fire the create. On success, swap temp id → real id so the
    // dedupe effect can drop the stand-in once router.refresh() lands. On
    // failure, peel the temp tile back off and surface the error.
    startTransition(async () => {
      const result = await createTemplateNodeTypeAction({
        templateId: selectedTemplateId,
        name: trimmed,
        color: ringColor,
        fillColor: DEFAULT_FILL,
      });
      if (!result.ok) {
        setPendingTypes((prev) => prev.filter((p) => p.id !== tempId));
        setSelectedTypeId((prev) => (prev === tempId ? "" : prev));
        setError(result.reason);
        return;
      }
      const realId = result.nodeTypeId;
      console.log("[templates] type:created", { tempId, id: realId });
      setPendingTypes((prev) =>
        prev.map((p) => (p.id === tempId ? { ...p, id: realId } : p)),
      );
      setSelectedTypeId((prev) => (prev === tempId ? realId : prev));
      router.refresh();
    });
  }

  function saveAppearance() {
    if (!selectedType) return;
    if (selectedType.id.startsWith("temp-")) return;
    const id = selectedType.id;
    const trimmedGlyph = glyph.trim();
    const effectiveRingColor = iconOnlyMode ? "" : ringColor;
    const effectiveFillColor = iconOnlyMode ? "" : fillColor;
    const effectiveTextColor = iconOnlyMode ? "" : textColor;
    const trimmedTextColor = effectiveTextColor.trim();
    const patchedTextColor =
      trimmedTextColor.length === 0 ? null : trimmedTextColor;
    const patchedGlyph = trimmedGlyph.length === 0 ? null : trimmedGlyph;

    // Apply optimistic patch FIRST so every tile + canvas reflects the
    // edit immediately, before the server round-trip.
    setAppearancePatches((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] ?? {}),
        color: effectiveRingColor,
        fill_color: effectiveFillColor,
        text_color: patchedTextColor,
        glyph: patchedGlyph,
        icon_mode: iconMode,
        icon_offset_x: iconOffsetX,
        icon_offset_y: iconOffsetY,
        icon_scale: iconScale,
      },
    }));
    window.dispatchEvent(
      new CustomEvent("walkthrough.nodeType.updated", {
        detail: {
          id,
          color: effectiveRingColor,
          fill_color: effectiveFillColor,
          text_color: patchedTextColor,
          glyph: patchedGlyph,
          icon_mode: iconMode,
          icon_offset_x: iconOffsetX,
          icon_offset_y: iconOffsetY,
          icon_scale: iconScale,
        },
      }),
    );

    // Pull any queued name change so rename + appearance commit in one
    // round-trip when the user hits Save.
    const queuedName = appearancePatches[id]?.name;
    startTransition(async () => {
      setError(null);
      const result = await updateTemplateNodeTypeAction({
        nodeTypeId: id,
        color: effectiveRingColor,
        fillColor: effectiveFillColor,
        textColor: patchedTextColor,
        glyph: patchedGlyph,
        iconMode,
        iconOffsetX,
        iconOffsetY,
        iconScale,
        ...(typeof queuedName === "string" && queuedName.length > 0
          ? { name: queuedName }
          : {}),
      });
      if (!result.ok) {
        setError(result.reason);
        // Roll back the appearance fields on failure (keep any name patch).
        setAppearancePatches((prev) => {
          const entry = prev[id];
          if (!entry) return prev;
          const {
            color: _c,
            fill_color: _fc,
            text_color: _tc,
            glyph: _g,
            icon_mode: _im,
            icon_offset_x: _ix,
            icon_offset_y: _iy,
            icon_scale: _is,
            ...rest
          } = entry;
          const next = { ...prev };
          if (Object.keys(rest).length === 0) delete next[id];
          else next[id] = rest;
          return next;
        });
        return;
      }
      console.log("[templates] type:updated", {
        id,
        glyph: patchedGlyph,
        textColor: patchedTextColor,
        iconMode,
        iconScale,
      });
      router.refresh();
    });
  }

  // Explicit-save model: edits accumulate in component state + optimistic
  // patches and are only committed when the user clicks Save under the
  // preview. (Icon byte uploads still go to storage immediately because
  // the bytes have to land before the preview can render — but the
  // node_type's icon_storage_path attachment is part of the saved
  // appearance, see saveAppearance.)

  function clearIcon() {
    if (!selectedType) return;
    if (selectedType.id.startsWith("temp-")) return;
    startTransition(async () => {
      setError(null);
      const result = await updateTemplateNodeTypeAction({
        nodeTypeId: selectedType.id,
        iconStoragePath: null,
      });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      console.log("[templates] icon:cleared", { id: selectedType.id });
      window.dispatchEvent(
        new CustomEvent("walkthrough.nodeType.updated", {
          detail: {
            id: selectedType.id,
            icon_storage_path: null,
            iconSignedUrl: null,
          },
        }),
      );
      router.refresh();
    });
  }

  async function uploadIcon(file: File) {
    if (!selectedType) return;
    if (selectedType.id.startsWith("temp-")) return;
    const id = selectedType.id;
    // Some platforms (Windows / older Chrome installs) hand us SVG files
    // with file.type = "" or "text/xml" instead of the expected
    // "image/svg+xml". The server allowlist is mime-based, so we
    // normalize off the extension here before anything talks to the
    // server. Same idea for the other formats — be lenient about what
    // the OS told us and trust the extension when needed.
    const extToMime: Record<string, string> = {
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      webp: "image/webp",
      svg: "image/svg+xml",
      avif: "image/avif",
      heic: "image/heic",
      heif: "image/heif",
    };
    const ext = file.name.toLowerCase().match(/\.([^.]+)$/)?.[1] ?? "";
    const fromExt = extToMime[ext];
    const detectedType =
      file.type && file.type !== "application/octet-stream"
        ? file.type
        : (fromExt ?? "");
    const isHeicFile =
      detectedType === "image/heic" ||
      detectedType === "image/heif" ||
      /\.(heic|heif)$/i.test(file.name);
    console.log("[templates] icon:upload-start", {
      id,
      name: file.name,
      browserType: file.type,
      detectedType,
      ext,
      size: file.size,
    });

    // OPTIMISTIC PREVIEW (fires synchronously, BEFORE any await). For
    // PNG/JPG/WebP/SVG/AVIF the browser can render the raw blob directly,
    // so we can flash the icon up before the upload starts. HEIC needs
    // the heic-decode pass first (most browsers can't render HEIC bytes
    // through <img>), so we show the preview after decode below.
    if (!isHeicFile) {
      const previewUrl = URL.createObjectURL(file);
      setAppearancePatches((prev) => ({
        ...prev,
        [id]: {
          ...(prev[id] ?? {}),
          iconSignedUrl: previewUrl,
          icon_offset_x: 0,
          icon_offset_y: 0,
          icon_scale: 1,
        },
      }));
      setIconOffsetX(0);
      setIconOffsetY(0);
      setIconScale(1);
      window.dispatchEvent(
        new CustomEvent("walkthrough.nodeType.updated", {
          detail: {
            id,
            iconSignedUrl: previewUrl,
            icon_offset_x: 0,
            icon_offset_y: 0,
            icon_scale: 1,
          },
        }),
      );
      console.log("[templates] icon:preview-shown", { id, kind: detectedType });
    }

    setUploadingIcon(true);
    setError(null);
    try {
      // Decode HEIC / HEIF to PNG client-side so the stored asset renders
      // universally (Chrome / Firefox / Edge can't natively render HEIC).
      // We swap `file` for a fresh File whose mime + bytes are PNG before
      // either the signed-URL request or the PUT runs.
      // If the browser undertyped (or mis-typed) the file, rebuild the
      // File with the detectedType so its `.type` matches what the
      // server allowlist expects.
      let uploadFile =
        detectedType && detectedType !== file.type
          ? new File([file], file.name, { type: detectedType })
          : file;
      if (isHeicFile) {
        try {
          const heicMod = await import("heic-decode");
          const decoded = await heicMod.default({
            buffer: new Uint8Array(await file.arrayBuffer()),
          });
          const canvas = document.createElement("canvas");
          canvas.width = decoded.width;
          canvas.height = decoded.height;
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("Canvas 2D context unavailable.");
          const imgData = ctx.createImageData(decoded.width, decoded.height);
          imgData.data.set(decoded.data);
          ctx.putImageData(imgData, 0, 0);
          const pngBlob = await new Promise<Blob>((resolve, reject) =>
            canvas.toBlob(
              (b) => (b ? resolve(b) : reject(new Error("toBlob failed"))),
              "image/png",
            ),
          );
          uploadFile = new File(
            [pngBlob],
            file.name.replace(/\.(heic|heif)$/i, ".png"),
            { type: "image/png" },
          );
          console.log("[templates] icon:heic-decoded", {
            id,
            originalBytes: file.size,
            pngBytes: pngBlob.size,
          });
          // Optimistic preview now that the decoded PNG is renderable.
          const previewUrl = URL.createObjectURL(uploadFile);
          setAppearancePatches((prev) => ({
            ...prev,
            [id]: {
              ...(prev[id] ?? {}),
              iconSignedUrl: previewUrl,
              icon_offset_x: 0,
              icon_offset_y: 0,
              icon_scale: 1,
            },
          }));
          setIconOffsetX(0);
          setIconOffsetY(0);
          setIconScale(1);
          window.dispatchEvent(
            new CustomEvent("walkthrough.nodeType.updated", {
              detail: {
                id,
                iconSignedUrl: previewUrl,
                icon_offset_x: 0,
                icon_offset_y: 0,
                icon_scale: 1,
              },
            }),
          );
        } catch (heicErr) {
          setError(
            heicErr instanceof Error
              ? `Couldn't decode HEIC: ${heicErr.message}`
              : "Couldn't decode HEIC.",
          );
          return;
        }
      }
      const signed = await createSignedUploadUrlForNodeTypeIconAction({
        nodeTypeId: selectedType.id,
        fileName: uploadFile.name,
        fileSize: uploadFile.size,
        fileType: uploadFile.type,
      });
      if (!signed.ok) {
        console.log("[templates] icon:signed-url-rejected", {
          id: selectedType.id,
          sentType: uploadFile.type,
          reason: signed.reason,
        });
        setError(signed.reason);
        return;
      }
      console.log("[templates] icon:signed-url-ok", {
        id: selectedType.id,
        sentType: uploadFile.type,
        storagePath: signed.storagePath,
      });
      const upload = await fetch(signed.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": uploadFile.type || "application/octet-stream",
        },
        body: uploadFile,
      });
      if (!upload.ok) {
        setError(`Upload failed: ${upload.status}`);
        return;
      }
      // Auto-recenter on every upload (new OR replace) so an old pan/zoom
      // from a prior icon doesn't carry over to the freshly chosen image.
      // User explicitly asked for this — uploads should always start from a
      // centered, 1× framing. Persist the reset alongside the storage path
      // in a single call so the DB and the optimistic broadcast agree.
      const saved = await updateTemplateNodeTypeAction({
        nodeTypeId: selectedType.id,
        iconStoragePath: signed.storagePath,
        iconOffsetX: 0,
        iconOffsetY: 0,
        iconScale: 1,
      });
      if (!saved.ok) {
        setError(saved.reason);
        return;
      }
      // Optimistic preview + framing reset already fired pre-await above.
      // Just persist the canonical storage path on the patch so the
      // dedupe effect can swap the blob URL out once the server-issued
      // signed URL arrives via router.refresh().
      setAppearancePatches((prev) => ({
        ...prev,
        [id]: {
          ...(prev[id] ?? {}),
          icon_storage_path: signed.storagePath,
        },
      }));
      console.log("[templates] icon:uploaded", {
        id,
        storagePath: signed.storagePath,
        recentered: true,
      });
      router.refresh();
    } finally {
      setUploadingIcon(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <div
      style={editorialVars}
      className="mx-auto w-full max-w-[1240px] px-10 py-10"
    >
      <header
        className="flex items-end justify-between gap-6 border-b pb-8"
        style={{ borderColor: "var(--rule)" }}
      >
        <div>
          <p
            className="font-mono text-[11px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-quiet)" }}
          >
            Templates · {templates.length}
          </p>
          <h1
            className="mt-2 text-[44px] font-medium leading-[1.05] tracking-[-0.025em]"
            style={{ color: "var(--ink)" }}
          >
            Templates
          </h1>
          <p
            className="mt-3 max-w-[52ch] text-[14px]"
            style={{ color: "var(--ink-muted)" }}
          >
            Reusable kits of node categories. Pick one before a walkthrough to
            keep your pins consistent.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="rounded-[2px] px-4 py-2 text-[13px] font-medium"
          style={{ background: "var(--ink)", color: "var(--paper)" }}
        >
          New template
        </button>
      </header>

      {error ? (
        <div
          role="alert"
          className="mt-4 rounded-[2px] border px-3 py-2 text-[13px]"
          style={{
            borderColor: "var(--accent)",
            background: "var(--accent-tint)",
            color: "var(--ink)",
          }}
        >
          {error}
        </div>
      ) : null}

      <div
        aria-live="polite"
        className={`fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-[2px] border px-4 py-2 text-[12px] shadow-lg transition-all duration-700 ease-out ${
          iconOnlyNotice
            ? "translate-y-0 opacity-100"
            : "pointer-events-none translate-y-3 opacity-0"
        }`}
        style={{
          background: "var(--paper)",
          borderColor: "var(--accent)",
          color: "var(--ink)",
        }}
      >
        Node set to icon only
      </div>

      {creating ? (
        <div
          className="mt-6 flex items-end gap-3 rounded-[2px] border p-5"
          style={{
            background: "var(--paper)",
            borderColor: "var(--ink)",
          }}
        >
          <div className="flex-1">
            <p
              className="font-mono text-[10px] uppercase tracking-[0.12em]"
              style={{ color: "var(--ink-quiet)" }}
            >
              Name your template
            </p>
            <input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Lighting plan"
              className="mt-2 w-full border-b bg-transparent py-1 text-[18px] focus:outline-none"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink)",
              }}
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setCreating(false);
              setNewName("");
            }}
            className="px-3 py-2 text-[13px]"
            style={{ color: "var(--ink-muted)" }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={pending || !newName.trim()}
            onClick={createTemplate}
            className="rounded-[2px] px-4 py-2 text-[13px] font-medium disabled:opacity-40"
            style={{ background: "var(--ink)", color: "var(--paper)" }}
          >
            Create
          </button>
        </div>
      ) : null}

      <div className="mt-8 grid gap-8 lg:grid-cols-[200px_1fr]">
        <aside>
          <p
            className="mb-3 font-mono text-[10px] uppercase tracking-[0.12em]"
            style={{ color: "var(--ink-quiet)" }}
          >
            Templates
          </p>
          <div className="grid gap-1">
            {templates.length === 0 ? (
              <p className="text-[13px]" style={{ color: "var(--ink-muted)" }}>
                No templates yet.
              </p>
            ) : (
              templates.map((t) => {
                const active = t.id === selectedTemplateId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedTemplateId(t.id);
                      setSelectedTypeId(t.nodeTypes[0]?.id || "");
                    }}
                    className="group relative rounded-[2px] border px-3 py-3 text-left transition-colors"
                    style={{
                      borderColor: active ? "var(--ink)" : "transparent",
                      background: active ? "var(--paper)" : "transparent",
                    }}
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span
                        className={`text-[14px] ${active ? "font-medium" : ""}`}
                        style={{ color: "var(--ink)" }}
                      >
                        {t.name}
                      </span>
                      <span
                        className="font-mono text-[10px] uppercase tracking-[0.08em] tabular-nums"
                        style={{ color: "var(--ink-quiet)" }}
                      >
                        {String(t.nodeTypes.length).padStart(2, "0")}
                      </span>
                    </div>
                    {t.description ? (
                      <p
                        className="mt-1 truncate text-[12px]"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {t.description}
                      </p>
                    ) : null}
                    <div className="mt-2.5 flex items-center gap-1">
                      {t.nodeTypes.slice(0, 5).map((nt) => (
                        <NodePin
                          key={nt.id}
                          type={{
                            color: nt.color,
                            fill: nt.fill_color,
                            textColor: nt.text_color,
                            glyph: nt.glyph,
                            iconUrl: nt.iconSignedUrl ?? null,
                            name: nt.name,
                            iconMode: nt.icon_mode,
                            iconOffsetX: nt.icon_offset_x,
                            iconOffsetY: nt.icon_offset_y,
                            iconScale: nt.icon_scale,
                          }}
                          size={16}
                        />
                      ))}
                      {t.nodeTypes.length > 5 ? (
                        <span
                          className="font-mono text-[10px]"
                          style={{ color: "var(--ink-quiet)" }}
                        >
                          +{t.nodeTypes.length - 5}
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <section className="min-w-0">
          {!selectedTemplate ? (
            <div
              className="rounded-[2px] border border-dashed py-16 text-center text-[14px]"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-muted)",
              }}
            >
              Create a template to get started.
            </div>
          ) : (
            <>
              <div
                className="flex items-end justify-between gap-4 border-b pb-5"
                style={{ borderColor: "var(--rule)" }}
              >
                <div>
                  <p
                    className="font-mono text-[10px] uppercase tracking-[0.12em]"
                    style={{ color: "var(--ink-quiet)" }}
                  >
                    Editing kit
                  </p>
                  {renamingTemplate ? (
                    <input
                      autoFocus
                      onFocus={(e) => e.currentTarget.select()}
                      value={templateRenameDraft}
                      onChange={(e) => setTemplateRenameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          commitTemplateRename(templateRenameDraft);
                        } else if (e.key === "Escape") {
                          setRenamingTemplate(false);
                          setTemplateRenameDraft("");
                        }
                      }}
                      onBlur={() => commitTemplateRename(templateRenameDraft)}
                      maxLength={80}
                      // `fieldSizing: 'content'` makes the input width track
                      // its value, so the underline only grows as the user
                      // types — matching the display <h2>'s natural width.
                      // While editing we keep the same 1.04× scale used by
                      // the hover state so the title stays visually large
                      // and only snaps back when the user dismisses.
                      className="mt-1 inline-block w-auto origin-left bg-transparent p-0 pb-[2px] text-[24px] font-medium leading-[1.05] tracking-[-0.015em] focus:outline-none"
                      style={{
                        borderBottom: "1px solid #d37c4b",
                        color: "var(--ink)",
                        fieldSizing: "content",
                        minWidth: "1ch",
                        transform: "scale(1.04)",
                      } as CSSProperties & { fieldSizing?: "content" | "fixed" }}
                    />
                  ) : (
                    <h2
                      className="rename-target mt-1 inline-block w-auto origin-left cursor-text p-0 pb-[2px] text-[24px] font-medium leading-[1.05] tracking-[-0.015em] transition-[transform,color] duration-150"
                      style={{
                        color: "var(--ink)",
                        borderBottom: "1px solid var(--ink)",
                      }}
                      title="Double-click to rename template"
                      onDoubleClick={() => {
                        setRenamingTemplate(true);
                        setTemplateRenameDraft(selectedTemplate.name);
                      }}
                    >
                      {selectedTemplate.name}
                    </h2>
                  )}
                  {selectedTemplate.description ? (
                    <p
                      className="mt-1 text-[13px]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {selectedTemplate.description}
                    </p>
                  ) : null}
                </div>
                <div
                  className="text-right font-mono text-[10px] uppercase tracking-[0.08em]"
                  style={{ color: "var(--ink-quiet)" }}
                >
                  <div>{selectedTemplate.nodeTypes.length} categories</div>
                </div>
              </div>

              <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_260px_240px]">
                <div className="min-w-0">
                  <div className="mb-3 flex items-center justify-between">
                    <p
                      className="font-mono text-[10px] uppercase tracking-[0.12em]"
                      style={{ color: "var(--ink-quiet)" }}
                    >
                      Categories
                    </p>
                  </div>

                  {/* Create-category UI lives inside the "+ Add category"
                      tile below — it transforms in place when clicked. No
                      separate form rectangle. */}

                  <div className="grid grid-cols-2 gap-2">
                    {selectedTemplate.nodeTypes.map((nt) => {
                      const active = nt.id === selectedType?.id;
                      return (
                        <button
                          key={nt.id}
                          type="button"
                          onClick={() => setSelectedTypeId(nt.id)}
                          className="flex h-[58px] items-center gap-3 rounded-[2px] border px-3 text-left transition-colors"
                          style={{
                            borderColor: active
                              ? "var(--ink)"
                              : "var(--rule)",
                            background: "var(--paper)",
                          }}
                        >
                          <NodePin
                            type={{
                              color: nt.color,
                              fill: nt.fill_color,
                              textColor: nt.text_color,
                              glyph: nt.glyph,
                              iconUrl: nt.iconSignedUrl ?? null,
                              name: nt.name,
                              iconMode: nt.icon_mode,
                              iconOffsetX: nt.icon_offset_x,
                              iconOffsetY: nt.icon_offset_y,
                              iconScale: nt.icon_scale,
                            }}
                            size={26}
                          />
                          <div className="min-w-0 flex-1">
                            <div
                              className="truncate text-[13px] font-medium"
                              style={{ color: "var(--ink)" }}
                            >
                              {nt.name}
                            </div>
                          </div>
                        </button>
                      );
                    })}

                    {creatingType ? (
                      // Layout: input on top, Cancel/Add row below — same
                      // shape the user wanted. Locked to the dashed tile's
                      // resting height (h-[58px]) and the buttons sized
                      // small so the row fits without stretching the tile.
                      <div
                        className="flex h-[58px] flex-col justify-center gap-1 rounded-[2px] border px-3 py-1"
                        style={{
                          borderColor: "var(--ink)",
                          background: "var(--paper)",
                        }}
                      >
                        <input
                          autoFocus
                          value={typeName}
                          onChange={(e) => setTypeName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && typeName.trim()) {
                              e.preventDefault();
                              createCategory();
                            } else if (e.key === "Escape") {
                              setCreatingType(false);
                              setTypeName("");
                            }
                          }}
                          // Orange underline mirrors the Template title +
                          // category rename inputs so the active typing
                          // affordance is consistent across the editor.
                          className="w-full min-w-0 bg-transparent pb-[2px] text-[12px] leading-none focus:outline-none"
                          style={{
                            color: "var(--ink)",
                            borderBottom: "1px solid #d37c4b",
                          }}
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setCreatingType(false);
                              setTypeName("");
                            }}
                            className="text-[10px] leading-none"
                            style={{ color: "var(--ink-muted)" }}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={pending || !typeName.trim()}
                            onClick={createCategory}
                            className="rounded-[2px] px-2 py-0.5 text-[10px] font-medium leading-none disabled:opacity-40"
                            style={{
                              background: "var(--ink)",
                              color: "var(--paper)",
                            }}
                          >
                            Add
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setCreatingType(true)}
                        className="flex h-[58px] items-center justify-center gap-2 rounded-[2px] border border-dashed px-3 text-[13px]"
                        style={{
                          borderColor: "var(--rule-strong)",
                          color: "var(--ink-muted)",
                        }}
                      >
                        <span className="text-[16px] leading-none">+</span>
                        Add category
                      </button>
                    )}
                  </div>
                </div>

                <aside className="grid gap-4 self-start">
                  <div
                    className="overflow-hidden rounded-[2px] border"
                    style={{
                      background: "var(--paper)",
                      borderColor: "var(--rule)",
                    }}
                  >
                    {/* 1. Identity row — node + name + "Node appearance" */}
                    <div
                      className="flex items-center gap-3 border-b px-3 py-2.5"
                      style={{ borderColor: "var(--rule)" }}
                    >
                      <NodePin
                        type={{
                          color: ringColor,
                          fill: fillColor,
                          textColor: textColor.trim() || null,
                          glyph,
                          iconUrl: selectedType?.iconSignedUrl ?? null,
                          name: selectedType?.name ?? null,
                          iconMode,
                          iconOffsetX,
                          iconOffsetY,
                          iconScale,
                        }}
                        size={40}
                      />
                      <div className="min-w-0 flex-1">
                        {selectedType && renamingTypeId === selectedType.id ? (
                          <input
                            autoFocus
                            onFocus={(e) => e.currentTarget.select()}
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                commitRename(selectedType.id, renameDraft);
                              } else if (e.key === "Escape") {
                                setRenamingTypeId(null);
                                setRenameDraft("");
                              }
                            }}
                            onBlur={() =>
                              commitRename(selectedType.id, renameDraft)
                            }
                            maxLength={60}
                            // Geometry must match the display <div> below
                            // exactly so the underline doesn't jump when
                            // switching modes. Stays at the hover 1.04×
                            // scale during editing — snaps back when the
                            // user dismisses.
                            className="block w-full origin-left bg-transparent p-0 pb-[2px] text-[14px] font-medium leading-tight focus:outline-none"
                            style={{
                              borderBottom: "1px solid #d37c4b",
                              color: "var(--ink)",
                              transform: "scale(1.04)",
                            }}
                          />
                        ) : (
                          <div
                            className="rename-target block w-full origin-left cursor-text truncate p-0 pb-[2px] text-[14px] font-medium leading-tight transition-[transform,color] duration-150"
                            style={{
                              color: "var(--ink)",
                              borderBottom: selectedType
                                ? "1px solid var(--ink)"
                                : "1px solid transparent",
                            }}
                            title={
                              selectedType
                                ? "Double-click to rename category"
                                : undefined
                            }
                            onDoubleClick={() => {
                              if (!selectedType) return;
                              setRenamingTypeId(selectedType.id);
                              setRenameDraft(selectedType.name);
                            }}
                          >
                            {selectedType?.name ?? "—"}
                          </div>
                        )}
                        <div
                          className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.08em]"
                          style={{ color: "var(--ink-quiet)" }}
                        >
                          Node appearance
                        </div>
                      </div>
                      {/* Save is implicit — every appearance + rename
                          change auto-persists in the background ~350 ms
                          after the user pauses. */}
                    </div>

                    {/* 2. Glyph + icon row */}
                    <div
                      className="border-b px-3 py-2.5"
                      style={{ borderColor: "var(--rule)" }}
                    >
                      <p
                        className="mb-2 font-mono text-[10px] uppercase tracking-[0.12em]"
                        style={{ color: "var(--ink-quiet)" }}
                      >
                        Glyph or icon
                      </p>
                      <div className="flex items-center gap-2">
                        <input
                          value={glyph}
                          maxLength={2}
                          onChange={(e) => setGlyph(e.target.value)}
                          disabled={Boolean(selectedType?.iconSignedUrl)}
                          className="w-12 rounded-[2px] border bg-transparent px-2 py-1.5 text-center font-mono text-[14px] focus:outline-none disabled:opacity-40"
                          style={{
                            borderColor: "var(--rule)",
                            color: "var(--ink)",
                          }}
                        />
                        <button
                          type="button"
                          disabled={uploadingIcon || !selectedType}
                          onClick={() => fileInputRef.current?.click()}
                          className="flex-1 rounded-[2px] border px-3 py-1.5 text-[12px] disabled:opacity-50"
                          style={{
                            borderColor: "var(--rule)",
                            color: "var(--ink-muted)",
                          }}
                        >
                          {uploadingIcon
                            ? "Uploading…"
                            : selectedType?.iconSignedUrl
                              ? "Replace icon"
                              : "Upload icon"}
                        </button>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml,image/avif,image/heic,image/heif,.heic,.heif"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void uploadIcon(file);
                          }}
                        />
                      </div>
                      {selectedType?.iconSignedUrl ? (
                        <div className="mt-3 grid gap-2">
                          <button
                            type="button"
                            onClick={() => setFramingOpen(true)}
                            className="rounded-[2px] border px-3 py-1.5 text-[12px] transition-[border-color,box-shadow] duration-700 ease-out"
                            style={{
                              borderColor: pulseAdjustIconButton ? "var(--accent)" : "var(--rule)",
                              boxShadow: pulseAdjustIconButton
                                ? "0 0 0 4px var(--accent-tint), 0 0 18px var(--accent-tint)"
                                : "0 0 0 0 transparent, 0 0 0 transparent",
                              color: "var(--ink)",
                            }}
                          >
                            Adjust icon · {iconMode === "fullbleed" ? "no ring" : "inset"}
                          </button>
                          <p
                            className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.08em]"
                            style={{ color: "var(--ink-quiet)" }}
                          >
                            <span>Icon active · letter ignored</span>
                            <button
                              type="button"
                              disabled={pending}
                              onClick={clearIcon}
                              className="underline-offset-2 hover:underline disabled:opacity-50"
                              style={{ color: "var(--accent)" }}
                            >
                              Remove
                            </button>
                          </p>
                        </div>
                      ) : null}
                    </div>

                    {/* Preview lives in its own column to the right of this
                        aside (see <aside data-role="preview"> below) so this
                        column stays narrow. Keep the Reset link here so it
                        sits inline with the editor controls. */}
                    <div
                      className="flex justify-end border-b px-3 py-1.5"
                      style={{ borderColor: "var(--rule)" }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (!selectedType) return;
                          setRingColor(selectedType.color ?? "");
                          setFillColor(selectedType.fill_color ?? "");
                          setTextColor(selectedType.text_color ?? "");
                          setGlyph(
                            selectedType.glyph?.trim() || glyphFor(selectedType.name),
                          );
                          setIconModeAndSync(
                            selectedType.icon_mode === "fullbleed" ? "fullbleed" : "inset",
                          );
                          setIconOffsetX(selectedType.icon_offset_x ?? 0);
                          setIconOffsetY(selectedType.icon_offset_y ?? 0);
                          setIconScale(selectedType.icon_scale ?? 1);
                        }}
                        className="font-mono text-[10px] uppercase tracking-[0.08em]"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        Reset
                      </button>
                    </div>

                    {/* 5. Collapsible color sections */}
                    <CollapsibleSection
                      label="Ring"
                      open={openSection === "ring"}
                      disabled={iconOnlyMode}
                      onToggle={() => toggleColorSection("ring")}
                      preview={
                        <ColorPreviewSwatch value={ringColor} />
                      }
                    >
                      <ColorEditor
                        value={ringColor}
                        onChange={setRingColor}
                        swatches={PRESET_COLORS}
                        allowEmpty
                        emptyLabel="Transparent (no ring)"
                      />
                    </CollapsibleSection>

                    <div
                      className="border-t"
                      style={{ borderColor: "var(--rule)" }}
                    />
                    <CollapsibleSection
                      label="Fill"
                      open={openSection === "fill"}
                      disabled={iconOnlyMode}
                      onToggle={() => toggleColorSection("fill")}
                      preview={
                        <ColorPreviewSwatch value={fillColor} />
                      }
                    >
                      <ColorEditor
                        value={fillColor}
                        onChange={setFillColor}
                        swatches={PRESET_COLORS}
                        allowEmpty
                        emptyLabel="Transparent (no fill)"
                      />
                    </CollapsibleSection>

                    <div
                      className="border-t"
                      style={{ borderColor: "var(--rule)" }}
                    />
                    <CollapsibleSection
                      label={
                        iconOnlyMode
                          ? "Text color · transparent"
                          : selectedType?.iconSignedUrl
                          ? "Text color · N/A while icon active"
                          : "Text color"
                      }
                      open={openSection === "text"}
                      disabled={iconOnlyMode}
                      onToggle={() => toggleColorSection("text")}
                      preview={
                        <ColorPreviewSwatch value={textColor.trim() || ringColor} />
                      }
                    >
                      <ColorEditor
                        value={textColor}
                        onChange={setTextColor}
                        swatches={PRESET_COLORS}
                        allowEmpty
                        emptyLabel="Match ring color"
                      />
                    </CollapsibleSection>
                  </div>
                </aside>

                <aside data-role="preview" className="self-start">
                  <div
                    className="overflow-hidden rounded-[2px] border"
                    style={{
                      background: "var(--paper)",
                      borderColor: "var(--rule)",
                    }}
                  >
                    <div className="p-3">
                      <FloorSnippet
                        pinColor={ringColor}
                        pinFill={fillColor}
                        pinTextColor={textColor.trim() || null}
                        glyph={glyph}
                        iconUrl={selectedType?.iconSignedUrl ?? null}
                        name={selectedType?.name ?? null}
                        iconMode={iconMode}
                        iconOffsetX={iconOffsetX}
                        iconOffsetY={iconOffsetY}
                        iconScale={iconScale}
                      />
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={cancelEdits}
                      disabled={pending || !isAppearanceDirty || !selectedType}
                      className="px-3 py-1.5 text-[12px] disabled:opacity-40"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={saveAppearance}
                      disabled={pending || !isAppearanceDirty || !selectedType}
                      className="rounded-[2px] px-3 py-1.5 text-[12px] font-medium transition-opacity disabled:cursor-not-allowed disabled:opacity-30"
                      style={{
                        background: "var(--ink)",
                        color: "var(--paper)",
                      }}
                    >
                      {pending ? "Saving…" : "Save"}
                    </button>
                  </div>
                </aside>

                {framingOpen && selectedType?.iconSignedUrl ? (
                  <IconFramingModal
                    iconUrl={selectedType.iconSignedUrl}
                    ringColor={ringColor}
                    fillColor={fillColor}
                    iconMode={iconMode}
                    setIconMode={setIconModeAndSync}
                    offsetX={iconOffsetX}
                    offsetY={iconOffsetY}
                    setOffsetX={setIconOffsetX}
                    setOffsetY={setIconOffsetY}
                    scale={iconScale}
                    setScale={setIconScale}
                    onClose={() => setFramingOpen(false)}
                  />
                ) : null}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

// Re-export type to satisfy any external consumers that imported the old preview.
export type { NodeTypeRecord };
