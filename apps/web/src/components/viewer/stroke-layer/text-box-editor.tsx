"use client";
import { useLayoutEffect, useRef } from "react";
import { fitTextBoxHeight, type TextBoxDraft } from "./text-box-geometry";
import type { AnnotationTextFormat } from "@/lib/annotation-text";
import { textAnnotationStyle } from "./text-annotation-view";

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
  style: { color: string; opacity: number; widthPx: number; textFormat?: AnnotationTextFormat };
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
      Math.max(box.height, node.scrollHeight + (draft.kind === "callout" ? 2 : 14)),
      pageWidth,
      pageHeight,
    );
    node.style.height = `${Math.min(height, Math.max(style.widthPx * 1.13, node.scrollHeight))}px`;
    if (height > box.height + 0.5) onHeight(height);
  }, [
    draft.value,
    draft.kind,
    draft.placing,
    box,
    style.widthPx,
    style.textFormat,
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
        <div style={textAnnotationStyle({ color: style.color, opacity: style.opacity, text: { kind: draft.kind, value: draft.value, fontSizePx: style.widthPx, format: style.textFormat } })}>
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
            minHeight: `${style.widthPx * 1.13}px`,
            flexShrink: 0,
            resize: "none",
            border: "none",
            borderRadius: 0,
            outline: "1px solid var(--accent)",
            background: "transparent",
            color: style.color,
            opacity: style.opacity,
            padding: 0,
            fontFamily: style.textFormat?.fontFamily ?? "Arial",
            fontWeight: style.textFormat?.bold ? "bold" : "normal",
            fontStyle: style.textFormat?.italic ? "italic" : "normal",
            textDecoration: [style.textFormat?.underline && "underline", style.textFormat?.strike && "line-through"].filter(Boolean).join(" ") || "none",
            textAlign: style.textFormat?.textAlign ?? "left",
            fontSize: `${style.widthPx}px`,
            lineHeight: draft.kind === "callout" ? 1.13 : 1.16 * 1.13,
            overflow: "auto",
          }}
        />
        </div>
      )}
    </foreignObject>
  );
}
