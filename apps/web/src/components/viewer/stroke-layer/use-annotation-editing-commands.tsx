"use client";
import {polyVertexOwnsDelete} from "../selection/poly-vertex-key-owner";
import {hasSelectedMarkClipboard} from "../selection/selected-mark-clipboard";
import {SelectedMarkMenu,copySelectedMarks,pasteSelectedMarks} from "../selection/selected-mark-menu";
import {selectedMarkHosts} from "../selection/selected-mark-host";
import {runSelectedMarkCommand} from "../selection/selected-mark-commands";
import {usePageActions} from "../page-actions-context";
import {SheetPageMenu} from "../sheet-page-menu";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { ToolId } from "../viewer-toolbar";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { shouldIgnoreViewerHotkeyTarget } from "../viewer-hotkeys";
import {
  annotationClipboardStore,
  markAnnotationKeyHandled,
  positionedCopies,
  rankedAnnotations,
} from "./annotation-clipboard";
import {
  AnnotationContextMenu,
  type AnnotationMenuTarget,
} from "./annotation-context-menu";
import type { SavedStrokeMutation } from "./use-stroke-annotation-actions";
import type { MarkMenuItem } from "../survey/utils/contextMenuLayout";

type CanvasMenuTarget = AnnotationMenuTarget & {preserveSelection?:boolean};

type CopySpec = {
  floorId: string;
  pageIndex: number;
  kind: "pen" | "highlighter";
  stroke: AnnotationStroke;
};
export function useAnnotationEditingCommands({
  walkthroughId,
  enabled,
  busy,
  activeTool,
  annotationsByPage,
  selectedIds,
  mutate,
  createCopies,
}: {
  walkthroughId: string;
  enabled: boolean;
  busy: boolean;
  activeTool: ToolId;
  annotationsByPage: Record<string, AnnotationRecord[]>;
  selectedIds: ReadonlySet<string>;
  mutate: (changes: SavedStrokeMutation[], mutationId: string) => Promise<void>;
  createCopies: (copies: CopySpec[]) => Promise<AnnotationRecord[] | null>;
}) {
  const pageActions=usePageActions();
  const [target, setTarget] = useState<CanvasMenuTarget | null>(null);
  const clipboard = useSyncExternalStore(
    annotationClipboardStore.subscribe,
    annotationClipboardStore.getSnapshot,
    annotationClipboardStore.getServerSnapshot,
  );
  const pointer = useRef<{ pageKey: string; x: number; y: number } | null>(
    null,
  );
  const close = useCallback(() => setTarget(null), []);
  const select = useCallback(
    (ids: string[]) =>
      dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
        walkthroughId,
        annotationIds: ids,
      }),
    [walkthroughId],
  );
  const ownedRoot=useCallback(()=>document.querySelector<HTMLElement>(`[data-testid="walkthrough-viewer"][data-walkthrough-id="${CSS.escape(walkthroughId)}"][data-viewer-active="true"]`),[walkthroughId]);
  const dimensions = (key: string) => {
    const svg = ownedRoot()?.querySelector<SVGSVGElement>(
      `[data-stroke-layer-page="${CSS.escape(key)}"]`,
    );
    const rect = svg?.getBoundingClientRect();
    return svg && rect
      ? {
          width: svg.clientWidth || rect.width,
          height: svg.clientHeight || rect.height,
          rect,
        }
      : null;
  };
  const selected = (descriptor: AnnotationMenuTarget) =>
    (annotationsByPage[descriptor.pageKey] ?? []).filter(
      (a) => descriptor.ids.includes(a.id) && !a.id.startsWith("optimistic-"),
    );
  const copy = (descriptor: AnnotationMenuTarget, cut = false) => {
    const rows = selected(descriptor),
      size = dimensions(descriptor.pageKey);
    if (!rows.length || !size || (cut && rows.some((a) => a.stroke.locked)))
      return;
    annotationClipboardStore.set({
      annotations: rows,
      width: size.width,
      height: size.height,
      cut,
    });
    if (cut)
      void mutate(
        rows.map((annotation) => ({ annotation, stroke: null })),
        crypto.randomUUID(),
      );
  };
  const selectAllOnPage = (descriptor: AnnotationMenuTarget) => {
    select((annotationsByPage[descriptor.pageKey] ?? []).map((annotation) => annotation.id));
    const page = ownedRoot()?.querySelector<HTMLElement>(`[data-page-key="${CSS.escape(descriptor.pageKey)}"]`);
    const importedIds = Array.from(page?.querySelectorAll<HTMLElement | SVGElement>("[data-pdf-imported-annotation-id]") ?? [])
      .map((element) => element.dataset.pdfImportedAnnotationId)
      .filter((id): id is string => Boolean(id));
    dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed", {
      walkthroughId,
      pageKey: descriptor.pageKey,
      annotationIds: [...new Set(importedIds)],
    });
  };
  const paste = async (descriptor: AnnotationMenuTarget, duplicate = false, inPlace = false) => {
    if (busy) return;
    const size = dimensions(descriptor.pageKey),
      rows = selected(descriptor);
    const source =
      duplicate && size
        ? {
            annotations: rows,
            width: size.width,
            height: size.height,
            cut: false,
          }
        : annotationClipboardStore.getSnapshot();
    if (
      !source ||
      !size ||
      !source.annotations.length ||
      source.annotations.length > 50
    )
      return;
    const point = duplicate || inPlace
      ? null
      : {
          x: ((descriptor.x - size.rect.left) / size.rect.width) * size.width,
          y: ((descriptor.y - size.rect.top) / size.rect.height) * size.height,
        };
    const strokes = positionedCopies(source, size.width, size.height, point, inPlace ? 0 : 16);
    if (!strokes) return;
    const separator = descriptor.pageKey.lastIndexOf(":"),
      floorId = descriptor.pageKey.slice(0, separator),
      pageIndex = Number(descriptor.pageKey.slice(separator + 1));
    const ranks = rankedAnnotations(
        annotationsByPage[descriptor.pageKey] ?? [],
      ),
      front = ranks.at(-1)?.rank ?? 0;
    const saved = await createCopies(
      strokes.map((stroke, index) => ({
        floorId,
        pageIndex,
        kind: source.annotations[index]!.kind,
        stroke: { ...stroke, order: front + (index + 1) * 1024 },
      })),
    );
    if (saved) {
      select(saved.map((a) => a.id));
      if (!duplicate && source.cut) annotationClipboardStore.set(null);
    }
  };
  const remove = (descriptor: AnnotationMenuTarget) => {
    const rows = selected(descriptor);
    if(rows.some(annotation=>annotation.stroke.locked))return;
    if (rows.length && rows.length <= 50)
      void mutate(
        rows.map((annotation) => ({ annotation, stroke: null })),
        crypto.randomUUID(),
      );
  };
  const arrange = (descriptor: AnnotationMenuTarget, key: string) => {
    const rows = selected(descriptor);
    if (rows.length !== 1 || rows[0]!.stroke.locked) return;
    const ranks = rankedAnnotations(
        annotationsByPage[descriptor.pageKey] ?? [],
      ),
      index = ranks.findIndex((r) => r.annotation.id === rows[0]!.id),
      entry = ranks[index];
    if (!entry) return;
    const changes: SavedStrokeMutation[] = [];
    if (key === "bringToFront" || key === "sendToBack") {
      const rank =
        key === "bringToFront"
          ? ranks.at(-1)!.rank + 1024
          : ranks[0]!.rank - 1024;
      changes.push({
        annotation: entry.annotation,
        stroke: { ...entry.annotation.stroke, order: rank },
      });
    } else {
      const neighbor = ranks[index + (key === "bringForward" ? 1 : -1)];
      if (!neighbor) return;
      // Swapping both ranks keeps the single-step order stable after a reload.
      changes.push(
        {
          annotation: entry.annotation,
          stroke: { ...entry.annotation.stroke, order: neighbor.rank },
        },
        {
          annotation: neighbor.annotation,
          stroke: { ...neighbor.annotation.stroke, order: entry.rank },
        },
      );
    }
    void mutate(changes, crypto.randomUUID());
  };
  const latest = useRef({
    annotationsByPage,
    selectedIds,
    activeTool,
    enabled,
    busy,
  });
  useEffect(() => {
    latest.current = {
      annotationsByPage,
      selectedIds,
      activeTool,
      enabled,
      busy,
    };
  }, [annotationsByPage, selectedIds, activeTool, enabled, busy]);
  useEffect(() => {
    if (!enabled || !["select", "pan"].includes(activeTool)) return;
    const describe = (
      event: MouseEvent | PointerEvent,
    ): CanvasMenuTarget | null => {
      const element = event.target instanceof Element ? event.target : null,
        page = element?.closest<HTMLElement>("[data-page-key]");
      if (
        !page || !ownedRoot()?.contains(page) ||
        element?.closest(
          "[data-node-id], [data-rich-text-toolbar], [data-annotation-editor], [data-pdf-imported-annotation-id], [data-pdf-imported-annotation-layer], [data-poly-selection], [data-poly-vertex-menu]",
        )
      )
        return null;
      const pageKey = page.dataset.pageKey;
      if (!pageKey)
        return null;
      const hit = element?.closest<HTMLElement>("[data-stroke-hit-segment]")
        ?.dataset.strokeHitSegment;
      const frame=element?.closest("[data-selected-mark-union]");
      const id = hit?.slice(0, hit.lastIndexOf(":")) ?? frame?.getAttribute("data-stroke-selection") ?? undefined;
      return {
        x: event.clientX,
        y: event.clientY,
        pageKey,
        preserveSelection:Boolean(frame),
        ids: id
          ? latest.current.selectedIds.has(id)
            ? [...latest.current.selectedIds]
            : [id]
          : frame ? [...latest.current.selectedIds] : [],
        touch: event instanceof PointerEvent && event.pointerType !== "mouse",
      };
    };
    const open = (event: MouseEvent | PointerEvent) => {
      const descriptor = describe(event);
      if (!descriptor || latest.current.busy) return;
      event.preventDefault();
      event.stopPropagation();
      if(!descriptor.preserveSelection)select(descriptor.ids);
      setTarget(descriptor);
    };
    const move = (event: PointerEvent) => {
      const descriptor = describe(event);
      if (descriptor)
        pointer.current = {
          pageKey: descriptor.pageKey,
          x: event.clientX,
          y: event.clientY,
        };
    };
    let timer: ReturnType<typeof setTimeout> | undefined,
      start: { x: number; y: number } | null = null;
    const cancel = () => {
      clearTimeout(timer);
      start = null;
    };
    const down = (event: PointerEvent) => {
      if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
      cancel();
      start = { x: event.clientX, y: event.clientY };
      timer = setTimeout(() => open(event), 600);
    };
    const moving = (event: PointerEvent) => {
      move(event);
      if (
        start &&
        Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8
      )
        cancel();
    };
    window.addEventListener("contextmenu", open, true);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", moving, true);
    window.addEventListener("pointerup", cancel, true);
    window.addEventListener("pointercancel", cancel, true);
    return () => {
      cancel();
      window.removeEventListener("contextmenu", open, true);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", moving, true);
      window.removeEventListener("pointerup", cancel, true);
      window.removeEventListener("pointercancel", cancel, true);
    };
  }, [enabled, activeTool, select,ownedRoot]);
  const keyAction = useRef<(event: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    keyAction.current = (event) => {
      if(polyVertexOwnsDelete(ownedRoot(),event.key))return;
      if (
        !enabled ||
        busy ||
        shouldIgnoreViewerHotkeyTarget(event.target) ||
        !["select", "pan"].includes(activeTool)
      )
        return;
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="v"&&!event.altKey&&hasSelectedMarkClipboard(walkthroughId)){
        const pageKey=pointer.current?.pageKey;if(pageKey){event.preventDefault();event.stopImmediatePropagation();void pasteSelectedMarks({walkthroughId,pageKey,x:pointer.current?.x,y:pointer.current?.y,inPlace:event.shiftKey});return;}
      }
      const rows = Object.values(annotationsByPage)
        .flat()
        .filter((a) => selectedIds.has(a.id));
      const pageKey = rows[0]
        ? `${rows[0].floor_id}:${rows[0].pageIndex}`
        : pointer.current?.pageKey;
      if (!pageKey) return;
      const size = dimensions(pageKey);
      if (!size) return;
      const descriptor: AnnotationMenuTarget = {
        pageKey,
        x:
          pointer.current?.pageKey === pageKey
            ? pointer.current.x
            : size.rect.left + size.rect.width / 2,
        y:
          pointer.current?.pageKey === pageKey
            ? pointer.current.y
            : size.rect.top + size.rect.height / 2,
        ids: rows.map((a) => a.id),
        touch: false,
      };
      if (
        (event.key === "Delete" || event.key === "Backspace") &&
        rows.length
      ) {
        markAnnotationKeyHandled(
          event,
          rows.map((a) => a.id),
        );
        event.preventDefault();
        const hosts=selectedMarkHosts(walkthroughId,descriptor.pageKey);
        if(hosts.some(host=>host.kind==="imported"))void runSelectedMarkCommand(hosts,{type:"delete"});
        else remove(descriptor);
        return;
      }
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const hosts=selectedMarkHosts(walkthroughId,descriptor.pageKey);
      if(hosts.length){
        const key=event.key.toLowerCase();
        if(["c","x","v","d"].includes(key)){
          event.preventDefault();event.stopImmediatePropagation();close();
          if(key==="c"||key==="x")copySelectedMarks(hosts);
          if(key==="x")void runSelectedMarkCommand(hosts,{type:"delete"});
          if(key==="d")void runSelectedMarkCommand(hosts,{type:"duplicate"});
          if(key==="v")void pasteSelectedMarks(hosts);
          return;
        }
      }
      const key = event.key.toLowerCase();
      if (
        !["c", "x", "v", "d"].includes(key) ||
        (key !== "v" && !rows.length) ||
        (key === "v" && !clipboard)
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
      if (key === "c") copy(descriptor);
      else if (key === "x") copy(descriptor, true);
      else void paste(descriptor, key === "d");
    };
  });
  useEffect(() => {
    const handler = (e: KeyboardEvent) => keyAction.current(e);
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, []);
  if (!target || !enabled) return null;
  const selectedHosts=selectedMarkHosts(walkthroughId,target.pageKey);
  if((target.ids.length||target.preserveSelection)&&selectedHosts.length)return <SelectedMarkMenu hosts={selectedHosts} target={target} onClose={close}/>;
  const rows = selected(target),
    editable =
      rows.length > 0 &&
      rows.length <= 50 &&
      !rows.some((a) => a.stroke.locked),
    allLocked = rows.length > 0 && rows.every((a) => a.stroke.locked);
  if (!rows.length && pageActions) {
    const opener = ownedRoot()?.querySelector<HTMLElement>(`[data-page-key="${CSS.escape(target.pageKey)}"]`);
    const entry = pageActions.entries.find((entry) => entry.key === target.pageKey);
    if (opener && entry) return (
      <SheetPageMenu
        menu={{ key: target.pageKey, keys: [target.pageKey], x: target.x, y: target.y, opener }}
        pageKeys={pageActions.entries.map((entry) => entry.key)}
        clipboard={pageActions.clipboard.keys}
        clipboardType={pageActions.clipboard.type}
        hasTransform={Boolean(entry.mirrorH || entry.mirrorV)}
        canDelete={!busy && !pageActions.pending}
        onClose={close}
        onPick={(action) => {
          close();
          void pageActions.run(action, [target.pageKey], target.pageKey);
        }}
        annotationPaste={() => {if(hasSelectedMarkClipboard(walkthroughId))void pasteSelectedMarks({walkthroughId,pageKey:target.pageKey,x:target.x,y:target.y});else void paste(target);}}
        annotationPasteDisabled={(!clipboard&&!hasSelectedMarkClipboard(walkthroughId)) || busy}
        canvasActions={{
          selectAll: () => selectAllOnPage(target),
          pasteInPlace: () => {if(hasSelectedMarkClipboard(walkthroughId))void pasteSelectedMarks({walkthroughId,pageKey:target.pageKey,inPlace:true});else void paste(target,false,true);},
          setScale:()=>dispatchWalkthroughEvent("walkthrough.measure.scale.requested",{walkthroughId,floorId:entry.floorId,pageIndex:entry.pageIndex}),
        }}
      />
    );
  }
  const item = (
    key: string,
    label: string,
    action: () => void,
    allowed = true,
  ): MarkMenuItem => ({
    key,
    label,
    disabled: busy || !allowed,
    onClick: () => {
      close();
      action();
    },
  });
  const items: MarkMenuItem[] = rows.length
    ? [
        item(
          "duplicate",
          "Duplicate",
          () => void paste(target, true),
          rows.length <= 50,
        ),
        item("cut", "Cut", () => copy(target, true), editable),
        item("copy", "Copy", () => copy(target)),
        item("paste", "Paste", () => void paste(target), Boolean(clipboard)),
        item("delete", "Delete", () => remove(target), editable),
        item(
          allLocked ? "unlock" : "lock",
          allLocked ? "Unlock" : "Lock",
          () =>
            void mutate(
              rows.map((annotation) => ({
                annotation,
                stroke: { ...annotation.stroke, locked: !allLocked },
              })),
              crypto.randomUUID(),
            ),
          rows.length <= 50,
        ),
        ...[
          ["bringToFront", "Bring to front"],
          ["bringForward", "Bring forward"],
          ["sendBackward", "Send backward"],
          ["sendToBack", "Send to back"],
        ].map(([key, label]) =>
          item(
            key!,
            label!,
            () => arrange(target, key!),
            editable && rows.length === 1,
          ),
        ),
      ]
    : [item("paste", "Paste", () => void paste(target), Boolean(clipboard))];
  return (
    <AnnotationContextMenu target={target} items={items} onClose={close} />
  );
}
