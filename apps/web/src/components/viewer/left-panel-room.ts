/**
 * How much room the open left panel takes, told by the rail (floor-rail.tsx)
 * to the page engine that runs on under it (survey-engine/engine-side-room.tsx).
 *
 * The rail notes it on the viewer's own root as `data-left-panel-room`, and
 * writes `--left-panel-width` straight on the two boxes that use it. Written on
 * the root as a CSS variable, it reached every element of the viewer, and the
 * browser worked out the style of all of them again each time a panel opened
 * (KAL-1054). globals.css says the variable is not passed down.
 */
const ROOM = "leftPanelRoom";
export const LEFT_PANEL_ROOM_ATTR = "data-left-panel-room";
/** On each box that takes its place from the room. */
const TAKES = "data-takes-left-panel-room";

function write(node: HTMLElement, width: string) {
  if (width) node.style.setProperty("--left-panel-width", width);
  else node.style.removeProperty("--left-panel-width");
}

/** Says how much room the open panel takes: "320px", or "" for none. */
export function setLeftPanelRoom(scope: HTMLElement, width: string) {
  if (width) scope.dataset[ROOM] = width;
  else delete scope.dataset[ROOM];
  scope.querySelectorAll<HTMLElement>(`[${TAKES}]`).forEach((node) => write(node, width));
}

/** These boxes take the room, now and each time it changes. Returns the stop. */
export function takeLeftPanelRoom(scope: HTMLElement | null, nodes: HTMLElement[]) {
  nodes.forEach((node) => {
    node.setAttribute(TAKES, "");
    write(node, scope?.dataset[ROOM] ?? "");
  });
  return () => nodes.forEach((node) => node.removeAttribute(TAKES));
}
