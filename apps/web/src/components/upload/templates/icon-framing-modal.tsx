import { useRef, type PointerEvent } from "react";

// Drag-to-pan + slider-to-scale icon framing editor. Modal-style; commits
// state via parent callbacks on every change so the live <NodePin> preview
// updates in real time. Persistence is on the parent's Save button.
export function IconFramingModal({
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

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseOffsetX: offsetX,
      baseOffsetY: offsetY,
    };
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const drag = dragStartRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    // Movement in px → fraction of preview, then * 2 because offset = -1..1
    // covers ±50% transform (i.e. half of the box).
    const dx = (e.clientX - drag.startX) / PREVIEW_PX;
    const dy = (e.clientY - drag.startY) / PREVIEW_PX;
    setOffsetX(Math.max(-1, Math.min(1, drag.baseOffsetX + dx * 2)));
    setOffsetY(Math.max(-1, Math.min(1, drag.baseOffsetY + dy * 2)));
  }
  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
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
        className="rounded-[6px] border p-6"
        style={{
          background: "var(--paper)",
          borderColor: "var(--rule-strong)",
          width: 320,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3
          className="mb-1 text-[11px] font-semibold"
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
            className="text-[11px] font-semibold"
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
            className="text-[11px] font-semibold"
            style={{ color: "var(--ink-quiet)" }}
          >
            Form factor
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setIconMode("inset")}
              data-active={!isFullbleed}
              className="flex-1 rounded-[6px] border px-3 py-1.5 text-[12px] transition-colors pointer-coarse:min-h-[44px] max-md:min-h-[44px]"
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
              className="flex-1 rounded-[6px] border px-3 py-1.5 text-[12px] transition-colors pointer-coarse:min-h-[44px] max-md:min-h-[44px]"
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
            className="text-[12px] pointer-coarse:min-h-[44px] max-md:min-h-[44px]"
            style={{ color: "var(--ink-muted)" }}
          >
            Recenter
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[6px] px-4 py-1.5 text-[12px] font-medium pointer-coarse:min-h-[44px] max-md:min-h-[44px]"
            style={{ background: "var(--accent)", color: "var(--on-accent)" }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
