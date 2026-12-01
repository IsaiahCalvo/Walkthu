// Runs a bench file with the web app's import names working outside Next:
//   node scripts/ai-bench/launch.mjs scripts/ai-bench/run.ts [args]
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("../../", import.meta.url));
const jiti = createJiti(import.meta.url, {
  alias: {
    "server-only": resolve(root, "scripts/ai-bench/server-only-stub.mjs"),
    "@walkthrough/shared": resolve(root, "packages/shared/src/index.ts"),
    "@/": resolve(root, "apps/web/src") + "/",
  },
});
const [target, ...rest] = process.argv.slice(2);
process.argv = [process.argv[0], target, ...rest];
await jiti.import(resolve(process.cwd(), target));
