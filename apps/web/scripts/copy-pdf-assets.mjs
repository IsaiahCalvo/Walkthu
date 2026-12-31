import { cpSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const pdfjsRoot = dirname(require.resolve("pdfjs-dist-v5/package.json"));
const publicDir = fileURLToPath(new URL("../public/", import.meta.url));

for (const name of ["cmaps", "standard_fonts", "wasm"]) {
  const destination = join(publicDir, name);
  mkdirSync(destination, { recursive: true });
  cpSync(join(pdfjsRoot, name), destination, { recursive: true });
}
