import { NoteBlockModel } from "@blocksuite/affine/model";
import { DefaultTool } from "@blocksuite/affine/blocks/surface";
import { Bound } from "@blocksuite/global/gfx";
import { EDGELESS_SELECTED_RECT_WIDGET } from "@blocksuite/affine-widget-edgeless-selected-rect";
import { InteractivityIdentifier, type GfxController } from "@blocksuite/std/gfx";
import type { BlockComponent, PointerEventState } from "@blocksuite/std";
import { NOTES_CALLOUT_HANDLES, notesCalloutDrag, notesCalloutTextGrowth, notesCalloutValid, type NotesCalloutGeometry, type NotesCalloutHandle, type NotesCalloutPoint } from "./callout-geometry";
import { isNotesCalloutLeader, notesCalloutFor, notesCalloutGeometry, notesSelectedCallout, refreshNotesCallout, type NotesCallout } from "./callout-model";
import { notesViewportOrigin } from "./quadrant-boundary";
import { NOTES_COORDINATE_LIMIT } from "./canvas-session";

type Options = { canEdit: () => boolean; beforeEdit: () => void; afterEdit: () => void; deleteSelection: () => void; hasContentEdit: () => boolean };
type Gesture = { pointerId: number; callout: NotesCallout; handle: NotesCalloutHandle | "box" | "whole"; start: NotesCalloutPoint; original: NotesCalloutGeometry; current: NotesCalloutGeometry; capture?: HTMLElement; changed: boolean; valid: boolean };
const cancellations = new WeakMap<GfxController, (pointerId?: number) => void>();
const editable = "rich-text,input,textarea,[contenteditable='true']";

export function cancelNotesCalloutControls(gfx: GfxController, pointerId?: number) { cancellations.get(gfx)?.(pointerId); }

/** Callout-specific gestures keep the native rich-text blocks and ordinary notes intact. */
export function installNotesCalloutControls(gfx: GfxController, host: HTMLElement, options: Options): () => void {
  const root = host.ownerDocument, page = root.defaultView, layer = root.createElement("div");
  layer.dataset.notesCalloutControls = "true"; layer.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:13;"; host.append(layer);
  const buttons = new Map<NotesCalloutHandle, HTMLButtonElement>();
  for (const handle of NOTES_CALLOUT_HANDLES) {
    const button = root.createElement("button"); button.type = "button"; button.dataset.notesCalloutControl = handle;
    button.setAttribute("aria-label", handle === "tip" ? "Move callout tip" : handle === "knee" ? "Move callout elbow" : `Resize callout ${handle}`);
    button.title = button.getAttribute("aria-label")!;
    button.style.cssText = "position:absolute;width:24px;height:24px;transform:translate(-50%,-50%);display:none;place-items:center;padding:0;border:0;background:transparent;pointer-events:auto;touch-action:none;cursor:move;clip-path:circle(50%);";
    const dot = root.createElement("span"); dot.style.cssText = `display:block;box-sizing:border-box;width:${handle === "tip" || handle === "knee" ? 11 : 8}px;height:${handle === "tip" || handle === "knee" ? 11 : 8}px;border:2px solid #93bba0;background:#121b17;border-radius:${handle === "tip" || handle === "knee" ? "50%" : "2px"};`;
    button.append(dot); layer.append(button); buttons.set(handle, button);
  }
  let gesture: Gesture | undefined, disposed = false;
  const handledClicks = new WeakSet<PointerEvent>();
  let clickGate: ((event: PointerEventState) => false | undefined) | undefined = event => handledClicks.has(event.raw) ? false : undefined;
  const nativeDefault = gfx.tool.get(DefaultTool);
  // Consume only the native tool action. The raw up must reach the document
  // DragController, or its previous down can start a drag on a later hover.
  nativeDefault.addHook("click", event => clickGate?.(event));
  nativeDefault.addHook("doubleClick", event => clickGate?.(event));
  const editableCallout = () => {
    const callout = notesSelectedCallout(gfx);
    return options.canEdit() && !gfx.doc.readonly && callout && !callout.note.isLocked() && !callout.leader.isLocked() ? callout : null;
  };
  const radius = () => 5.5 * Math.sqrt(Math.min(10, Math.max(.25, 1 / gfx.viewport.zoom)));
  const pointer = (event: PointerEvent): NotesCalloutPoint => {
    const rect = gfx.std.host.getBoundingClientRect();
    return gfx.viewport.toModelCoord(event.clientX - rect.left, event.clientY - rect.top);
  };
  const hit = (point: NotesCalloutPoint) => point.every(value => Number.isFinite(value) && Math.abs(value) <= NOTES_COORDINATE_LIMIT) ? gfx.getElementByPoint(...point, { ignoreTransparent: false }) : null;
  const chrome = (selected: boolean) => {
    const widget = gfx.doc.root && gfx.std.view.getWidget(EDGELESS_SELECTED_RECT_WIDGET, gfx.doc.root.id);
    if (widget && widget.hasAttribute("data-notes-callout-selected") !== selected) widget.toggleAttribute("data-notes-callout-selected", selected);
  };
  const border = (callout: NotesCallout) => {
    const view = gfx.std.view.getBlock(callout.note.id), color = typeof callout.leader.stroke === "string" ? callout.leader.stroke : "#d8eee0";
    if (view && view.style.getPropertyValue("--notes-callout-border-color") !== color) view.style.setProperty("--notes-callout-border-color", color);
  };
  const render = () => {
    if (disposed) return;
    const callout = notesSelectedCallout(gfx), geometry = callout && notesCalloutGeometry(callout);
    chrome(!!callout);
    if (callout) border(callout);
    if (!callout || !geometry || !editableCallout() || gfx.selection.editing) { for (const button of buttons.values()) button.style.display = "none"; delete layer.dataset.notesCalloutId; return; }
    layer.dataset.notesCalloutId = callout.leader.id;
    const [x, y, w, h] = geometry.box;
    const locations: Record<NotesCalloutHandle, NotesCalloutPoint> = { "top-left": [x, y], top: [x + w / 2, y], "top-right": [x + w, y], right: [x + w, y + h / 2], "bottom-right": [x + w, y + h], bottom: [x + w / 2, y + h], "bottom-left": [x, y + h], left: [x, y + h / 2], knee: geometry.knee, tip: geometry.tip };
    const rect = host.getBoundingClientRect(), sx = rect.width / (host.offsetWidth || rect.width) || 1, sy = rect.height / (host.offsetHeight || rect.height) || 1;
    for (const [handle, button] of buttons) {
      const [px, py] = gfx.viewport.toViewCoord(...locations[handle]);
      const coarse = page?.matchMedia?.("(any-pointer:coarse)").matches, nearest = Math.min(...Object.entries(locations).filter(([key]) => key !== handle).map(([, point]) => Math.hypot(point[0] - locations[handle][0], point[1] - locations[handle][1]) * gfx.viewport.zoom));
      const size = Math.max(handle === "knee" || handle === "tip" ? 11 : 8, Math.min(coarse ? 44 : 24, nearest * .8));
      button.style.display = "grid"; button.style.left = `${px / sx}px`; button.style.top = `${py / sy}px`; button.style.width = `${size / sx}px`; button.style.height = `${size / sy}px`;
      const dot = button.firstElementChild as HTMLElement; dot.style.borderColor = gesture?.valid === false ? "#ef7777" : "#93bba0";
    }
  };
  const finish = (commit: boolean, pointerId?: number) => {
    const current = gesture; if (!current || pointerId !== undefined && current.pointerId !== pointerId) return;
    gesture = undefined;
    const keep = commit && current.changed && current.valid && options.canEdit() && !gfx.doc.readonly && current.callout.leader.isConnected && gfx.doc.hasBlock(current.callout.note.id);
    if (!keep) {
      current.callout.note.xywh = new Bound(...current.original.box).serialize();
      current.callout.leader.target = { position: [...current.original.tip] };
      current.callout.leader.walkthruCalloutKnee = [...current.original.knee];
    }
    gfx.doc.transact(() => { current.callout.note.pop("xywh"); current.callout.leader.pop("target"); current.callout.leader.pop("walkthruCalloutKnee"); });
    refreshNotesCallout(current.callout.leader, current.callout.note);
    try { if (current.capture?.hasPointerCapture(current.pointerId)) current.capture.releasePointerCapture(current.pointerId); } catch { /* The browser can release capture first. */ }
    if (keep) options.afterEdit(); render();
  };
  const cancel = (pointerId?: number) => finish(false, pointerId); cancellations.set(gfx, cancel);
  const begin = (callout: NotesCallout, handle: Gesture["handle"], event: PointerEvent, start = pointer(event), capture?: HTMLElement) => {
    const original = notesCalloutGeometry(callout);
    if (!original || !options.canEdit() || gfx.doc.readonly || callout.note.isLocked() || callout.leader.isLocked()) return false;
    cancel(); gfx.std.selection.clear();
    const selection = root.getSelection(); if (selection?.anchorNode && host.contains(selection.anchorNode)) selection.removeAllRanges();
    const focused = root.activeElement; if (focused instanceof HTMLElement && host.contains(focused) && focused.isContentEditable) focused.blur();
    gfx.selection.set({ elements: [callout.note.id], editing: false }); options.beforeEdit();
    callout.note.stash("xywh"); callout.leader.stash("target"); callout.leader.stash("walkthruCalloutKnee");
    gesture = { callout, handle, pointerId: event.pointerId, start, original, current: original, capture, changed: false, valid: true };
    try { capture?.setPointerCapture(event.pointerId); } catch { /* Synthetic pointers do not own capture. */ }
    return true;
  };
  const update = (event: PointerEvent) => {
    const current = gesture; if (!current || current.pointerId !== event.pointerId) return;
    if (!options.canEdit() || gfx.doc.readonly || !current.callout.leader.isConnected || !gfx.doc.hasBlock(current.callout.note.id)) { cancel(); return; }
    const point = pointer(event), dx = point[0] - current.start[0], dy = point[1] - current.start[1];
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    current.changed = Math.abs(dx) + Math.abs(dy) > 1e-8;
    current.current = notesCalloutDrag(current.original, current.handle, dx, dy); current.valid = notesCalloutValid(current.current, notesViewportOrigin(gfx.viewport), radius());
    current.callout.note.xywh = new Bound(...current.current.box).serialize(); current.callout.leader.target = { position: [...current.current.tip] }; current.callout.leader.walkthruCalloutKnee = [...current.current.knee];
    refreshNotesCallout(current.callout.leader, current.callout.note); render();
  };
  for (const [handle, button] of buttons) {
    button.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0 || gfx.keyboard.spaceKey$.peek()) return;
      const callout = editableCallout(); if (!callout) return;
      const start = pointer(event), rect = button.getBoundingClientRect();
      const outside = Math.hypot(event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2) > Math.min(rect.width, rect.height) / 2;
      // Chromium may adjust a touch target to a nearby button even when its
      // actual coordinates are on the leader outside the button's hit circle.
      const leaderTouch = event.pointerType === "touch" && outside && hit(start)?.id === callout.leader.id;
      event.preventDefault(); event.stopPropagation(); begin(callout, event.ctrlKey || event.metaKey || leaderTouch ? "whole" : handle, event, start, button);
    });
    button.addEventListener("lostpointercapture", event => cancel(event.pointerId)); button.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); });
  }
  const stops = [
    gfx.std.event.add("dragStart", context => {
      const event = context.get("pointerState"), name = gfx.tool.currentToolName$.peek();
      if (!options.canEdit() || gfx.doc.readonly || !["default", "pan", "walkthru-place"].includes(name) || event.button !== 0 || !event.raw.isPrimary || gfx.keyboard.spaceKey$.peek() || gfx.std.get(InteractivityIdentifier).activeInteraction$.peek()) return;
      if (!event.keys.cmd && gfx.selection.editing && event.raw.composedPath().some(target => target instanceof Element && !!target.closest(editable))) return;
      // The native dragStart delivers the original down state, whose .start
      // contains -Infinity sentinels. Its raw down coordinates are the origin.
      const start = pointer(event.raw), model = hit(start), callout = notesCalloutFor(gfx, model);
      if (!callout) return;
      const handle = event.keys.cmd || isNotesCalloutLeader(model) ? "whole" : "box";
      if (begin(callout, handle, event.raw, start)) { update(event.raw); return true; }
    }),
    gfx.std.event.add("dragMove", context => { const event = context.get("pointerState"); if (gesture?.pointerId === event.raw.pointerId) { update(event.raw); return true; } }),
    gfx.std.event.add("dragEnd", context => { const event = context.get("pointerState"); if (gesture?.pointerId === event.raw.pointerId) { update(event.raw); finish(event.raw.type !== "pointercancel", event.raw.pointerId); return true; } }),
    gfx.std.event.add("click", context => {
      const event = context.get("pointerState"); if (!options.canEdit() || gfx.doc.readonly || !["default", "pan"].includes(gfx.tool.currentToolName$.peek()) || event.button !== 0) return;
      const model = hit(pointer(event.raw));
      const callout = isNotesCalloutLeader(model) && notesCalloutFor(gfx, model);
      if (callout) { handledClicks.add(event.raw); gfx.selection.set({ elements: [callout.note.id], editing: false }); }
    }),
    gfx.std.event.add("doubleClick", context => {
      const event = context.get("pointerState"), model = hit(pointer(event.raw));
      const callout = isNotesCalloutLeader(model) && notesCalloutFor(gfx, model);
      if (callout && options.canEdit() && !gfx.doc.readonly) { handledClicks.add(event.raw); gfx.selection.set({ elements: [callout.note.id], editing: true }); }
    }),
  ];
  const move = (event: PointerEvent) => { if (!gesture?.capture || gesture.pointerId !== event.pointerId) return; event.preventDefault(); event.stopPropagation(); update(event); };
  const up = (event: PointerEvent) => { if (!gesture?.capture || gesture.pointerId !== event.pointerId) return; event.preventDefault(); event.stopPropagation(); update(event); finish(true, event.pointerId); };
  const pointerCancel = (event: PointerEvent) => cancel(event.pointerId);
  const extraTouch = (event: PointerEvent) => { if (gesture && event.pointerType === "touch" && event.pointerId !== gesture.pointerId) cancel(); };
  const blur = (event: Event) => { if (event.target === page) cancel(); };
  const key = (event: KeyboardEvent) => {
    if (event.key === "Escape" && gesture) { event.preventDefault(); event.stopPropagation(); cancel(); return; }
    if (!["Delete", "Backspace"].includes(event.key) || !options.canEdit() || gfx.doc.readonly || gfx.selection.editing || event.altKey || event.ctrlKey || event.metaKey) return;
    const owned = event.composedPath().includes(host) || root.activeElement === host;
    if (!owned || event.composedPath().some(target => target instanceof Element && !!target.closest("audio,video,input,textarea,rich-text,[contenteditable='true'],[data-notes-toolbar]"))) return;
    if (!gfx.selection.selectedElements.some(model => notesCalloutFor(gfx, model))) return;
    event.preventDefault(); event.stopImmediatePropagation(); cancel(); options.deleteSelection();
  };
  root.addEventListener("pointermove", move, true); root.addEventListener("pointerup", up, true); root.addEventListener("pointercancel", pointerCancel, true); page?.addEventListener("pointerdown", extraTouch, true); root.addEventListener("keydown", key, true); page?.addEventListener("blur", blur, true);
  const selection = gfx.selection.slots.updated.subscribe(() => { if (gesture && notesSelectedCallout(gfx)?.note.id !== gesture.callout.note.id) cancel(); render(); });
  const blockSelection = gfx.std.selection.slots.changed.subscribe(render), viewport = gfx.viewport.viewportUpdated.subscribe(render), surface = gfx.surface?.elementUpdated.subscribe(render);
  const tool = gfx.tool.currentToolName$.subscribe(() => { cancel(); render(); });

  const views = new Map<string, { view: BlockComponent; observer: MutationObserver; frame?: number; signature: string }>();
  const signature = (note: NoteBlockModel): string => {
    const values: string[] = [], visit = (model: import("@blocksuite/store").BlockModel) => {
      if (model.text) {
        const props = model.props as { type?: unknown; alignment?: unknown };
        values.push(JSON.stringify({ flavour: model.flavour, type: props.type, alignment: props.alignment, text: model.text.toDelta() }));
      }
      model.children.forEach(visit);
    };
    visit(note); return values.join("\n");
  };
  const removeView = (id: string) => { const binding = views.get(id); if (!binding) return; binding.observer.disconnect(); if (binding.frame !== undefined) page?.cancelAnimationFrame(binding.frame); binding.view.removeAttribute("data-notes-callout"); views.delete(id); };
  const addView = (view: BlockComponent) => {
    if (!(view.model instanceof NoteBlockModel)) return;
    const callout = notesCalloutFor(gfx, view.model); if (!callout) { removeView(view.model.id); view.removeAttribute("data-notes-callout"); return; }
    if (views.get(view.model.id)?.view === view) return;
    removeView(view.model.id); view.setAttribute("data-notes-callout", "");
    const note = view.model;
    const binding = { view, signature: signature(note), frame: undefined as number | undefined, observer: new MutationObserver(() => {
      const next = signature(note); if (next === binding.signature) return; binding.signature = next;
      if (!options.canEdit() || gfx.doc.readonly || !options.hasContentEdit() || !gfx.selection.editing || !gfx.selection.has(note.id) || gesture || !page) return;
      if (binding.frame !== undefined) page.cancelAnimationFrame(binding.frame);
      binding.frame = page.requestAnimationFrame(() => {
        binding.frame = undefined;
        if (!options.canEdit() || gfx.doc.readonly || !gfx.doc.hasBlock(note.id) || gesture) return;
        const content = view.querySelector<HTMLElement>(".edgeless-note-page-content"), current = notesCalloutGeometry(callout); if (!content || !current) return;
        const proposed = notesCalloutTextGrowth(current, content.scrollHeight + 4, notesViewportOrigin(gfx.viewport));
        if (proposed.box[3] <= current.box[3] || proposed.box.every((value, index) => value === current.box[index])) return;
        // Layout follows a real text edit in the same native history capture.
        gfx.doc.updateBlock(note, { xywh: JSON.stringify(proposed.box) }); refreshNotesCallout(callout.leader, note); render();
      });
    }) };
    view.style.setProperty("--notes-callout-border-color", typeof callout.leader.stroke === "string" ? callout.leader.stroke : "#d8eee0");
    binding.observer.observe(view, { subtree: true, childList: true, characterData: true, attributes: true }); views.set(note.id, binding);
  };
  const updateViews = () => gfx.std.view.views.forEach(addView);
  const viewUpdates = gfx.std.view.viewUpdated.subscribe(update => { if (update.type === "block") { if (update.method === "add") addView(update.view); else removeView(update.view.model.id); } else if (update.type === "widget") render(); });
  const additions = gfx.surface?.elementAdded.subscribe(updateViews), removals = gfx.surface?.elementRemoved.subscribe(updateViews);
  updateViews(); render();
  return () => {
    cancel(); disposed = true; clickGate = undefined; chrome(false); layer.remove(); stops.forEach(stop => stop()); selection.unsubscribe(); blockSelection.unsubscribe(); viewport.unsubscribe(); surface?.unsubscribe(); additions?.unsubscribe(); removals?.unsubscribe(); viewUpdates.unsubscribe(); tool();
    for (const id of [...views.keys()]) removeView(id);
    root.removeEventListener("pointermove", move, true); root.removeEventListener("pointerup", up, true); root.removeEventListener("pointercancel", pointerCancel, true); page?.removeEventListener("pointerdown", extraTouch, true); root.removeEventListener("keydown", key, true); page?.removeEventListener("blur", blur, true);
    if (cancellations.get(gfx) === cancel) cancellations.delete(gfx);
  };
}
