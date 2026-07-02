// Single source of truth for the look of every selection/transform handle.
// Ported from Survey's handleStyle.js: white centre with a blue ring, one
// radius constant so every handle stays the same size app-wide.

export const HANDLE_FILL = "#ffffff";

// Ring colour — Drawboard-style selection blue.
export const HANDLE_RING = "#4a90e2";

// Ring thickness for SVG handles (px). Call sites multiply by the dampened
// inverse scale so the ring stays visually constant across zoom.
export const HANDLE_RING_WIDTH = 1.5;

// Base radius for every primary draggable handle. SVG call sites multiply by
// sqrt(inverseScale) so on-screen size stays constant on zoom.
export const HANDLE_RADIUS = 5.5;
