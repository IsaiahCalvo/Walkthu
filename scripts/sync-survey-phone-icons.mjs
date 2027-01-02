// Run from Walkthru: node scripts/sync-survey-phone-icons.mjs ../Survey [--check]
// Render Survey's current icon registry at build time, including its mask assets.
// The phone ships ordinary native paths with no XML parser or sibling dependency.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { renderToStaticMarkup } from "react-dom/server";

const names = {
  pan: "pan", select: "selectGroup", draw: "drawGroup", shapes: "shapes", text: "textGroup",
  measureLength: "measureLength", measureScale: "measureScale", measurePolylength: "measurePolylength",
  measureAngle: "measureAngle", measureArea: "measureArea", measurePerimeter: "measurePerimeter", counter: "counter",
  measure: "tapeMeasure", node: "record-node", more: "more", moreHorizontal: "moreHorizontal",
  back: "chevronLeft", previous: "chevronLeft", next: "chevronRight", down: "chevronDown",
  undo: "undo", redo: "redo", pages: "pages", search: "search", bookmarks: "bookmark",
  notes: "note", media: "image", audio: "mic", summary: "document", nodes: "annotations", annotations: "annotations",
  sync: "rotate", category: "tag", close: "close", plus: "plus", share: "share", history: "history",
  check: "check", camera: "camera", spaces: "spaces", insert: "insertGroup",
  pen: "pen", highlighter: "highlighter", rectangle: "rect", ellipse: "ellipse", cloud: "shapeCloud",
  polygon: "polygon", polyline: "polyline", line: "line", arrow: "arrow", callout: "callout",
  eraser: "eraser", textBox: "textBox",
  // The eraser strip's Full | Partial switch (Survey's eraser-look).
  eraserFull: "eraserModeFull", eraserPartial: "eraserModePartial",
  // Home (KAL-907 round 5): Survey's Home glyphs on the phone's Home.
  menu: "menu", filter: "filter", tag: "tag", archive: "clock", settings: "settings", info: "infoCircle",
  signOut: "signout", download: "download", trash: "trash", duplicate: "duplicate", moveTo: "moveTo",
  copy: "copy", paste: "paste", edit: "edit", folder: "folder", template: "template", document: "document",
  listChecks: "listChecks", done: "editListDone", lock: "lock", users: "users",
  // The View card (KAL-949): the zoom steps and the Fit row's pictures.
  minus: "minus", fitPage: "fitPage", fitWidth: "fitWidth", fitHeight: "fitHeight",
  // The Select strip's Box / Lasso / Text switch (KAL-962), as Survey draws it.
  selectBox: "selectCursor", selectLasso: "lassoSelect", selectText: "textSelect",
  // More's "Annotate with" rows, as Survey's pencilMode.js draws them.
  touchDraw: "touchDraw", pencilOnly: "pencilOnly",
  // Sign in with a passkey (KAL-1086).
  passkey: "passkey",
  // Settings' sections (KAL-1088).
  account: "account", shieldCheck: "shieldCheck", bell: "bell", creditCard: "creditCard", plug: "plug", company: "company", help: "help",
};

const survey = resolve(process.argv[2] || "../Survey", "src/Icons.jsx");
const bundle = await build({
  entryPoints: [survey], bundle: true, write: false, format: "esm", jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' }, loader: { ".svg": "dataurl" },
});
const { default: icon } = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].contents).toString("base64"));
const nodeTool = await readFile(new URL("../apps/web/src/components/ui/node-tool-icon.tsx", import.meta.url), "utf8");
const node = nodeTool.match(/<svg[\s\S]*?<\/svg>/)?.[0].replace(" className={className}", "");
if (!node) throw new Error("Walkthru's Node tool has changed");

async function source(name) {
  if (name === "record-node") return node.replaceAll("strokeWidth", "stroke-width");
  const element = icon({ name, color: "currentColor" });
  if (!element) throw new Error("Missing Survey icon " + name);
  if (element.type === "svg") return renderToStaticMarkup(element);
  const url = element.props.style.maskImage.match(/^url\("(data:[\s\S]*)"\)$/)?.[1];
  if (!url) throw new Error("Unsupported Survey icon " + name);
  return (await fetch(url)).text();
}

const tags = new Set();
function render(element, indent = "") {
  const root = element.tagName === "svg";
  const tag = root ? "Svg" : element.tagName[0].toUpperCase() + element.tagName.slice(1);
  tags.add(tag);
  const props = root ? ["width={size}", "height={size}", "accessible={false}"] : [];
  let transform;
  for (const { name, value } of element.attributes) {
    if ((name === "id" && tag !== "Mask") || /^(xmlns|role|aria-|data-|class)/.test(name) || (root && ["width", "height"].includes(name))) continue;
    if (name === "style") {
      // CSS transforms use the icon's centre, while native SVG groups use (0, 0).
      if (value === "transform:rotate(180deg) scaleX(-1)") transform = "translate(0 24) scale(1 -1)";
      if (value === "transform:rotate(270deg)") transform = "rotate(270 12 12)";
      if (!transform) throw new Error("Unsupported SVG style " + value);
      continue;
    }
    const key = name.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    if (key === "strokeWidth") {
      props.push(key + (value === "1.5" ? "={strokeWidth}" : "={strokeWidth * " + value + " / 1.5}"));
    } else if ((key === "stroke" || key === "fill") && value !== "none" && !element.closest("mask")) {
      props.push(key + "={color}");
    } else props.push(key + "=" + JSON.stringify(value));
  }
  const children = [...element.children].filter(child => !["title", "desc"].includes(child.tagName));
  const start = indent + "<" + tag + (props.length ? " " + props.join(" ") : "");
  if (!children.length) return start + " />";
  let body = children.map(child => render(child, indent + (transform ? "    " : "  "))).join("\n");
  if (transform) {
    tags.add("G");
    body = indent + '  <G transform="' + transform + '">\n' + body + "\n" + indent + "  </G>";
  }
  return start + ">\n" + body + "\n" + indent + "</" + tag + ">";
}

let cases = "";
for (const name of new Set(Object.values(names))) {
  const xml = await source(name);
  const root = new JSDOM(xml, { contentType: "image/svg+xml" }).window.document.documentElement;
  for (const [key, value] of Object.entries(names)) if (value === name) cases += '    case "' + key + '":\n';
  cases += "      return (\n" + render(root, "        ") + "\n      );\n";
}
tags.delete("Svg");
const output = `// Generated by scripts/sync-survey-phone-icons.mjs from Survey's Icons.jsx and Walkthru's Node tool.
import Svg, { ${[...tags].sort().join(", ")} } from "react-native-svg";

export type SurveyIconName =
${Object.keys(names).map(name => '  | "' + name + '"').join("\n")};

export function SurveyIcon({ name, size = 17, color = "#d2d1cc", strokeWidth = 1.5 }: {
  name: SurveyIconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  switch (name) {
${cases}  }
}
`;
const target = new URL("../apps/mobile/src/components/SurveyIcon.tsx", import.meta.url);
if (process.argv.includes("--check")) {
  if (await readFile(target, "utf8") !== output) throw new Error("Regenerate SurveyIcon.tsx");
} else await writeFile(target, output);
