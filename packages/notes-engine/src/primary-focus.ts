import type { Viewport } from "@blocksuite/std/gfx";

/** Reveal the primary writing area without fitting or changing its zoom. */
export function revealNotesPrimaryText(viewport:Viewport,bounds:[number,number,number,number]) {
  const width=viewport.width,height=viewport.height,scale=viewport.zoom*viewport.viewScale;
  if(width<=0 || height<=0 || !Number.isFinite(scale) || scale<=0 || !bounds.every(Number.isFinite))return;
  const padding=Math.min(24,width/4,height/4);
  const [x,y]=viewport.toViewCoord(bounds[0],bounds[1]);
  // A long note can exceed the viewport. Reveal its first writing area at the
  // existing zoom rather than shrinking all content to fit the entire note.
  const w=Math.min(Math.max(0,bounds[2])*scale,width-2*padding);
  const h=Math.min(Math.max(0,bounds[3])*scale,height-2*padding);
  const dx=x<0 ? x-padding : x+w>width ? x+w-width+padding : 0;
  const dy=y<0 ? y-padding : y+h>height ? y+h-height+padding : 0;
  if(dx || dy)viewport.setCenter(viewport.centerX+dx/scale,viewport.centerY+dy/scale);
}
