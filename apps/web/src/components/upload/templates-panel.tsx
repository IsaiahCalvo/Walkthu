"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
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

const DEFAULT_RING = "#2563eb";
const DEFAULT_FILL = "#ffffff";

export function TemplatesPanel({ templates }: Props) {
  const [templateName, setTemplateName] = useState("");
  const [typeName, setTypeName] = useState("");
  const [ringColor, setRingColor] = useState(DEFAULT_RING);
  const [fillColor, setFillColor] = useState(DEFAULT_FILL);
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    templates[0]?.id ?? "",
  );
  const [selectedTypeId, setSelectedTypeId] = useState(
    templates[0]?.nodeTypes[0]?.id ?? "",
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const selectedTemplate = useMemo(
    () => templates.find((template) => template.id === selectedTemplateId) ?? null,
    [templates, selectedTemplateId],
  );
  const selectedType = useMemo(
    () =>
      selectedTemplate?.nodeTypes.find((type) => type.id === selectedTypeId) ??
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
      selectedTemplate.nodeTypes.some((type) => type.id === selectedTypeId)
    ) {
      return;
    }
    setSelectedTypeId(selectedTemplate.nodeTypes[0]?.id ?? "");
  }, [selectedTemplate, selectedTypeId]);

  useEffect(() => {
    if (!selectedType) return;
    setRingColor(selectedType.color ?? DEFAULT_RING);
    setFillColor(selectedType.fill_color ?? DEFAULT_FILL);
  }, [selectedType]);

  function createTemplate() {
    startTransition(async () => {
      setError(null);
      const result = await createTemplateAction({ name: templateName });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      setTemplateName("");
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
      setTypeName("");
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
        headers: { "Content-Type": file.type || "application/octet-stream" },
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
    <section className="min-w-0">
      <div className="mb-6">
        <h1 className="text-[22px] font-semibold leading-tight">Templates</h1>
        <p className="mt-1 text-[13px] text-[var(--text-muted)]">
          Build reusable node categories before a walkthrough.
        </p>
      </div>

      {error ? (
        <div className="mb-4 rounded-md border border-[var(--destructive)] bg-[var(--destructive-bg)] px-3 py-2 text-[13px]">
          {error}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-5">
          <h2 className="text-[15px] font-semibold">Create template</h2>
          <div className="mt-4 flex gap-2">
            <input
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
              placeholder="Template name"
              className="min-w-0 flex-1 rounded-md border border-[var(--border-1)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] outline-none focus:border-[var(--accent)]"
            />
            <button
              type="button"
              disabled={pending}
              onClick={createTemplate}
              className="rounded-md bg-[var(--accent)] px-3 py-2 text-[13px] font-semibold text-white disabled:opacity-50"
            >
              Add
            </button>
          </div>

          <div className="mt-5 grid gap-2">
            {templates.length === 0 ? (
              <p className="text-[13px] text-[var(--text-muted)]">
                No templates yet.
              </p>
            ) : (
              templates.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  onClick={() => {
                    setSelectedTemplateId(template.id);
                    setSelectedTypeId(template.nodeTypes[0]?.id ?? "");
                  }}
                  className={`rounded-md border px-3 py-2 text-left ${
                    selectedTemplateId === template.id
                      ? "border-[var(--accent)]"
                      : "border-[var(--border-1)] hover:border-[var(--accent)]"
                  }`}
                >
                  <div className="text-[13px] font-semibold">{template.name}</div>
                  <div className="mt-1 text-[12px] text-[var(--text-muted)]">
                    {template.nodeTypes.length} categories
                  </div>
                </button>
              ))
            )}
          </div>
        </section>

        <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-[15px] font-semibold">
                {selectedTemplate?.name ?? "Template categories"}
              </h2>
              <p className="mt-1 text-[13px] text-[var(--text-muted)]">
                Add categories, then customize how their nodes look.
              </p>
            </div>
          </div>

          <div className="mt-4 flex gap-2">
            <input
              value={typeName}
              onChange={(e) => setTypeName(e.target.value)}
              placeholder="Camera, Door, Intercom..."
              disabled={!selectedTemplateId}
              className="min-w-0 flex-1 rounded-md border border-[var(--border-1)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] outline-none focus:border-[var(--accent)] disabled:opacity-50"
            />
            <button
              type="button"
              disabled={pending || !selectedTemplateId}
              onClick={createCategory}
              className="rounded-md border border-[var(--border-1)] px-3 py-2 text-[13px] font-semibold disabled:opacity-50"
            >
              Add category
            </button>
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(220px,320px)_1fr]">
            <div className="grid content-start gap-2">
              {selectedTemplate?.nodeTypes.length === 0 ? (
                <p className="text-[13px] text-[var(--text-muted)]">
                  No categories yet.
                </p>
              ) : (
                selectedTemplate?.nodeTypes.map((type) => (
                  <button
                    key={type.id}
                    type="button"
                    onClick={() => setSelectedTypeId(type.id)}
                    className={`flex items-center gap-3 rounded-md border px-3 py-2 text-left ${
                      selectedType?.id === type.id
                        ? "border-[var(--accent)]"
                        : "border-[var(--border-1)] hover:border-[var(--accent)]"
                    }`}
                  >
                    <NodePreview type={type} />
                    <span className="text-[13px] font-medium">{type.name}</span>
                  </button>
                ))
              )}
            </div>

            <div className="rounded-md border border-[var(--border-1)] bg-[var(--bg-canvas)] p-4">
              {selectedType ? (
                <>
                  <div className="flex items-center gap-4">
                    <NodePreview
                      type={{
                        ...selectedType,
                        color: ringColor,
                        fill_color: fillColor,
                      }}
                      size="large"
                    />
                    <div>
                      <div className="text-[14px] font-semibold">
                        {selectedType.name}
                      </div>
                      <div className="mt-1 text-[12px] text-[var(--text-muted)]">
                        Node appearance
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    <label className="grid gap-2 text-[12px] text-[var(--text-muted)]">
                      Outer ring
                      <input
                        type="color"
                        value={ringColor}
                        onChange={(e) => setRingColor(e.target.value)}
                        className="h-10 w-full rounded-md border border-[var(--border-1)] bg-[var(--bg-chrome)] p-1"
                      />
                    </label>
                    <label className="grid gap-2 text-[12px] text-[var(--text-muted)]">
                      Inner circle
                      <input
                        type="color"
                        value={fillColor}
                        onChange={(e) => setFillColor(e.target.value)}
                        className="h-10 w-full rounded-md border border-[var(--border-1)] bg-[var(--bg-chrome)] p-1"
                      />
                    </label>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={pending}
                      onClick={saveAppearance}
                      className="rounded-md bg-[var(--accent)] px-3 py-2 text-[13px] font-semibold text-white disabled:opacity-50"
                    >
                      Save appearance
                    </button>
                    <button
                      type="button"
                      disabled={uploadingIcon}
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-md border border-[var(--border-1)] px-3 py-2 text-[13px] font-semibold disabled:opacity-50"
                    >
                      {uploadingIcon ? "Uploading..." : "Upload image"}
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
                </>
              ) : (
                <p className="text-[13px] text-[var(--text-muted)]">
                  Select a category to customize its node.
                </p>
              )}
            </div>
          </div>
        </section>
      </div>
    </section>
  );
}

function NodePreview({
  type,
  size = "normal",
}: {
  type: Pick<
    NodeTypeRecord,
    "name" | "color" | "fill_color" | "iconSignedUrl"
  >;
  size?: "normal" | "large";
}) {
  const px = size === "large" ? 42 : 22;
  return (
    <span
      aria-hidden="true"
      className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border-[3px]"
      style={{
        width: px,
        height: px,
        borderColor: type.color ?? DEFAULT_RING,
        backgroundColor: type.fill_color ?? DEFAULT_FILL,
      }}
    >
      {type.iconSignedUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed storage URLs are runtime data.
        <img
          src={type.iconSignedUrl}
          alt=""
          className="h-full w-full rounded-full object-cover"
        />
      ) : null}
    </span>
  );
}
