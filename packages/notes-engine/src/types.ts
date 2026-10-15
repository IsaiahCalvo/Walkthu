export type NotesMode = "document" | "canvas";
export type NotesTool = "select" | "pan" | "text" | "table" | "shapes" | "draw";
export type NotesSubTool =
  | "inline" | "text-box" | "callout" | "body" | "title" | "lists"
  | "bullet" | "number" | "check"
  | "rectangle" | "ellipse" | "polygon" | "polyline" | "line" | "arrow"
  | "pen" | "highlighter" | "eraser";
export type NotesSelectionKind = "none" | "text" | "note" | "list" | "table" | "shape" | "ink" | "multiple";
export type NotesAlignment = "left" | "center" | "right";

export interface NotesStyle {
  color: string;
  width: number;
  opacity: number;
  fillColor: string;
  fillOpacity: number;
  lineStyle: "solid" | "dash" | "dot";
  arrowhead: "none" | "solid" | "open";
  arrowEnds: "end" | "both" | "none";
  eraserMode: "partial" | "whole";
  eraserSize: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  /** Omitted by older hosts; native paragraphs default to left alignment. */
  alignment?: NotesAlignment;
}

export type NotesCommand =
  | "insert-body" | "insert-title" | "insert-text-box" | "insert-inline" | "insert-callout"
  | "edit-text"
  | "list-bullet" | "list-number" | "list-check"
  | "bold" | "italic" | "underline" | "strike"
  | "align-left" | "align-center" | "align-right"
  | "table-insert" | "table-row-above" | "table-row-below"
  | "table-column-left" | "table-column-right" | "table-delete-row"
  | "table-delete-column" | "table-delete" | "table-merge" | "table-split"
  | "table-column-width"
  | "delete-selection";

export interface NotesCommandArgs {
  rows?: number;
  columns?: number;
  index?: number;
  text?: string;
  width?: number;
}

export interface NotesCapabilities {
  tools: Partial<Record<NotesSubTool | NotesTool, boolean>>;
  commands: Partial<Record<NotesCommand, boolean>>;
  styles?: Partial<Record<keyof NotesStyle, boolean>>;
  partialErase: boolean;
  media: boolean;
}

export interface NotesEngineState {
  mode: NotesMode;
  tool: NotesTool;
  subTool: NotesSubTool | null;
  selectionKind: NotesSelectionKind;
  textKind?: "body" | "title" | "bullet" | "number" | "check" | "inline" | "text-box" | "callout";
  /** Settings for a selected object, independent of the active creation tool. */
  contextTool?: "text" | "table" | "shapes" | "draw";
  selectedSubTool?: NotesSubTool | null;
  tableColumnWidth?: number;
  /** Native edits waiting to be emitted to the host's save queue. */
  pendingNativeChanges?: boolean;
  canUndo: boolean;
  canRedo: boolean;
  zoom: number;
  style: NotesStyle;
  capabilities: NotesCapabilities;
  readOnly: boolean;
}

export interface NotesEngineOptions {
  host: HTMLElement;
  id: string;
  /** Serialized versioned Notes envelope, supported legacy Tiptap JSON, or empty. */
  content?: string | null;
  mode?: NotesMode;
  readOnly?: boolean;
  onChange?: (content: string) => void;
  onState?: (state: NotesEngineState) => void;
  onError?: (error: Error) => void;
  /** Resolves only authorized, stable walkthrough media references. */
  loadMedia?: (sourceId: string, signal: AbortSignal) => Promise<Blob | null>;
}

export interface NotesMediaReference {
  sourceId: string;
  name: string;
  type: string;
  size: number;
  width?: number;
  height?: number;
}

export interface NotesEngineSession {
  /** Inserts an already uploaded and authorized image, video or audio asset. */
  insertMedia?(reference: NotesMediaReference, blob?: Blob): boolean;
  flush?(): void;
  setMode(mode: NotesMode): Promise<void>;
  /** Suspends input while retaining the document and viewport when its rail hides. */
  setActive?(active: boolean): void;
  setTool(tool: NotesTool, subTool?: NotesSubTool): void;
  /** Returns false for an unavailable command or invalid current selection. */
  execute(command: NotesCommand, args?: NotesCommandArgs): boolean;
  setStyle(patch: Partial<NotesStyle>): void;
  zoomTo(zoom: number): void;
  fit(): void;
  /** Returns to the top-left sheet origin without changing document content. */
  home?(): void;
  undo(): void;
  redo(): void;
  focus(): void;
  getContent(): string;
  applyContent(content: string): Promise<void>;
  getState(): NotesEngineState;
  dispose(): void;
}

export interface NotesEngineFactory {
  create(options: NotesEngineOptions): Promise<NotesEngineSession>;
  /** Refuses legacy nodes/attributes whose lossless import is unsupported. */
  canImportLegacy(content: string): boolean;
}

declare global {
  interface Window {
    WalkthruNotesEngine?: NotesEngineFactory;
  }
}
