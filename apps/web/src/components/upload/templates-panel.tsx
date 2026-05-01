"use client";

import {
  type CSSProperties,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import {
  createSignedUploadUrlForNodeTypeIconAction,
  createTemplateAction,
  createTemplateNodeTypeAction,
  updateTemplateNodeTypeAction,
} from "@/app/actions";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";

type Props = {
  templates: TemplateRecord[];
};

const DEFAULT_RING = "#e07a5e";
const DEFAULT_FILL = "#1c1c1e";

const PRESET_COLORS = [
  "#0f172a",
  "#dc2626",
  "#d97706",
  "#ca8a04",
  "#16a34a",
  "#0891b2",
  "#2563eb",
  "#7c3aed",
  "#db2777",
  "#525252",
];

function glyphFor(name: string | null | undefined) {
  if (!name) return "·";
  const c = name.trim().charAt(0);
  return c ? c.toUpperCase() : "·";
}

function NodePin({
  type,
  size = 28,
}: {
  type: { color: string | null; fill: string | null; glyph: string };
  size?: number;
}) {
  const ring = type.color ?? DEFAULT_RING;
  const fill = type.fill ?? DEFAULT_FILL;
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-mono uppercase"
      style={{
        width: size,
        height: size,
        border: `${Math.max(2, size * 0.11)}px solid ${ring}`,
        background: fill,
        color: ring,
        fontSize: size * 0.42,
        fontWeight: 600,
        letterSpacing: 0,
      }}
    >
      {type.glyph}
    </span>
  );
}

function FloorSnippet({
  pinColor,
  pinFill,
  glyph,
  label,
}: {
  pinColor: string;
  pinFill: string;
  glyph: string;
  label: string;
}) {
  return (
    <div
      className="relative aspect-[4/3] w-full overflow-hidden rounded-[2px] border"
      style={{
        background: "var(--paper-deep)",
        borderColor: "var(--rule)",
      }}
    >
      <svg
        viewBox="0 0 200 150"
        className="absolute inset-0 h-full w-full"
        fill="none"
        stroke="currentColor"
        strokeWidth="0.8"
        style={{ color: "var(--rule-strong)" }}
      >
        <rect x="10" y="10" width="180" height="130" />
        <line x1="10" y1="60" x2="120" y2="60" />
        <line x1="120" y1="10" x2="120" y2="100" />
        <line x1="120" y1="100" x2="190" y2="100" />
        <line x1="60" y1="60" x2="60" y2="140" />
      </svg>
      <div
        className="absolute"
        style={{ left: "62%", top: "38%", transform: "translate(-50%, -50%)" }}
      >
        <NodePin
          type={{ color: pinColor, fill: pinFill, glyph }}
          size={28}
        />
        <div
          className="absolute left-1/2 mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-[1px] border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.06em]"
          style={{
            color: "var(--ink)",
            background: "var(--paper)",
            borderColor: "var(--rule)",
          }}
        >
          {label}
        </div>
      </div>
    </div>
  );
}

const editorialVars: CSSProperties & Record<`--${string}`, string> = {
  "--paper": "#1c1c1e",
  "--paper-deep": "#131315",
  "--paper-overlay": "#1c1c1ecc",
  "--ink": "#e8e7e2",
  "--ink-soft": "#d2d1cc",
  "--ink-muted": "#8c8c8a",
  "--ink-quiet": "#5c5c5a",
  "--rule": "#2c2c2f",
  "--rule-strong": "#3f3f43",
  "--accent": "#e07a5e",
  "--accent-tint": "#e07a5e26",
};

export function TemplatesPanel({ templates }: Props) {
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    templates[0]?.id ?? "",
  );
  const [selectedTypeId, setSelectedTypeId] = useState(
    templates[0]?.nodeTypes[0]?.id ?? "",
  );
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [typeName, setTypeName] = useState("");
  const [creatingType, setCreatingType] = useState(false);

  const [ringColor, setRingColor] = useState(DEFAULT_RING);
  const [fillColor, setFillColor] = useState(DEFAULT_FILL);
  const [glyph, setGlyph] = useState<string>("C");

  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) ?? null,
    [templates, selectedTemplateId],
  );
  const selectedType = useMemo(
    () =>
      selectedTemplate?.nodeTypes.find((t) => t.id === selectedTypeId) ??
      selectedTemplate?.nodeTypes[0] ??
      null,
    [selectedTemplate, selectedTypeId],
  );

  useEffect(() => {
    if (selectedTemplateId || templates.length === 0) return;
    setSelectedTemplateId(templates[0]?.id ?? "");
  }, [selectedTemplateId, templates]);

  useEffect(() => {
    if (!selectedTemplate) return;
    if (
      selectedTypeId &&
      selectedTemplate.nodeTypes.some((t) => t.id === selectedTypeId)
    ) {
      return;
    }
    setSelectedTypeId(selectedTemplate.nodeTypes[0]?.id ?? "");
  }, [selectedTemplate, selectedTypeId]);

  useEffect(() => {
    if (!selectedType) return;
    setRingColor(selectedType.color ?? DEFAULT_RING);
    setFillColor(selectedType.fill_color ?? DEFAULT_FILL);
    setGlyph(glyphFor(selectedType.name));
  }, [selectedType]);

  function createTemplate() {
    startTransition(async () => {
      setError(null);
      const result = await createTemplateAction({ name: newName });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      console.log("[templates] created", { id: result.templateId });
      setNewName("");
      setCreating(false);
      setSelectedTemplateId(result.templateId);
      setSelectedTypeId("");
      router.refresh();
    });
  }

  function createCategory() {
    startTransition(async () => {
      setError(null);
      const result = await createTemplateNodeTypeAction({
        templateId: selectedTemplateId,
        name: typeName,
        color: DEFAULT_RING,
        fillColor: DEFAULT_FILL,
      });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      console.log("[templates] type:created", { id: result.nodeTypeId });
      setTypeName("");
      setCreatingType(false);
      setSelectedTypeId(result.nodeTypeId);
      router.refresh();
    });
  }

  function saveAppearance() {
    if (!selectedType) return;
    startTransition(async () => {
      setError(null);
      const result = await updateTemplateNodeTypeAction({
        nodeTypeId: selectedType.id,
        color: ringColor,
        fillColor,
      });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      console.log("[templates] type:updated", { id: selectedType.id });
      router.refresh();
    });
  }

  async function uploadIcon(file: File) {
    if (!selectedType) return;
    setUploadingIcon(true);
    setError(null);
    try {
      const signed = await createSignedUploadUrlForNodeTypeIconAction({
        nodeTypeId: selectedType.id,
        fileName: file.name,
        fileSize: file.size,
        fileType: file.type,
      });
      if (!signed.ok) {
        setError(signed.reason);
        return;
      }
      const upload = await fetch(signed.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": file.type || "application/octet-stream",
        },
        body: file,
      });
      if (!upload.ok) {
        setError(`Upload failed: ${upload.status}`);
        return;
      }
      const saved = await updateTemplateNodeTypeAction({
        nodeTypeId: selectedType.id,
        iconStoragePath: signed.storagePath,
      });
      if (!saved.ok) {
        setError(saved.reason);
        return;
      }
      router.refresh();
    } finally {
      setUploadingIcon(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <div
      style={editorialVars}
      className="mx-auto w-full max-w-[1240px] px-10 py-10"
    >
      <header
        className="flex items-end justify-between gap-6 border-b pb-8"
        style={{ borderColor: "var(--rule)" }}
      >
        <div>
          <p
            className="font-mono text-[11px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-quiet)" }}
          >
            Templates · {templates.length}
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
          onClick={() => setCreating(true)}
          className="rounded-[2px] px-4 py-2 text-[13px] font-medium"
          style={{ background: "var(--ink)", color: "var(--paper)" }}
        >
          New template
        </button>
      </header>

      {error ? (
        <div
          role="alert"
          className="mt-4 rounded-[2px] border px-3 py-2 text-[13px]"
          style={{
            borderColor: "var(--accent)",
            background: "var(--accent-tint)",
            color: "var(--ink)",
          }}
        >
          {error}
        </div>
      ) : null}

      {creating ? (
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
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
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
            onClick={() => {
              setCreating(false);
              setNewName("");
            }}
            className="px-3 py-2 text-[13px]"
            style={{ color: "var(--ink-muted)" }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={pending || !newName.trim()}
            onClick={createTemplate}
            className="rounded-[2px] px-4 py-2 text-[13px] font-medium disabled:opacity-40"
            style={{ background: "var(--ink)", color: "var(--paper)" }}
          >
            Create
          </button>
        </div>
      ) : null}

      <div className="mt-8 grid gap-8 lg:grid-cols-[280px_1fr]">
        <aside>
          <p
            className="mb-3 font-mono text-[10px] uppercase tracking-[0.12em]"
            style={{ color: "var(--ink-quiet)" }}
          >
            Kits
          </p>
          <div className="grid gap-1">
            {templates.length === 0 ? (
              <p className="text-[13px]" style={{ color: "var(--ink-muted)" }}>
                No templates yet.
              </p>
            ) : (
              templates.map((t) => {
                const active = t.id === selectedTemplateId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedTemplateId(t.id);
                      setSelectedTypeId(t.nodeTypes[0]?.id || "");
                    }}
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
                        {t.name}
                      </span>
                      <span
                        className="font-mono text-[10px] uppercase tracking-[0.08em] tabular-nums"
                        style={{ color: "var(--ink-quiet)" }}
                      >
                        {String(t.nodeTypes.length).padStart(2, "0")}
                      </span>
                    </div>
                    {t.description ? (
                      <p
                        className="mt-1 truncate text-[12px]"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {t.description}
                      </p>
                    ) : null}
                    <div className="mt-2.5 flex items-center gap-1">
                      {t.nodeTypes.slice(0, 5).map((nt) => (
                        <NodePin
                          key={nt.id}
                          type={{
                            color: nt.color,
                            fill: nt.fill_color,
                            glyph: glyphFor(nt.name),
                          }}
                          size={16}
                        />
                      ))}
                      {t.nodeTypes.length > 5 ? (
                        <span
                          className="font-mono text-[10px]"
                          style={{ color: "var(--ink-quiet)" }}
                        >
                          +{t.nodeTypes.length - 5}
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <section className="min-w-0">
          {!selectedTemplate ? (
            <div
              className="rounded-[2px] border border-dashed py-16 text-center text-[14px]"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-muted)",
              }}
            >
              Create a template to get started.
            </div>
          ) : (
            <>
              <div
                className="flex items-end justify-between gap-4 border-b pb-5"
                style={{ borderColor: "var(--rule)" }}
              >
                <div>
                  <p
                    className="font-mono text-[10px] uppercase tracking-[0.12em]"
                    style={{ color: "var(--ink-quiet)" }}
                  >
                    Editing kit
                  </p>
                  <h2
                    className="mt-1 text-[24px] font-medium tracking-[-0.015em]"
                    style={{ color: "var(--ink)" }}
                  >
                    {selectedTemplate.name}
                  </h2>
                  {selectedTemplate.description ? (
                    <p
                      className="mt-1 text-[13px]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {selectedTemplate.description}
                    </p>
                  ) : null}
                </div>
                <div
                  className="text-right font-mono text-[10px] uppercase tracking-[0.08em]"
                  style={{ color: "var(--ink-quiet)" }}
                >
                  <div>{selectedTemplate.nodeTypes.length} categories</div>
                </div>
              </div>

              <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_320px]">
                <div className="min-w-0">
                  <div className="mb-3 flex items-center justify-between">
                    <p
                      className="font-mono text-[10px] uppercase tracking-[0.12em]"
                      style={{ color: "var(--ink-quiet)" }}
                    >
                      Categories
                    </p>
                  </div>

                  {creatingType ? (
                    <div
                      className="mb-3 flex items-end gap-2 rounded-[2px] border p-3"
                      style={{
                        borderColor: "var(--ink)",
                        background: "var(--paper)",
                      }}
                    >
                      <input
                        autoFocus
                        value={typeName}
                        onChange={(e) => setTypeName(e.target.value)}
                        placeholder="Camera, Door, Intercom…"
                        className="flex-1 border-b bg-transparent py-1 text-[14px] focus:outline-none"
                        style={{
                          borderColor: "var(--rule-strong)",
                          color: "var(--ink)",
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setCreatingType(false);
                          setTypeName("");
                        }}
                        className="px-2 py-1 text-[12px]"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={pending || !typeName.trim()}
                        onClick={createCategory}
                        className="rounded-[2px] px-3 py-1.5 text-[12px] font-medium disabled:opacity-40"
                        style={{
                          background: "var(--ink)",
                          color: "var(--paper)",
                        }}
                      >
                        Add
                      </button>
                    </div>
                  ) : null}

                  <div className="grid grid-cols-2 gap-2">
                    {selectedTemplate.nodeTypes.map((nt) => {
                      const active = nt.id === selectedType?.id;
                      return (
                        <button
                          key={nt.id}
                          type="button"
                          onClick={() => setSelectedTypeId(nt.id)}
                          className="flex items-center gap-3 rounded-[2px] border px-3 py-3 text-left transition-colors"
                          style={{
                            borderColor: active
                              ? "var(--ink)"
                              : "var(--rule)",
                            background: "var(--paper)",
                          }}
                        >
                          <NodePin
                            type={{
                              color: nt.color,
                              fill: nt.fill_color,
                              glyph: glyphFor(nt.name),
                            }}
                            size={26}
                          />
                          <div className="min-w-0 flex-1">
                            <div
                              className="truncate text-[13px] font-medium"
                              style={{ color: "var(--ink)" }}
                            >
                              {nt.name}
                            </div>
                            <div
                              className="truncate font-mono text-[10px] uppercase tracking-[0.06em]"
                              style={{ color: "var(--ink-quiet)" }}
                            >
                              {nt.color ?? "—"}
                            </div>
                          </div>
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => setCreatingType(true)}
                      className="flex items-center justify-center gap-2 rounded-[2px] border border-dashed px-3 py-3 text-[13px]"
                      style={{
                        borderColor: "var(--rule-strong)",
                        color: "var(--ink-muted)",
                      }}
                    >
                      <span className="text-[16px] leading-none">+</span>
                      Add category
                    </button>
                  </div>
                </div>

                <aside className="grid gap-4 self-start">
                  <div
                    className="overflow-hidden rounded-[2px] border"
                    style={{
                      background: "var(--paper)",
                      borderColor: "var(--rule)",
                    }}
                  >
                    <div
                      className="flex items-baseline justify-between border-b px-4 pb-3 pt-4"
                      style={{ borderColor: "var(--rule)" }}
                    >
                      <p
                        className="font-mono text-[10px] uppercase tracking-[0.12em]"
                        style={{ color: "var(--ink-quiet)" }}
                      >
                        Preview on plan
                      </p>
                    </div>
                    <div className="p-4">
                      <FloorSnippet
                        pinColor={ringColor}
                        pinFill={fillColor}
                        glyph={glyph}
                        label={selectedType?.name ?? "Node"}
                      />
                      <div className="mt-3 flex items-center gap-3">
                        <NodePin
                          type={{
                            color: ringColor,
                            fill: fillColor,
                            glyph,
                          }}
                          size={42}
                        />
                        <div className="min-w-0">
                          <div
                            className="truncate text-[14px] font-medium"
                            style={{ color: "var(--ink)" }}
                          >
                            {selectedType?.name ?? "—"}
                          </div>
                          <div
                            className="font-mono text-[10px] uppercase tracking-[0.08em]"
                            style={{ color: "var(--ink-quiet)" }}
                          >
                            Node appearance
                          </div>
                        </div>
                      </div>
                    </div>

                    <div
                      className="grid gap-4 border-t px-4 py-4"
                      style={{ borderColor: "var(--rule)" }}
                    >
                      <div>
                        <p
                          className="mb-2 font-mono text-[10px] uppercase tracking-[0.12em]"
                          style={{ color: "var(--ink-quiet)" }}
                        >
                          Ring
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {PRESET_COLORS.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setRingColor(c)}
                              aria-label={c}
                              className="h-6 w-6 rounded-full border-2 transition-transform"
                              style={{
                                background: c,
                                borderColor:
                                  ringColor === c
                                    ? "var(--ink)"
                                    : "var(--paper)",
                                outline:
                                  ringColor === c
                                    ? "1px solid var(--ink)"
                                    : "1px solid var(--rule)",
                              }}
                            />
                          ))}
                          <label
                            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-dashed"
                            style={{ borderColor: "var(--rule-strong)" }}
                          >
                            <input
                              type="color"
                              value={ringColor}
                              onChange={(e) => setRingColor(e.target.value)}
                              className="h-0 w-0 opacity-0"
                            />
                            <svg
                              viewBox="0 0 16 16"
                              className="h-3 w-3"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.6"
                              style={{ color: "var(--ink-muted)" }}
                            >
                              <path d="M3 13 L13 3 M10 3 H13 V6" />
                            </svg>
                          </label>
                        </div>
                      </div>

                      <div>
                        <p
                          className="mb-2 font-mono text-[10px] uppercase tracking-[0.12em]"
                          style={{ color: "var(--ink-quiet)" }}
                        >
                          Fill
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setFillColor("#ffffff")}
                            className="h-6 w-6 rounded-full border bg-white"
                            style={{
                              borderColor:
                                fillColor === "#ffffff"
                                  ? "var(--ink)"
                                  : "var(--rule-strong)",
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => setFillColor(`${ringColor}1a`)}
                            className="h-6 w-6 rounded-full border"
                            style={{
                              background: `${ringColor}1a`,
                              borderColor: "var(--rule-strong)",
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => setFillColor(ringColor)}
                            className="h-6 w-6 rounded-full border"
                            style={{
                              background: ringColor,
                              borderColor: "var(--rule-strong)",
                            }}
                          />
                          <input
                            type="text"
                            value={fillColor}
                            onChange={(e) => setFillColor(e.target.value)}
                            className="ml-1 flex-1 rounded-[2px] border bg-transparent px-2 py-1 font-mono text-[11px] focus:outline-none"
                            style={{
                              borderColor: "var(--rule)",
                              color: "var(--ink)",
                            }}
                          />
                        </div>
                      </div>

                      <div>
                        <p
                          className="mb-2 font-mono text-[10px] uppercase tracking-[0.12em]"
                          style={{ color: "var(--ink-quiet)" }}
                        >
                          Glyph or icon
                        </p>
                        <div className="flex items-center gap-2">
                          <input
                            value={glyph}
                            maxLength={2}
                            onChange={(e) => setGlyph(e.target.value)}
                            className="w-12 rounded-[2px] border bg-transparent px-2 py-1.5 text-center font-mono text-[14px] focus:outline-none"
                            style={{
                              borderColor: "var(--rule)",
                              color: "var(--ink)",
                            }}
                          />
                          <button
                            type="button"
                            disabled={uploadingIcon || !selectedType}
                            onClick={() => fileInputRef.current?.click()}
                            className="flex-1 rounded-[2px] border px-3 py-1.5 text-[12px] disabled:opacity-50"
                            style={{
                              borderColor: "var(--rule)",
                              color: "var(--ink-muted)",
                            }}
                          >
                            {uploadingIcon ? "Uploading…" : "Upload icon"}
                          </button>
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) void uploadIcon(file);
                            }}
                          />
                        </div>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-2 border-t px-4 py-3"
                      style={{
                        background: "var(--paper-deep)",
                        borderColor: "var(--rule)",
                      }}
                    >
                      <button
                        type="button"
                        disabled={pending || !selectedType}
                        onClick={saveAppearance}
                        className="flex-1 rounded-[2px] py-2 text-[12px] font-medium disabled:opacity-50"
                        style={{
                          background: "var(--ink)",
                          color: "var(--paper)",
                        }}
                      >
                        Save changes
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!selectedType) return;
                          setRingColor(selectedType.color ?? DEFAULT_RING);
                          setFillColor(selectedType.fill_color ?? DEFAULT_FILL);
                          setGlyph(glyphFor(selectedType.name));
                        }}
                        className="rounded-[2px] px-3 py-2 text-[12px]"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                </aside>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

// Re-export type to satisfy any external consumers that imported the old preview.
export type { NodeTypeRecord };
