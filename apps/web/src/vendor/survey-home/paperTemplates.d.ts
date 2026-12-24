// Walkthru's types for Survey's paperTemplates.js (copied byte for byte; see README.md).
export type PaperTemplateId =
  | "blank" | "notebook" | "gregg" | "pitman" | "cornell"
  | "engineering" | "graph-quarter-in" | "graph-eighth-in" | "graph-1cm" | "graph-half-cm" | "graph-1mm" | "isometric" | "hex"
  | "stave" | "tab" | "double-stave";
export type PaperTone = "rule" | "major" | "margin" | "ink";
export type PaperBox = { width: number; height: number };
export type TemplateMark = { kind: "line"; x1: number; y1: number; x2: number; y2: number; tone: PaperTone };
export declare const TEMPLATE_GROUPS: readonly { readonly id: "notes" | "grids" | "music"; readonly label: string }[];
export declare const PAPER_TEMPLATES: readonly { readonly id: PaperTemplateId; readonly group: "notes" | "grids" | "music"; readonly label: string }[];
export declare const NOTEBOOK_PAGES: number;
export declare function isPaperTemplate(id: string): boolean;
export declare function templateLabel(id: string): string;
export declare function templateMarks(id: string, box: PaperBox, metric?: boolean): TemplateMark[];
export declare function templatePreviewPaths(id: string, box: PaperBox, metric?: boolean): Partial<Record<PaperTone, string>>;
