/**
 * With Line or Arrow on, a finger or a pen that presses the end of the picked
 * line draws the NEXT line from there, as in Survey (toolPressRouting.js
 * startsNextLine, #1130). A mouse still moves the end.
 */
export function startsNextLine(tool: string, pointerType: string, grabber: number): boolean {
  return (tool === "shape-line" || tool === "shape-arrow") && (pointerType === "pen" || pointerType === "touch") && grabber < 2;
}

/** The grabber's press as the drawing layer reads its own: the layer takes the pointer and draws. */
export function pressOnLayer<E extends { currentTarget: EventTarget }, L extends EventTarget>(press: E, layer: L): E & { currentTarget: L } {
  return Object.create(press, { currentTarget: { value: layer } });
}
