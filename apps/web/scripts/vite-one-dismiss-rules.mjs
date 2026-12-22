// Survey's page engine (vendor/survey-viewer) carries its own copy of the
// dismiss rules, which Walkthru already has (vendor/survey-color). The module
// owns the window's Escape and press-outside guards and the list of what is
// open, and the copy that loads last takes the guards over: with two, Escape
// closed none of Walkthru's menus once a walk was open. One copy serves both,
// Walkthru's, which also knows its on-page marks.
import path from "node:path";

const toPosix = (file) => file.split(path.sep).join("/");

export function oneDismissRulesPlugin(webRoot) {
  const vendor = `${toPosix(path.join(webRoot, "src/vendor"))}/`;
  return {
    name: "walkthru-one-dismiss-rules",
    enforce: "pre",
    resolveId(source, importer) {
      if (!importer || !/(^|\/)dismissRules(\.js)?$/.test(source)) return null;
      const from = toPosix(importer.split("?")[0]);
      return from.startsWith(`${vendor}survey-viewer/`)
        ? path.join(webRoot, "src/vendor/survey-color/components/dismissRules.js")
        : null;
    },
  };
}
