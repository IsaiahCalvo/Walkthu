/**
 * Survey's tool glyphs (public/survey-icons/tools), carried in the app's own
 * code. Loaded one by one from the server, a tool group first opened with no
 * signal showed blank buttons, and they stayed blank (phone check W26).
 */
const files = import.meta.glob<string>("../../../public/survey-icons/tools/*.svg", {
  query: "?raw",
  import: "default",
  eager: true,
});

const masks = new Map(
  Object.entries(files).map(([path, svg]) => [
    path.slice(path.lastIndexOf("/") + 1),
    `url("data:image/svg+xml,${encodeURIComponent(svg)}") center / contain no-repeat`,
  ]),
);

/** The CSS mask for one glyph, by its path under /survey-icons/tools. */
export function toolIconMask(src: string): string {
  return masks.get(src.slice(src.lastIndexOf("/") + 1)) ?? `url('${src}') center / contain no-repeat`;
}
