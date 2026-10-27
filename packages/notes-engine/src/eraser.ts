import { BaseTool, type GfxController, type GfxModel } from "@blocksuite/std/gfx";
import type { PointerEventState } from "@blocksuite/std";
import type { BlockModel } from "@blocksuite/store";
import { inkPolygons, storeInkPolygons, type NotesBrushElementModel, type NotesHighlighterElementModel } from "./ink-model";
import { subtractInk } from "./ink-geometry";
import { sweptNotesElementHit } from "./eraser-hit-test";
import { notesCalloutFor } from "./callout-model";
import { createEraserTrail } from "@walkthrough/shared";
import { beginInkErasePreview, endInkErasePreview } from "./ink-preview";

type Point = number[];
type Ink = NotesBrushElementModel | NotesHighlighterElementModel;
type EraserOptions = { mode: "partial" | "whole"; size: number };
type InkPreview = { model: Ink; original: Ink["walkthruInk"] };
const tools = new WeakMap<GfxController, NotesEraserTool>();
export function finishNotesErasing(gfx: GfxController) { tools.get(gfx)?.finish(); }
function localPoint(model: Ink, point: Point): Point {
  const angle = -model.rotate * Math.PI / 180, cx=model.x+model.w/2, cy=model.y+model.h/2;
  const dx=point[0]-cx,dy=point[1]-cy;
  return [dx*Math.cos(angle)-dy*Math.sin(angle)+model.w/2,dx*Math.sin(angle)+dy*Math.cos(angle)+model.h/2];
}
/** Preview remains local until release, so one sweep is one undo/save operation. */
export class NotesEraserTool extends BaseTool<EraserOptions> {
  static override toolName = "walkthru-eraser";
  private previous: Point | null = null;
  private down: Point | null = null;
  private dragged=false;
  private config: EraserOptions | null = null;
  private inks = new Map<string,InkPreview>();
  private removed = new Map<string,{model:GfxModel;restore:()=>void}>();
  private ring: HTMLDivElement | null = null;
  private last: Point | null = null;
  private stopViewport: (()=>void) | null = null;
  private trail: ReturnType<typeof createEraserTrail> | null = null;
  private readonly space = (event:KeyboardEvent) => {if(this.active && (event.code === "Space" || ((event.metaKey || event.ctrlKey) && ["z","y"].includes(event.key.toLowerCase()))))this.finish();};
  override activate() {
    tools.set(this.gfx,this);this.gfx.cursor$.value="none";
    if(this.std.host.ownerDocument.defaultView)this.trail=createEraserTrail(this.std.host);
    let zoom=this.gfx.viewport.zoom;const subscription=this.gfx.viewport.viewportUpdated.subscribe(()=>{if(zoom!==this.gfx.viewport.zoom){zoom=this.gfx.viewport.zoom;this.finish();}this.cursor();});
    this.stopViewport=()=>subscription.unsubscribe();this.std.host.ownerDocument.addEventListener("keydown",this.space,true);
  }
  override deactivate() { this.stopViewport?.();this.stopViewport=null;this.std.host.ownerDocument.removeEventListener("keydown",this.space,true);this.finish();this.ring?.remove();this.ring=null;this.gfx.cursor$.value="default"; }
  override unmounted() { this.deactivate();tools.delete(this.gfx); }
  override pointerDown(e: PointerEventState) {
    if(e.button!==0 || this.doc.readonly || e.raw.isPrimary===false)return;
    this.finish();this.dragged=false;this.config={...this.activatedOption};this.down=this.gfx.viewport.toModelCoord(e.x,e.y);
    this.last=[e.x,e.y];this.cursor();this.trail?.append(e.raw.clientX,e.raw.clientY);
    this.gfx.selection.set({elements:[],editing:false});this.std.selection.clear();
  }
  override pointerMove(e: PointerEventState) { this.last=[e.x,e.y];this.cursor(); }
  override pointerOut() { if(this.ring)this.ring.style.display="none"; }
  private cursor() {
    if(!this.last || !this.active)return;
    const host=this.std.host;
    if(!this.ring){this.ring=host.ownerDocument.createElement("div");this.ring.dataset.notesEraserCursor="true";this.ring.setAttribute("aria-hidden","true");this.ring.style.cssText="position:absolute;pointer-events:none;z-index:15;box-sizing:border-box;border:1px solid #fff;border-radius:50%;box-shadow:0 0 0 1px #222;transform:translate(-50%,-50%);";host.append(this.ring);}
    const diameter=(this.config??this.activatedOption).size*this.gfx.viewport.zoom;
    Object.assign(this.ring.style,{display:"block",left:`${this.last[0]/this.gfx.viewport.viewScale}px`,top:`${this.last[1]/this.gfx.viewport.viewScale}px`,width:`${diameter}px`,height:`${diameter}px`});
  }
  override dragStart(e: PointerEventState) {
    if(e.button!==0 || this.doc.readonly || e.raw.isPrimary===false)return;
    this.dragged=true;this.config??={...this.activatedOption};this.previous=this.down??this.gfx.viewport.toModelCoord(e.x,e.y);
    this.trail?.append(e.raw.clientX,e.raw.clientY);
    const next=this.gfx.viewport.toModelCoord(e.x,e.y);this.erase(this.previous,next);this.previous=next;
  }
  override dragMove(e: PointerEventState) {
    if(!this.previous)return;
    this.last=[e.x,e.y];this.cursor();this.trail?.append(e.raw.clientX,e.raw.clientY);
    if(this.doc.readonly){this.finish();return;}
    const samples=e.raw.getCoalescedEvents?.() ?? [];
    const rect=this.std.host.getBoundingClientRect();
    for(const sample of samples){const next=this.gfx.viewport.toModelCoord(sample.clientX-rect.left,sample.clientY-rect.top);this.erase(this.previous!,next);this.previous=next;}
    const next=this.gfx.viewport.toModelCoord(e.x,e.y);this.erase(this.previous!,next);this.previous=next;
  }
  override dragEnd(e: PointerEventState) {
    if(this.previous && !this.doc.readonly)this.erase(this.previous,this.gfx.viewport.toModelCoord(e.x,e.y));
    this.finish();
  }
  override click(e: PointerEventState) {
    if(this.dragged){this.dragged=false;return;}
    if(e.button!==0 || this.doc.readonly || e.raw.isPrimary===false)return;
    this.config??={...this.activatedOption};const point=this.gfx.viewport.toModelCoord(e.x,e.y);this.erase(point,point);this.finish();
  }
  /** Ordinary interruptions retain the preview; revoked access restores it. */
  finish() {
    this.trail?.clear();
    const editable=!this.doc.readonly;
    const inks=[...this.inks.values()],removed=[...this.removed.values()];
    this.inks.clear();this.removed.clear();this.previous=null;this.down=null;this.config=null;
    this.doc.captureSync();
    this.doc.transact(()=>{
      for(const {model,original} of inks){
        endInkErasePreview(model);
        if(!editable || model.isLocked() || removed.some(value=>value.model.id===model.id))model.walkthruInk=original;
        model.pop("walkthruInk");
      }
      for(const {model,restore} of removed){restore();if(!editable || model.isLocked())continue;
        const callout=notesCalloutFor(this.gfx,model);
        if(callout && (callout.note.isLocked()||callout.leader.isLocked()))continue;
        if("flavour" in model){if(this.doc.hasBlock(model.id))this.doc.deleteBlock(model as BlockModel);}
        else this.gfx.surface?.deleteElement(model.id);
      }
    });
    this.doc.captureSync();this.cursor();
  }
  private remove(model:GfxModel) {
    if(this.removed.has(model.id)||model.isLocked())return;
    const callout=notesCalloutFor(this.gfx,model);
    if(callout && (callout.note.isLocked() || callout.leader.isLocked()))return;
    const queue=(item:GfxModel)=>{
      if(this.removed.has(item.id))return;
      if("flavour" in item){const view=this.std.view.getBlock(item.id);if(!view)return;const before=view.style.opacity;view.style.opacity=String(Number(before || 1)*.3);this.removed.set(item.id,{model:item,restore:()=>{view.style.opacity=before;}});}
      else {const opacity=item.opacity ?? 1;item.stash?.("opacity");item.opacity=opacity*.3;this.removed.set(item.id,{model:item,restore:()=>{item.opacity=opacity;item.pop?.("opacity");}});}
    };
    if(callout){queue(callout.note);queue(callout.leader);}else queue(model);
  }
  private erase(from: Point,to: Point) {
    const surface=this.gfx.surface;if(!surface || this.doc.readonly)return;
    const config=this.config??this.activatedOption,radius=Math.max(.5,config.size/2);
    for(const element of surface.elementModels){
      if(element.isLocked() || this.removed.has(element.id) || !element.display)continue;
      if(element.type==="brush" || element.type==="highlighter"){
        const model=element as Ink;
        const a=localPoint(model,from),b=localPoint(model,to);
        if(Math.max(a[0],b[0])+radius<0 || Math.min(a[0],b[0])-radius>model.w || Math.max(a[1],b[1])+radius<0 || Math.min(a[1],b[1])-radius>model.h)continue;
        const polygons=inkPolygons(model);if(!polygons)continue;
        const result=subtractInk(polygons,a,b,radius);if(result===null)continue;
        if(config.mode==="whole" || !result.length){
          const preview=this.inks.get(model.id);
          if(preview){model.walkthruInk=preview.original;endInkErasePreview(model);}
          this.remove(model);continue;
        }
        if(!this.inks.has(model.id)){beginInkErasePreview(model);this.inks.set(model.id,{model,original:model.walkthruInk});model.stash("walkthruInk");}
        storeInkPolygons(model,result);
      }else if(sweptNotesElementHit(element,from,to,radius))this.remove(element);
    }
    // Native writing and media are block views rather than surface primitives.
    // Text erases only its rendered lines, not a note's empty writing area.
    const host=this.std.host,rect=host.getBoundingClientRect();
    const hitRect=(r:DOMRect)=>{
      const a=this.gfx.viewport.toModelCoord(r.left-rect.left,r.top-rect.top),b=this.gfx.viewport.toModelCoord(r.right-rect.left,r.bottom-rect.top);
      return sweptNotesElementHit({type:"shape",shapeType:"rect",x:a[0],y:a[1],w:b[0]-a[0],h:b[1]-a[1],rotate:0,filled:true,strokeWidth:0},from,to,radius);
    };
    for(const flavour of ["affine:note","affine:edgeless-text","affine:image","affine:attachment"]){
      for(const block of this.doc.getModelsByFlavour(flavour)){
        const model=block as unknown as GfxModel;if(model.isLocked() || this.removed.has(model.id))continue;
        const view=this.std.view.getBlock(model.id);if(!view)continue;
        const callout=notesCalloutFor(this.gfx,model);
        let hit=false;
        if(flavour==="affine:image"||flavour==="affine:attachment")hit=hitRect(view.getBoundingClientRect());
        else {
          const nodes=view.querySelectorAll("[contenteditable=true]");
          for(const node of nodes){const range=host.ownerDocument.createRange();range.selectNodeContents(node);for(const r of range.getClientRects())if(r.width>0 && hitRect(r)){hit=true;break;}if(hit)break;}
          if(!hit && callout){const box=JSON.parse(callout.note.xywh);hit=sweptNotesElementHit({type:"shape",shapeType:"rect",x:box[0],y:box[1],w:box[2],h:box[3],rotate:0,filled:false,strokeWidth:callout.leader.strokeWidth},from,to,radius);}
          if(!hit)for(const table of view.querySelectorAll("affine-table"))if(hitRect(table.getBoundingClientRect())){hit=true;break;}
        }
        if(hit)this.remove(model);
      }
    }
  }
}
