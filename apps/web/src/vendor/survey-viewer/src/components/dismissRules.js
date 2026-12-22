// Walkthru's own file (a shim). Survey's dismiss rules keep ONE list of open
// popovers, and the copy that loads last answers every press and Escape. The
// page engine and Walkthru's popovers must therefore share one copy: a second
// one here had an empty list and took over, so Escape and a press on the bare
// page did nothing for an open popover.
export * from '../../../survey-color/components/dismissRules.js';
