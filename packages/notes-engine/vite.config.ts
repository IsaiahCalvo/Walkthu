import { defineConfig, transformWithEsbuild } from "vite";
import { vanillaExtractPlugin } from "@vanilla-extract/vite-plugin";
import { thirdPartyNotices } from "./build/third-party-notices";

export default defineConfig({
  base: "/notes-engine/",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  plugins: [{
    name: "blocksuite-published-decorators",
    enforce: "pre",
    async transform(code, id) {
      // App-owned native model fields use the same standard decorators as the
      // pinned library. Lower both before Rollup parses auto-accessors.
      if ((id.includes("/node_modules/@blocksuite/") || id.includes("/packages/notes-engine/src/")) && /\.[jt]s$/.test(id)) {
        const result = await transformWithEsbuild(code, id, {
          loader: id.endsWith(".ts") ? "ts" : "js", target: "es2022",
          tsconfigRaw: { compilerOptions: { experimentalDecorators: false, useDefineForClassFields: false } },
        });
        return { code: result.code, map: result.map ? JSON.stringify(result.map) : null };
      }
    },
  }, vanillaExtractPlugin({ unstable_pluginFilter: ({name}) => name === "blocksuite-published-decorators" }),thirdPartyNotices(), {
    name: "compact-native-editor-chunks",
    // Vite preserves whitespace for ES libraries. Compact after its renderer,
    // before Rollup hashes chunks, while preserving names and pure annotations.
    renderChunk: {
      order: "post",
      async handler(code, chunk) {
        const result = await transformWithEsbuild(code, chunk.fileName, {
          loader: "js", target: "es2022", minifyWhitespace: true,
          minifyIdentifiers: false, minifySyntax: false, treeShaking: false,
          legalComments: "eof",
        });
        return { code: result.code, map: null };
      },
    },
  }],
  build: {
    target: "es2022", outDir: "../../apps/web/public/notes-engine", emptyOutDir: true,
    lib: { entry: "src/index.ts", formats: ["es"], fileName: "notes-engine", cssFileName: "notes-engine" },
    rollupOptions: { output: { entryFileNames: "notes-engine.js", chunkFileNames: "chunks/[name]-[hash].js", assetFileNames: "[name][extname]" } },
    chunkSizeWarningLimit: 3000,
  },
});
