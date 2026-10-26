// Window capture listeners run in mount order. Whole-mark commands must leave
// these keys for the selected polygon's point editor, even at its minimum size.
export function polyVertexOwnsDelete(root: ParentNode | null, key: string) {
  return (key === "Delete" || key === "Backspace") && Boolean(
    root?.querySelector('[data-poly-selection] [data-poly-vertex-focused="true"]'),
  );
}
