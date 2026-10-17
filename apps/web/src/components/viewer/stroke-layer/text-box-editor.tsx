"use client";
import { useLayoutEffect, useRef } from "react";
import { fitTextBoxHeight, type TextBoxDraft } from "./text-box-geometry";

export function TextBoxEditor({
  draft,
  style,
  pageWidth,
  pageHeight,
  onChange,
  onHeight,
  onCommit,
  onCancel,
}: {
  draft: TextBoxDraft;
  style: { color: string; opacity: number; widthPx: number };
  pageWidth: number;
  pageHeight: number;
  onChange: (value: string) => void;
  onHeight: (height: number) => void;
  onCommit: () => void;
  onCancel: () => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const { box } = draft;
  useLayoutEffect(() => {
    const node = input.current;
    if (!node || draft.placing) return;
    node.style.height = "0px";
    const height = fitTextBoxHeight(
      box,
      Math.max(box.height, node.scrollHeight + 2),
      pageWidth,
      pageHeight,
    );
    node.style.height = "100%";
    if (height > box.height + 0.5) onHeight(height);
  }, [
    draft.value,
    draft.placing,
    box,
    style.widthPx,
    onHeight,
    pageWidth,
    pageHeight,
  ]);
  return (
    <foreignObject
      x={box.x}
      y={box.y}
      width={box.width}
      height={box.height}
      transform={`rotate(${box.angle} ${box.x} ${box.y})`}
      pointerEvents="auto"
    >
      {draft.placing ? (
        <div className="h-full w-full border border-dashed border-[var(--accent)]" />
      ) : (
        <textarea
          ref={input}
          autoFocus
          data-annotation-editor=""
          aria-label={
            draft.kind === "callout" ? "Callout text" : "Text annotation"
          }
          value={draft.value}
          maxLength={4000}
          placeholder="Type text…"
          onFocus={(event) => {
            if (draft.annotationId) event.currentTarget.select();
          }}
          onPointerDown={(event) => event.stopPropagation()}
          onChange={(event) => onChange(event.target.value)}
          onBlur={(event) => {
            const target = event.relatedTarget;
            if (
              target instanceof Element &&
              target.closest(
                '[data-rich-text-toolbar], [data-testid="viewer-toolbar"], [data-annotation-dropdown-popover]',
              )
            )
              return;
            onCommit();
          }}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Escape") {
              event.preventDefault();
              onCancel();
            }
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              onCommit();
            }
          }}
          style={{
            boxSizing: "border-box",
            display: "block",
            width: "100%",
            height: "100%",
            resize: "none",
            border: `1px solid ${style.color}`,
            borderRadius: 0,
            outline: "1px solid var(--accent)",
            background:
              draft.kind === "callout"
                ? "rgba(255,255,255,.96)"
                : "transparent",
            color: style.color,
            opacity: style.opacity,
            padding: draft.kind === "callout" ? 6 : 2,
            fontFamily: "Helvetica",
            fontSize: `${style.widthPx}px`,
            lineHeight: 1.25,
            overflow: "auto",
          }}
        />
      )}
    </foreignObject>
  );
}
