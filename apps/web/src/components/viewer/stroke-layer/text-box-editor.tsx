"use client";
import { useEffect, useLayoutEffect, useRef } from "react";
import { fitTextBoxHeight, type TextBoxDraft } from "./text-box-geometry";
import type { AnnotationTextFormat } from "@/lib/annotation-text";
import { placeTextEditorCaret } from "./text-editor-caret";
import { TextEditorActions } from "./text-editor-actions";
import { registerLightPopover } from "../survey/components/dismissRules";
import { textAnnotationStyle } from "./text-annotation-view";

export function TextBoxEditor({
  draft,
  style,
  pageWidth,
  pageHeight,
  screenScale = 1,
  enabled = true,
  onChange,
  onHeight,
  onCommit,
  onCancel,
}: {
  draft: TextBoxDraft;
  style: {
    color: string;
    opacity: number;
    widthPx: number;
    textFormat?: AnnotationTextFormat;
  };
  pageWidth: number;
  pageHeight: number;
  screenScale?: number;
  enabled?: boolean;
  onChange: (value: string) => void;
  onHeight: (height: number) => void;
  onCommit: () => void;
  onCancel: () => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    if (draft.placing || !enabled) return;
    // Survey keeps a visible mark in place when its editor takes focus.
    input.current?.focus({ preventScroll: true });
  }, [draft.placing, enabled]);
  useLayoutEffect(() => {
    const node = input.current;
    if (!node || draft.placing || !enabled || !draft.annotationId) return;
    if (!placeTextEditorCaret(node, draft.caretPoint, pageWidth, pageHeight))
      node.select();
  }, [
    draft.annotationId,
    draft.placing,
    draft.caretPoint,
    pageWidth,
    pageHeight,
    enabled,
  ]);
  const callbacks = useRef({ onCommit, onCancel });
  useLayoutEffect(() => {
    callbacks.current = { onCommit, onCancel };
  }, [onCommit, onCancel]);
  useEffect(() => {
    if (draft.placing || !enabled) return;
    const inside = (target: EventTarget | null) =>
      target instanceof Element &&
      Boolean(
        target.closest("[data-annotation-editor], [data-text-edit-actions]"),
      );
    const passes = (target: EventTarget | null) =>
      target instanceof Element &&
      Boolean(
        target.closest(
          "[data-rich-text-toolbar], [data-annotation-dropdown-popover]",
        ),
      );
    const commit = () => callbacks.current.onCommit();
    const unregister = registerLightPopover({
      kind: "typing",
      close: commit,
      contains: inside,
      typingField: () => input.current,
      endTyping: commit,
      passes,
      escape: false,
    });
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        commit();
      }
    };
    const press = (event: PointerEvent) => {
      if (!inside(event.target) && !passes(event.target)) commit();
    };
    document.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", press, true);
    return () => {
      unregister();
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerdown", press, true);
    };
  }, [draft.placing, enabled]);
  const { box } = draft;
  useLayoutEffect(() => {
    const node = input.current;
    if (!node || draft.placing || !enabled) return;
    node.style.height = "0px";
    const height = fitTextBoxHeight(
      box,
      Math.max(
        box.height,
        node.scrollHeight + (draft.kind === "callout" ? 2 : 14),
      ),
      pageWidth,
      pageHeight,
    );
    node.style.height = `${Math.min(height, Math.max(style.widthPx * 1.13, node.scrollHeight))}px`;
    if (height > box.height + 0.5) onHeight(height);
  }, [
    draft.value,
    enabled,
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
    <>
      <foreignObject
        x={box.x}
        y={box.y}
        width={box.width}
        height={box.height}
        transform={`rotate(${box.angle} ${box.x} ${box.y})`}
        pointerEvents="auto"
        style={{ overflowAnchor: "none" }}
      >
        {draft.placing ? (
          <div className="h-full w-full border border-dashed border-[var(--accent)]" />
        ) : (
          <div
            style={{
              position: "relative",
              ...textAnnotationStyle({
                color: style.color,
                opacity: style.opacity,
                text: {
                  kind: draft.kind,
                  value: draft.value,
                  fontSizePx: style.widthPx,
                  format: style.textFormat,
                },
              }),
            }}
          >
            <textarea
              ref={input}
              data-annotation-editor=""
              disabled={!enabled}
              aria-label={
                draft.kind === "callout" ? "Callout text" : "Text annotation"
              }
              value={draft.value}
              maxLength={4000}
              placeholder="Type text…"
              onFocus={(event) => {
                if (draft.annotationId && !draft.caretPoint)
                  event.currentTarget.select();
              }}
              onPointerDown={(event) => event.stopPropagation()}
              onChange={(event) => onChange(event.target.value)}
              onBlur={(event) => {
                if (!enabled) return;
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
                  onCommit();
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
                outline: "none",
                background: "transparent",
                color: style.color,
                padding: 0,
                fontFamily: style.textFormat?.fontFamily ?? "Arial",
                fontWeight: style.textFormat?.bold ? "bold" : "normal",
                fontStyle: style.textFormat?.italic ? "italic" : "normal",
                textDecoration:
                  [
                    style.textFormat?.underline && "underline",
                    style.textFormat?.strike && "line-through",
                  ]
                    .filter(Boolean)
                    .join(" ") || "none",
                textAlign: style.textFormat?.textAlign ?? "left",
                fontSize: `${style.widthPx}px`,
                lineHeight: draft.kind === "callout" ? 1.13 : 1.16 * 1.13,
                overflow: "auto",
              }}
            />
          </div>
        )}
      </foreignObject>
      {enabled ? (
        <TextEditorActions
          inputRef={input}
          draft={draft}
          width={pageWidth}
          height={pageHeight}
          fontSize={style.widthPx}
          scale={screenScale}
          onCommit={onCommit}
          onCancel={onCancel}
        />
      ) : null}
    </>
  );
}
