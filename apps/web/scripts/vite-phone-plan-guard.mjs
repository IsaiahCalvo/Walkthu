// The phone plan page (KAL-953 step 2) runs offline inside the phone app with
// no server. Two plugins keep it that way:
//   - phonePlanShimPlugin sends each server call the page's layers make to
//     the page's own stand-in (src/phone-plan/actions/*), which asks native
//     over the bridge instead;
//   - phonePlanGuardPlugin fails the build if anything else that only works
//     with a server gets in: a "use server" module, a Supabase client, the
//     service-role admin client.
import path from "node:path";

const toPosix = (file) => file.split(path.sep).join("/");
const SERVER_DIRECTIVE = /^\s*(?:\/\/[^\n]*\n\s*|\/\*[\s\S]*?\*\/\s*)*["']use server["']\s*;?/;

/** The page's stand-ins, by the module (relative to src, no extension) they replace. */
export const PHONE_PLAN_SHIMS = Object.freeze({
  "app/actions/node-actions": "phone-plan/actions/node-actions.ts",
  "app/actions/annotation-actions": "phone-plan/actions/annotation-actions.ts",
  "app/actions/media-actions": "phone-plan/actions/media-actions.ts",
  "app/actions/account-actions": "phone-plan/actions/account-actions.ts",
  "app/actions/annotation-comment-actions": "phone-plan/actions/annotation-comment-actions.ts",
  "app/actions/annotation-layer-actions": "phone-plan/actions/annotation-layer-actions.ts",
  "app/actions/imported-pdf-annotation-actions": "phone-plan/actions/imported-pdf-annotation-actions.ts",
  "utils/supabase/client": "phone-plan/actions/supabase-client.ts",
  "lib/pdfjs-assets": "phone-plan/actions/pdfjs-assets.ts",
  "vendor/survey-viewer/src/utils/heicPhoto": "phone-plan/actions/no-heic.ts",
});

/** Packages the page leaves out, by name, with the stand-in (relative to src). */
export const PHONE_PLAN_PACKAGE_SHIMS = Object.freeze({
  "react-pdf": "phone-plan/actions/no-react-pdf.ts",
});

/** The stand-in for a resolved file, or null. */
export function phonePlanShimFor(file, srcRoot, shims = PHONE_PLAN_SHIMS) {
  const rel = toPosix(path.relative(srcRoot, file.split("?")[0]));
  if (rel.startsWith("..")) return null;
  const bare = rel.replace(/\.(ts|tsx|js|jsx|mjs)$/, "");
  const shim = shims[bare];
  return shim ? path.join(srcRoot, shim) : null;
}

/** Why a module may not be in the phone plan page, or null when it may. */
export function phonePlanForbidden(id, code, srcRoot) {
  const file = toPosix(id.split("?")[0]);
  const src = `${toPosix(srcRoot)}/`;
  if (/\/node_modules\/@supabase\//.test(file)) return "a Supabase client (the page has no server)";
  if (/\/node_modules\/stripe\//.test(file)) return "Stripe (server only)";
  if (/\/node_modules\/(react-pdf|pdfjs-dist-v5)\//.test(file)) return "react-pdf's pdf.js (the engine brings its own)";
  if (!file.startsWith(src)) return null;
  const rel = file.slice(src.length);
  if (rel.startsWith("utils/supabase/") || rel.startsWith("lib/supabase/") || rel === "lib/supabase-admin.ts") {
    return "a Supabase client (the page has no server)";
  }
  if (rel.startsWith("server/") || rel.startsWith("app/api/")) return "server code";
  if (typeof code === "string" && SERVER_DIRECTIVE.test(code)) return 'a "use server" module';
  return null;
}

export function phonePlanShimPlugin({ srcRoot, shims = PHONE_PLAN_SHIMS, packages = PHONE_PLAN_PACKAGE_SHIMS }) {
  return {
    name: "walkthru-phone-plan-shims",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (!importer || source.startsWith("\0")) return null;
      if (Object.hasOwn(packages, source)) return path.join(srcRoot, packages[source]);
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (!resolved || resolved.external) return null;
      const shim = phonePlanShimFor(resolved.id, srcRoot, shims);
      // A shim never stands in for itself (its own type-only imports).
      if (!shim || toPosix(shim) === toPosix(importer.split("?")[0])) return null;
      return shim;
    },
  };
}

export function phonePlanGuardPlugin({ srcRoot }) {
  return {
    name: "walkthru-phone-plan-guard",
    transform(code, id) {
      const why = phonePlanForbidden(id, code, srcRoot);
      if (why) this.error(`The phone plan page can't include ${why}: ${id}`);
      return null;
    },
  };
}

/**
 * The page's one script as a classic deferred script, not a module: a
 * WebView may refuse a module script from file://, and a classic script
 * still knows its own address (document.currentScript), which the bundle's
 * asset links are resolved from.
 */
export function classicScriptHtml(html) {
  return html
    .replace(/<script type="module" crossorigin src=/g, "<script defer src=")
    .replace(/<script type="module" src=/g, "<script defer src=")
    .replace(/<link rel="stylesheet" crossorigin href=/g, '<link rel="stylesheet" href=');
}

export function phonePlanClassicScriptPlugin() {
  return {
    name: "walkthru-phone-plan-classic-script",
    apply: "build",
    enforce: "post",
    transformIndexHtml: { order: "post", handler: (html) => classicScriptHtml(html) },
  };
}
