// The installed library provides icon data subpaths without per-file declarations.
// Direct imports keep the link picker from traversing the full icon barrel in dev.
declare module "lucide/dist/esm/icons/*.mjs" {
  const nodes: [tag: string, attrs: Record<string, string | number | undefined>][];
  export default nodes;
}
