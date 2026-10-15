import { DefaultTool } from "@blocksuite/affine/blocks/surface";
import { GfxElementModelView, InteractivityIdentifier, type GfxController, type GfxModel } from "@blocksuite/std/gfx";
import { ConnectorElementModel } from "@blocksuite/affine/model";
import { notesConnectorEndpoints } from "./connector-curve";
import { isNotesCalloutLeader } from "./callout-model";
import type { PointerEventState } from "@blocksuite/std";

type NotesIdleNavigationOptions = { canNavigate: () => boolean; canEdit: () => boolean };
type Drag = { pointerId: number; mode: "pan" | "move" | "text"; temporary?: boolean; lastX: number; lastY: number; cursor: GfxController["cursor$"]["value"] };

const textTarget = "rich-text,input,textarea,[contenteditable='true'],affine-table";
const controlTarget = "button,a,audio,video,[role='button'],[role='separator'],.affine-edgeless-selected-rect .handle,edgeless-connector-handle,[data-notes-connector-control]";
const idleCancellations = new WeakMap<GfxController, () => void>();

/** Clear the local camera gesture when the enclosing editor ends its input. */
export function cancelNotesIdleNavigation(gfx: GfxController): void {
  idleCancellations.get(gfx)?.();
}

function targetMatches(event: { raw: Event }, selector: string) {
  return [event.raw.target, ...event.raw.composedPath()].some(target => target instanceof Element && !!target.closest(selector));
}

/** Keep the native default tool; route only idle navigation through public APIs. */
export function installNotesIdleNavigation(gfx: GfxController, options: NotesIdleNavigationOptions): () => void {
  const std = gfx.std, selectionTool = new DefaultTool(gfx);
  let drag: Drag | undefined;
  let temporaryPointer: { pointerId: number } | undefined, spaceHeld = false;
  let installed = true;
  const handledClicks = new WeakSet<PointerEvent>();
  const pendingReleases = new Set<ReturnType<typeof setTimeout>>();
  const canEdit = () => options.canEdit() && !gfx.doc.readonly;
  const selectionToolActive = () => ["default", "pan"].includes(gfx.tool.currentToolName$.peek());
  const navigationTool = () => ["default", "pan", "walkthru-place"].includes(gfx.tool.currentToolName$.peek());
  const reservedPan = (event: PointerEventState) => event.button !== 0 || gfx.keyboard.spaceKey$.peek();
  const temporaryPan = (event: PointerEventState) => event.button === 1 || (event.button === 0 && (spaceHeld || gfx.keyboard.spaceKey$.peek()) && !gfx.selection.editing && !targetMatches(event, textTarget));
  const hitAt = (event: PointerEventState, interior = true): GfxModel | null => {
    const [x, y] = gfx.viewport.toModelCoord(event.x, event.y);
    return gfx.getElementByPoint(x, y, interior ? { ignoreTransparent: false } : undefined);
  };
  const interaction = () => std.get(InteractivityIdentifier);
  const finish = () => {
    if (drag?.mode === "pan" && gfx.cursor$.peek() === "grabbing") gfx.cursor$.value = drag.cursor;
    drag = undefined; temporaryPointer = undefined;
    for (const task of pendingReleases) clearTimeout(task);
    pendingReleases.clear();
  };
  const cancel = () => { spaceHeld = false; finish(); };
  idleCancellations.set(gfx, cancel);
  const stopTool = gfx.tool.currentToolName$.subscribe(cancel);
  const releaseTemporary = (pointerId: number) => {
    const reservation = temporaryPointer;
    if (reservation?.pointerId !== pointerId) return;
    // Trusted events can checkpoint microtasks between document capture and
    // host click listeners. Keep a tap reserved through that whole event task.
    const task = setTimeout(() => {
      pendingReleases.delete(task);
      if (temporaryPointer === reservation && !drag) temporaryPointer = undefined;
    }, 0);
    pendingReleases.add(task);
  };
  const documentEnd = (event: PointerEvent) => releaseTemporary(event.pointerId);
  const document = std.host.ownerDocument;
  document.addEventListener("pointerup", documentEnd, true);
  document.addEventListener("pointercancel", documentEnd, true);
  const select = (hit: GfxModel, event: PointerEventState, toggle: boolean) => {
    if (hit.isLockedByAncestor()) return false;
    if (toggle && event.keys.shift) gfx.selection.toggle(hit);
    else if (!toggle && gfx.selection.has(hit.id)) gfx.selection.set({ elements: gfx.selection.selectedIds, editing: false });
    else if (event.keys.shift) gfx.selection.set({ elements: [...gfx.selection.selectedIds, hit.id], editing: false });
    else gfx.selection.set({ elements: [hit.id], editing: false });
    return true;
  };
  // std.event consumption also stops the raw DOM event. Veto only the tool's
  // handler so host move/up can reach the native document drag controller.
  let moveGate: ((event: PointerEventState) => false | undefined) | undefined = event => {
    if (installed && options.canNavigate() && temporaryPointer?.pointerId === event.raw.pointerId) return false;
  };
  let clickGate: ((event: PointerEventState) => false | undefined) | undefined = event => {
    if (!installed || !options.canNavigate()) return;
    if (handledClicks.has(event.raw) || temporaryPointer?.pointerId === event.raw.pointerId || gfx.tool.currentToolName$.peek() === "walkthru-place" && drag?.pointerId === event.raw.pointerId) return false;
  };
  const mountedDefault = gfx.tool.get(DefaultTool);
  mountedDefault.addHook("pointerMove", event => moveGate?.(event));
  mountedDefault.addHook("click", event => clickGate?.(event));
  mountedDefault.addHook("doubleClick", event => clickGate?.(event));

  const stops = [
    std.event.add("keyDown", context => {
      const state = context.get("keyboardState"), event = state.raw;
      // Native Space swaps tools before a pointer starts. Reserve that shortcut
      // only outside editable typing, retaining both text and surface selection.
      if (event.code !== "Space" || !options.canNavigate() || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || gfx.selection.editing || targetMatches(state, textTarget)) return;
      spaceHeld = true; event.preventDefault(); return true;
    }),
    std.event.add("keyUp", context => {
      const event = context.get("keyboardState").raw;
      if (event.code !== "Space" || !spaceHeld) return;
      spaceHeld = false; event.preventDefault(); return true;
    }),
    std.event.add("pointerDown", context => {
      const event = context.get("pointerState");
      if (!event.raw.isPrimary) return;
      finish();
      if (!options.canNavigate()) return;
      if (temporaryPan(event) && !interaction().activeInteraction$.peek()) {
        temporaryPointer = { pointerId: event.raw.pointerId }; event.raw.preventDefault(); return true;
      }
      if (!selectionToolActive()) return;
      if (!reservedPan(event) && gfx.tool.currentToolName$.peek() === "pan" && !targetMatches(event, controlTarget)) selectionTool.pointerDown(event);
    }),
    std.event.add("pointerMove", context => {
      const event = context.get("pointerState");
      if (temporaryPointer?.pointerId === event.raw.pointerId) return;
      if (!options.canNavigate() || gfx.tool.currentToolName$.peek() !== "pan") return;
      if (!reservedPan(event) && !targetMatches(event, controlTarget)) selectionTool.pointerMove(event);
    }),
    std.event.add("pointerUp", context => {
      releaseTemporary(context.get("pointerState").raw.pointerId);
    }),
    std.event.add("click", context => {
      // Native ClickController judges only the down/up distance and runs before
      // document dragEnd. An out-and-back placement drag must not place a note.
      const event = context.get("pointerState");
      if (temporaryPointer?.pointerId === event.raw.pointerId) return;
      if (gfx.tool.currentToolName$.peek() === "walkthru-place" && drag?.pointerId === event.raw.pointerId) return;
      if (!options.canNavigate() || !selectionToolActive()) return;
      if (reservedPan(event) || targetMatches(event, controlTarget)) return;
      const hit = hitAt(event), normalHit = hitAt(event, false);
      if (canEdit() && hit && "type" in hit && hit.type === "shape" && hit.id !== normalHit?.id && !targetMatches(event, textTarget)) {
        select(hit, event, true);
        handledClicks.add(event.raw); return;
      }
      if (gfx.tool.currentToolName$.peek() === "pan") { handledClicks.add(event.raw); selectionTool.click(event); }
    }),
    std.event.add("doubleClick", context => {
      const event = context.get("pointerState");
      if (temporaryPointer?.pointerId === event.raw.pointerId) return;
      if (!options.canNavigate() || !selectionToolActive()) return;
      if (reservedPan(event) || targetMatches(event, controlTarget) || targetMatches(event, textTarget)) return;
      const hit = hitAt(event), normalHit = hitAt(event, false);
      if (canEdit() && hit && "type" in hit && hit.type === "shape" && hit.id !== normalHit?.id) {
        handledClicks.add(event.raw);
        if (!select(hit, event, false)) return;
        const view = gfx.view.get(hit);
        if (view instanceof GfxElementModelView) view.dispatch("dblclick", event);
        return;
      }
      if (gfx.tool.currentToolName$.peek() === "pan") { handledClicks.add(event.raw); selectionTool.doubleClick(event); }
    }),
    std.event.add("dragStart", context => {
      if (!options.canNavigate()) return;
      const event = context.get("pointerState");
      if (event.raw.isPrimary && (temporaryPointer?.pointerId === event.raw.pointerId || temporaryPan(event)) && !interaction().activeInteraction$.peek()) {
        if (temporaryPointer?.pointerId !== event.raw.pointerId) temporaryPointer = { pointerId: event.raw.pointerId };
        drag = { pointerId: event.raw.pointerId, mode: "pan", temporary: true, lastX: event.x, lastY: event.y, cursor: gfx.cursor$.peek() };
        gfx.cursor$.value = "grabbing"; return true;
      }
      if (!navigationTool()) return;
      if (!event.raw.isPrimary || reservedPan(event) || targetMatches(event, controlTarget) || interaction().activeInteraction$.peek()) return;
      // Pan and click-to-place tools share drag navigation; their own click
      // paths remain intact so an armed text/table placement still places.
      const delegateMove = gfx.tool.currentToolName$.peek() !== "default";
      if (targetMatches(event, textTarget)) {
        if (delegateMove) { drag = { pointerId: event.raw.pointerId, mode: "text", lastX: event.x, lastY: event.y, cursor: gfx.cursor$.peek() }; return true; }
        return;
      }
      const hit = hitAt(event);
      if (hit && canEdit()) {
        if (hit instanceof ConnectorElementModel) {
          if (!select(hit, event, false)) return;
          const elements = gfx.selection.selectedElements;
          if (!elements.length || elements.some(model => model.isLocked())) return true;
          // Notes connectors are annotations. Old diagram-bound endpoints may
          // otherwise be filtered out of a standalone native object drag.
          const selectedIds = new Set(elements.map(model => model.id));
          const endpoints = notesConnectorEndpoints(hit);
          gfx.doc.captureSync();
          if (!isNotesCalloutLeader(hit) && endpoints && (hit.source.id && !selectedIds.has(hit.source.id) || hit.target.id && !selectedIds.has(hit.target.id))) {
            gfx.updateElement(hit, { source: { position: endpoints[0] }, target: { position: endpoints[1] } });
          }
          drag = { pointerId: event.raw.pointerId, mode: "move", lastX: event.x, lastY: event.y, cursor: gfx.cursor$.peek() };
          interaction().handleElementMove({ movingElements: elements, event: event.raw, onDragEnd: () => gfx.doc.captureSync() });
          return true;
        }
        // Native DefaultTool returns before hit testing while text editing is
        // active. Leave that editing state only for an actual object drag.
        if ((gfx.selection.editing || hit.id !== hitAt(event, false)?.id || delegateMove) && !select(hit, event, false)) return;
        if (!delegateMove) return;
        const elements = gfx.selection.selectedElements;
        if (!elements.length || elements.some(model => model.isLocked())) return true;
        drag = { pointerId: event.raw.pointerId, mode: "move", lastX: event.x, lastY: event.y, cursor: gfx.cursor$.peek() };
        gfx.doc.captureSync();
        interaction().handleElementMove({ movingElements: elements, event: event.raw, onDragEnd: () => gfx.doc.captureSync() });
        return true;
      }
      // Shift retains native marquee selection; readonly uses camera navigation.
      if (!hit && event.keys.shift && !delegateMove && canEdit()) return;
      drag = { pointerId: event.raw.pointerId, mode: "pan", lastX: event.x, lastY: event.y, cursor: gfx.cursor$.peek() };
      gfx.cursor$.value = "grabbing";
      return true;
    }),
    std.event.add("dragMove", context => {
      if (!drag) return;
      const event = context.get("pointerState");
      if (event.raw.pointerId !== drag.pointerId) return;
      if (!options.canNavigate() || (!drag.temporary && !navigationTool())) { finish(); return; }
      if (drag.mode === "pan") {
        const scale = gfx.viewport.zoom * gfx.viewport.viewScale;
        if (Number.isFinite(scale) && scale > 0) gfx.viewport.applyDeltaCenter((drag.lastX - event.x) / scale, (drag.lastY - event.y) / scale);
        drag.lastX = event.x; drag.lastY = event.y;
      }
      return true;
    }),
    std.event.add("dragEnd", context => {
      if (!drag || context.get("pointerState").raw.pointerId !== drag.pointerId) return;
      finish();
      return true;
    }),
  ];
  return () => {
    installed = false; moveGate = undefined; clickGate = undefined;
    stops.forEach(stop => stop()); stopTool(); cancel(); selectionTool.deactivate();
    document.removeEventListener("pointerup", documentEnd, true); document.removeEventListener("pointercancel", documentEnd, true);
    if (idleCancellations.get(gfx) === cancel) idleCancellations.delete(gfx);
  };
}
