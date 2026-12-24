"use client";

import { useRef, useState } from "react";
import { createWalkthroughNodeTypeAction } from "@/app/actions/template-actions";
import {
  DEFAULT_FILL,
  pickUniqueRingColor,
} from "@/components/upload/templates/template-node-appearance";
import { orUnreachable } from "@/lib/server-reach";
import {
  duplicateWalkCategoryReason,
  normalizeCategoryName,
  validateTemplateOrCategoryName,
} from "@/lib/template-name-validation";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { NodeTypeRecord } from "@/lib/walkthroughs";

/**
 * Asks for a new Category's name in the picker's own row. As in the template
 * editor, Enter or leaving the field makes it, and Escape or no name drops it.
 */
export function NewCategoryField({
  walkthroughId,
  nodeTypes,
  onMade,
  onClose,
}: {
  walkthroughId: string;
  /** The walk's Categories: a second one of the same name is refused. */
  nodeTypes: readonly NodeTypeRecord[];
  onMade: (nodeTypeId: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const done = useRef(false);

  async function make() {
    if (done.current || saving) return;
    if (!name.trim()) {
      onClose();
      return;
    }
    const checked = validateTemplateOrCategoryName(name, "Category name");
    if (!checked.ok) {
      setError(checked.reason);
      return;
    }
    const wanted = normalizeCategoryName(checked.value);
    if (nodeTypes.some((type) => normalizeCategoryName(type.name) === wanted)) {
      setError(duplicateWalkCategoryReason(checked.value));
      return;
    }
    const color = pickUniqueRingColor(nodeTypes);
    setError(null);
    setSaving(true);
    const result = await orUnreachable(
      createWalkthroughNodeTypeAction({
        walkthroughId,
        name: checked.value,
        color,
        fillColor: DEFAULT_FILL,
      }),
    );
    setSaving(false);
    if (!result.ok) {
      setError(result.reason);
      return;
    }
    done.current = true;
    dispatchWalkthroughEvent("walkthrough.nodeType.created", {
      walkthroughId,
      nodeType: {
        id: result.nodeTypeId,
        template_id: null,
        walkthrough_id: walkthroughId,
        name: checked.value,
        color,
        fill_color: DEFAULT_FILL,
        text_color: null,
        glyph: null,
        icon_storage_path: null,
        icon_mode: null,
        icon_offset_x: null,
        icon_offset_y: null,
        icon_scale: null,
        sort_order: nodeTypes.length,
        iconSignedUrl: null,
      },
    });
    onMade(result.nodeTypeId);
    onClose();
  }

  return (
    <>
      <input
        autoFocus
        data-testid="new-category-name"
        aria-label="New Category name"
        placeholder="Category name"
        value={name}
        readOnly={saving}
        aria-busy={saving}
        onChange={(event) => {
          setName(event.target.value);
          setError(null);
        }}
        onBlur={() => void make()}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void make();
          }
          if (event.key === "Escape") {
            // Drops the name only; the Node card stays open.
            event.preventDefault();
            done.current = true;
            onClose();
          }
        }}
        className="min-w-0 flex-1 rounded-sm bg-transparent px-1 py-0.5 text-[12px] text-[var(--text-on-surface)] outline-none placeholder:text-[var(--text-on-surface-muted)] hover:bg-[var(--surface-hover)] focus-visible:ring-1 focus-visible:ring-[var(--accent)] aria-busy:cursor-progress aria-busy:opacity-60 pointer-coarse:min-h-11"
      />
      {error ? (
        // On its own line, so the colour dot stays beside the name.
        <span role="alert" className="basis-full break-words text-[var(--danger-text)]">
          {error}
        </span>
      ) : null}
    </>
  );
}
