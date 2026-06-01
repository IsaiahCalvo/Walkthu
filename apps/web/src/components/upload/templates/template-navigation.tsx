import type { TemplateRecord } from "@/lib/walkthroughs";
import { NodePin } from "./node-pin";

export function TemplatesPanelHeader({
  templateCount,
  onCreateClick,
}: {
  templateCount: number;
  onCreateClick: () => void;
}) {
  return (
    <header
      className="flex items-end justify-between gap-6 border-b pb-8"
      style={{ borderColor: "var(--rule)" }}
    >
      <div>
        <p
          className="font-mono text-[11px] uppercase tracking-[0.14em]"
          style={{ color: "var(--ink-quiet)" }}
        >
          Templates · {templateCount}
        </p>
        <h1
          className="mt-2 text-[44px] font-medium leading-[1.05] tracking-[-0.025em]"
          style={{ color: "var(--ink)" }}
        >
          Templates
        </h1>
        <p
          className="mt-3 max-w-[52ch] text-[14px]"
          style={{ color: "var(--ink-muted)" }}
        >
          Reusable kits of node categories. Pick one before a walkthrough to
          keep your pins consistent.
        </p>
      </div>
      <button
        type="button"
        onClick={onCreateClick}
        className="rounded-[2px] px-4 py-2 text-[13px] font-medium"
        style={{ background: "var(--ink)", color: "var(--paper)" }}
      >
        New template
      </button>
    </header>
  );
}

export function CreateTemplateForm({
  name,
  pending,
  onNameChange,
  onCancel,
  onCreate,
}: {
  name: string;
  pending: boolean;
  onNameChange: (name: string) => void;
  onCancel: () => void;
  onCreate: () => void;
}) {
  return (
    <div
      className="mt-6 flex items-end gap-3 rounded-[2px] border p-5"
      style={{
        background: "var(--paper)",
        borderColor: "var(--ink)",
      }}
    >
      <div className="flex-1">
        <p
          className="font-mono text-[10px] uppercase tracking-[0.12em]"
          style={{ color: "var(--ink-quiet)" }}
        >
          Name your template
        </p>
        <input
          autoFocus
          value={name}
          onChange={(event) => onNameChange(event.target.value)}
          placeholder="e.g. Lighting plan"
          className="mt-2 w-full border-b bg-transparent py-1 text-[18px] focus:outline-none"
          style={{
            borderColor: "var(--rule-strong)",
            color: "var(--ink)",
          }}
        />
      </div>
      <button
        type="button"
        onClick={onCancel}
        className="px-3 py-2 text-[13px]"
        style={{ color: "var(--ink-muted)" }}
      >
        Cancel
      </button>
      <button
        type="button"
        disabled={pending || !name.trim()}
        onClick={onCreate}
        className="rounded-[2px] px-4 py-2 text-[13px] font-medium disabled:opacity-40"
        style={{ background: "var(--ink)", color: "var(--paper)" }}
      >
        Create
      </button>
    </div>
  );
}

export function TemplateListSidebar({
  templates,
  selectedTemplateId,
  onSelectTemplate,
}: {
  templates: TemplateRecord[];
  selectedTemplateId: string;
  onSelectTemplate: (template: TemplateRecord) => void;
}) {
  return (
    <aside>
      <p
        className="mb-3 font-mono text-[10px] uppercase tracking-[0.12em]"
        style={{ color: "var(--ink-quiet)" }}
      >
        Templates
      </p>
      <div className="grid gap-1">
        {templates.length === 0 ? (
          <p className="text-[13px]" style={{ color: "var(--ink-muted)" }}>
            No templates yet.
          </p>
        ) : (
          templates.map((template) => (
            <TemplateListItem
              key={template.id}
              template={template}
              active={template.id === selectedTemplateId}
              onSelect={() => onSelectTemplate(template)}
            />
          ))
        )}
      </div>
    </aside>
  );
}

function TemplateListItem({
  template,
  active,
  onSelect,
}: {
  template: TemplateRecord;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="group relative rounded-[2px] border px-3 py-3 text-left transition-colors"
      style={{
        borderColor: active ? "var(--ink)" : "transparent",
        background: active ? "var(--paper)" : "transparent",
      }}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span
          className={`text-[14px] ${active ? "font-medium" : ""}`}
          style={{ color: "var(--ink)" }}
        >
          {template.name}
        </span>
        <span
          className="font-mono text-[10px] uppercase tracking-[0.08em] tabular-nums"
          style={{ color: "var(--ink-quiet)" }}
        >
          {String(template.nodeTypes.length).padStart(2, "0")}
        </span>
      </div>
      {template.description ? (
        <p
          className="mt-1 truncate text-[12px]"
          style={{ color: "var(--ink-muted)" }}
        >
          {template.description}
        </p>
      ) : null}
      <div className="mt-2.5 flex items-center gap-1">
        {template.nodeTypes.slice(0, 5).map((nodeType) => (
          <NodePin
            key={nodeType.id}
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
            size={16}
          />
        ))}
        {template.nodeTypes.length > 5 ? (
          <span className="font-mono text-[10px]" style={{ color: "var(--ink-quiet)" }}>
            +{template.nodeTypes.length - 5}
          </span>
        ) : null}
      </div>
    </button>
  );
}
