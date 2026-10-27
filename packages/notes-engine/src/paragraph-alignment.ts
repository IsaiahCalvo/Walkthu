import type { BlockSchemaType, BlockModel } from "@blocksuite/store";
import type { BlockStdScope, BlockComponent } from "@blocksuite/std";
import type { Subscription } from "rxjs";
import type { NotesAlignment } from "./types";

export function notesAlignment(value: unknown): NotesAlignment {
  return value === "center" || value === "right" ? value : "left";
}

export function notesModelAlignment(model: BlockModel | undefined): NotesAlignment {
  return notesAlignment(model && "props" in model ? (model.props as { alignment?: unknown }).alignment : undefined);
}

/** Extend the public native schema while retaining its version and model class. */
export function withNotesAlignment(schema: BlockSchemaType): BlockSchemaType {
  const props = schema.model.props;
  return { ...schema, model: { ...schema.model, props: internal => ({ ...props?.(internal), alignment: "left" }) } };
}

/** Bind only a validated enum to the existing native paragraph/list renderer. */
export function installNotesParagraphAlignment(std: BlockStdScope) {
  const bindings = new Map<string, { view: BlockComponent; subscription: Subscription }>();
  const remove = (view: BlockComponent) => {
    const binding = bindings.get(view.model.id);
    if (binding?.view !== view) return;
    binding.subscription.unsubscribe(); bindings.delete(view.model.id);
  };
  const add = (view: BlockComponent) => {
    if (!["affine:paragraph", "affine:list"].includes(view.model.flavour)) return;
    bindings.get(view.model.id)?.subscription.unsubscribe();
    const render = () => { view.dataset.notesAlignment = notesModelAlignment(view.model); };
    render();
    bindings.set(view.model.id, { view, subscription: view.model.propsUpdated.subscribe(({ key }) => { if (key === "alignment") render(); }) });
  };
  // Native view registration precedes rendering, including virtualized views.
  // Subscribe per view so hidden notes do not accumulate detached DOM bindings.
  const subscription = std.view.viewUpdated.subscribe(update => {
    if (update.type !== "block") return;
    if (update.method === "add") add(update.view); else remove(update.view);
  });
  std.view.views.forEach(add);
  return () => { subscription.unsubscribe(); bindings.forEach(binding => binding.subscription.unsubscribe()); bindings.clear(); };
}
