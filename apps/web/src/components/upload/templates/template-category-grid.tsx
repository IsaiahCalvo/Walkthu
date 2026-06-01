import type { NodeTypeRecord } from "@/lib/walkthroughs";
import { NodePin } from "./node-pin";

export function TemplateCategoryGrid({
  nodeTypes,
  selectedTypeId,
  creating,
  typeName,
  pending,
  onSelectType,
  onStartCreate,
  onTypeNameChange,
  onCancelCreate,
  onCreate,
}: {
  nodeTypes: NodeTypeRecord[];
  selectedTypeId: string | null;
  creating: boolean;
  typeName: string;
  pending: boolean;
  onSelectType: (id: string) => void;
  onStartCreate: () => void;
  onTypeNameChange: (name: string) => void;
  onCancelCreate: () => void;
  onCreate: () => void;
}) {
  return (
    <div className="min-w-0">
      <div className="mb-3 flex items-center justify-between">
        <p
          className="font-mono text-[10px] uppercase tracking-[0.12em]"
          style={{ color: "var(--ink-quiet)" }}
        >
          Categories
        </p>
      </div>

      {/* Create-category UI lives inside the "+ Add category" tile below; it
          transforms in place when clicked instead of adding a separate form. */}
      <div className="grid grid-cols-2 gap-2">
        {nodeTypes.map((nodeType) => (
          <TemplateCategoryTile
            key={nodeType.id}
            nodeType={nodeType}
            active={nodeType.id === selectedTypeId}
            onSelect={() => onSelectType(nodeType.id)}
          />
        ))}

        {creating ? (
          <CreateCategoryTile
            typeName={typeName}
            pending={pending}
            onTypeNameChange={onTypeNameChange}
            onCancel={onCancelCreate}
            onCreate={onCreate}
          />
        ) : (
          <button
            type="button"
            onClick={onStartCreate}
            className="flex h-[58px] items-center justify-center gap-2 rounded-[2px] border border-dashed px-3 text-[13px]"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-muted)",
            }}
          >
            <span className="text-[16px] leading-none">+</span>
            Add category
          </button>
        )}
      </div>
    </div>
  );
}

function TemplateCategoryTile({
  nodeType,
  active,
  onSelect,
}: {
  nodeType: NodeTypeRecord;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex h-[58px] items-center gap-3 rounded-[2px] border px-3 text-left transition-colors"
      style={{
        borderColor: active ? "var(--ink)" : "var(--rule)",
        background: "var(--paper)",
      }}
    >
      <NodePin
        type={{
          color: nodeType.color,
          fill: nodeType.fill_color,
          textColor: nodeType.text_color,
          glyph: nodeType.glyph,
          iconUrl: nodeType.iconSignedUrl ?? null,
          name: nodeType.name,
          iconMode: nodeType.icon_mode,
          iconOffsetX: nodeType.icon_offset_x,
          iconOffsetY: nodeType.icon_offset_y,
          iconScale: nodeType.icon_scale,
        }}
        size={26}
      />
      <div className="min-w-0 flex-1">
        <div
          className="truncate text-[13px] font-medium"
          style={{ color: "var(--ink)" }}
        >
          {nodeType.name}
        </div>
      </div>
    </button>
  );
}

function CreateCategoryTile({
  typeName,
  pending,
  onTypeNameChange,
  onCancel,
  onCreate,
}: {
  typeName: string;
  pending: boolean;
  onTypeNameChange: (name: string) => void;
  onCancel: () => void;
  onCreate: () => void;
}) {
  return (
    <div
      className="flex h-[58px] flex-col justify-center gap-1 rounded-[2px] border px-3 py-1"
      style={{
        borderColor: "var(--ink)",
        background: "var(--paper)",
      }}
    >
      <input
        autoFocus
        value={typeName}
        onChange={(event) => onTypeNameChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && typeName.trim()) {
            event.preventDefault();
            onCreate();
          } else if (event.key === "Escape") {
            onCancel();
          }
        }}
        className="w-full min-w-0 bg-transparent pb-[2px] text-[12px] leading-none focus:outline-none"
        style={{
          color: "var(--ink)",
          borderBottom: "1px solid #d37c4b",
        }}
      />
      <div className="flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={onCancel}
          className="text-[10px] leading-none"
          style={{ color: "var(--ink-muted)" }}
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={pending || !typeName.trim()}
          onClick={onCreate}
          className="rounded-[2px] px-2 py-0.5 text-[10px] font-medium leading-none disabled:opacity-40"
          style={{
            background: "var(--ink)",
            color: "var(--paper)",
          }}
        >
          Add
        </button>
      </div>
    </div>
  );
}
