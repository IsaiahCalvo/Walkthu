import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Keep source snapshots byte-for-byte while accepting Survey's intentional unused parameters.
  {files:["src/components/viewer/survey/utils/selectModes.js"],rules:{"@typescript-eslint/no-unused-vars":["warn",{argsIgnorePattern:"^_",varsIgnorePattern:"^_",caughtErrorsIgnorePattern:"^_"}]}},
  // These reviewed Survey snapshots retain its DOM animation/selection lifecycle.
  // Host adapters keep the React compiler checks enabled.
  {files:["src/components/viewer/survey/hooks/useLoadoutTransition.js","src/components/viewer/survey/hooks/useResponsiveToolbar.js","src/components/viewer/survey/components/AnnotationSizeControl.jsx","src/components/viewer/survey/components/TextSelectionQuickMenu.jsx","src/components/viewer/survey/components/ToolbarOverflowMenu.jsx"],rules:{"react-hooks/refs":"off","react-hooks/set-state-in-effect":"off"}},
  {files:["src/components/viewer/survey/components/SectionIconButton.jsx"],rules:{"react-hooks/immutability":"off"}},
  {files:["src/components/viewer/survey/utils/loadoutTransition.js"],rules:{"@typescript-eslint/no-unused-expressions":"off"}},
  // Source snapshots use measured DOM layout and intentionally retain their original parameters.
  {files:["src/components/viewer/survey/components/AnchoredPopover.jsx","src/components/viewer/survey/components/PdfToolsDialog.jsx"],rules:{"react-hooks/refs":"off","react-hooks/set-state-in-effect":"off"}},
  {files:["src/components/viewer/survey/components/PdfToolsDialog.jsx"],rules:{"react/no-unescaped-entities":"off","@next/next/no-img-element":"off"}},
  {files:["src/components/viewer/survey/components/Spinner.jsx","src/components/viewer/survey/tools/ops.js","src/components/viewer/survey/utils/draftKeyboardTarget.js","src/components/viewer/survey/utils/inkPathNormalization.js","src/components/viewer/survey/utils/lineRenderHelpers.js","src/components/viewer/survey/utils/pdfAnnotationAppearance.js","src/components/viewer/survey/utils/revisionCloudGeometry.js","src/components/viewer/survey/utils/polyVertices.js","src/components/viewer/survey/vendor/martinezPolygonClipping.js"],rules:{"@typescript-eslint/no-unused-vars":"off"}},
  {files:["src/components/viewer/survey/utils/xfdfExport/xfdfXml.js","src/components/viewer/survey/vendor/martinezPolygonClipping.js"],linterOptions:{reportUnusedDisableDirectives:"off"}},
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Bundled pdfjs-dist worker (Plan 02-01 — minified vendor file, not source).
    "public/**",
  ]),
]);

export default eslintConfig;
