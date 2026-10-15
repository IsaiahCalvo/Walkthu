import { BaseTool } from "@blocksuite/std/gfx";
import type { PointerEventState } from "@blocksuite/std";

type PlacementOptions = { place: (x: number, y: number) => void };

/** Creation waits for an actual canvas point; arming a tool never changes data. */
export class NotesPlacementTool extends BaseTool<PlacementOptions> {
  static override toolName = "walkthru-place";
  override activate() { this.gfx.cursor$.value = "crosshair"; }
  override deactivate() { this.gfx.cursor$.value = "default"; }
  override click(event: PointerEventState) {
    if (this.doc.readonly || event.button !== 0) return;
    const [x, y] = this.gfx.viewport.toModelCoord(event.x, event.y);
    this.activatedOption.place(x, y);
  }
}
