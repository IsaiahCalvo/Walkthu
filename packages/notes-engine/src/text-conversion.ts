type TextModel = { flavour: string; props: { type?: unknown } };
export type NotesTextConversionKind = "body" | "title" | "inline" | "bullet" | "number" | "check";

/** Matching lists toggle off together; mixed selections receive one list type. */
export function notesTextConversionTarget(kind: NotesTextConversionKind, selected: readonly TextModel[]) {
  const listType = kind === "bullet" ? "bulleted" : kind === "number" ? "numbered" : kind === "check" ? "todo" : undefined;
  const removeList = !!listType && selected.length > 0 && selected.every(model => model.flavour === "affine:list" && model.props.type === listType);
  if (listType && !removeList) return { flavour: "affine:list", type: listType, subTool: kind, list: true } as const;
  return {
    flavour: "affine:paragraph",
    type: kind === "title" ? "h1" : "text",
    subTool: removeList ? "body" : kind,
    list: false,
  } as const;
}
