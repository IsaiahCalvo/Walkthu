import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const directory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const modules = path.resolve(directory, "../../node_modules/@blocksuite");
const paths = {};
// Packages export raw TS for bundlers. Check against their matching published
// declaration contracts rather than rechecking third-party implementation.
for (const name of fs.readdirSync(modules)) {
  const location = path.join(modules, name);
  const manifest = JSON.parse(fs.readFileSync(path.join(location, "package.json"), "utf8"));
  for (const [key, entry] of Object.entries(manifest.exports ?? {})) {
    const source = typeof entry === "string" ? entry : entry.types ?? entry.default;
    if (typeof source !== "string" || !source.startsWith("./src/") || !source.endsWith(".ts")) continue;
    const declaration = path.join(location, source.replace("./src/", "./dist/").replace(/\.ts$/, ".d.ts"));
    if (fs.existsSync(declaration)) paths[`@blocksuite/${name}${key === "." ? "" : key.slice(1)}`] = [declaration];
  }
}
const config = ts.readConfigFile(path.join(directory, "tsconfig.json"), ts.sys.readFile);
if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, "\n"));
config.config.include = ["src/**/*.ts"];
config.config.compilerOptions.paths = paths;
config.config.compilerOptions.lib = ["ES2024", "DOM", "DOM.Iterable", "ESNext.Iterator"];
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, directory);
const program = ts.createProgram(parsed.fileNames, parsed.options);
const errors = ts.getPreEmitDiagnostics(program);
if (errors.length) {
  process.stderr.write(ts.formatDiagnosticsWithColorAndContext(errors, { getCurrentDirectory:()=>directory, getCanonicalFileName:v=>v, getNewLine:()=>"\n" }));
  process.exitCode = 1;
} else process.stdout.write("Notes engine public-contract typecheck passed.\n");
