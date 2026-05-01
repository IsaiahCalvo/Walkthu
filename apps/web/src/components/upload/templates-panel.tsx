"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createTemplateAction,
  createTemplateNodeTypeAction,
} from "@/app/actions";
import type { TemplateRecord } from "@/lib/walkthroughs";

type Props = {
  templates: TemplateRecord[];
};

export function TemplatesPanel({ templates }: Props) {
  const [templateName, setTemplateName] = useState("");
  const [typeName, setTypeName] = useState("");
  const [typeColor, setTypeColor] = useState("#2563eb");
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    templates[0]?.id ?? "",
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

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
      router.refresh();
    });
  }

  function createNodeType() {
    startTransition(async () => {
      setError(null);
      const result = await createTemplateNodeTypeAction({
        templateId: selectedTemplateId,
        name: typeName,
        color: typeColor,
      });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      setTypeName("");
      router.refresh();
    });
  }

  return (
    <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold">Templates</h2>
          <p className="mt-1 text-[13px] text-[var(--text-muted)]">
            Set up node types before a walkthrough.
          </p>
        </div>
      </div>

      {error ? (
        <div className="mt-3 rounded-md border border-[var(--destructive)] bg-[var(--destructive-bg)] px-3 py-2 text-[13px]">
          {error}
        </div>
      ) : null}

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

      {templates.length === 0 ? (
        <p className="mt-4 text-[13px] text-[var(--text-muted)]">
          No templates yet.
        </p>
      ) : (
        <>
          <div className="mt-5 grid gap-2">
            {templates.map((template) => (
              <button
                key={template.id}
                type="button"
                onClick={() => setSelectedTemplateId(template.id)}
                className={`rounded-md border px-3 py-2 text-left ${
                  selectedTemplateId === template.id
                    ? "border-[var(--accent)]"
                    : "border-[var(--border-1)]"
                }`}
              >
                <div className="text-[13px] font-semibold">{template.name}</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {template.nodeTypes.length === 0 ? (
                    <span className="text-[12px] text-[var(--text-muted)]">
                      No node types
                    </span>
                  ) : (
                    template.nodeTypes.map((type) => (
                      <span
                        key={type.id}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border-1)] px-2 py-1 text-[12px]"
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: type.color ?? "#2563eb" }}
                        />
                        {type.name}
                      </span>
                    ))
                  )}
                </div>
              </button>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-[1fr_42px_auto] gap-2">
            <input
              value={typeName}
              onChange={(e) => setTypeName(e.target.value)}
              placeholder="Camera, Door, WAP..."
              className="min-w-0 rounded-md border border-[var(--border-1)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] outline-none focus:border-[var(--accent)]"
            />
            <input
              value={typeColor}
              onChange={(e) => setTypeColor(e.target.value)}
              aria-label="Node type color"
              type="color"
              className="h-9 w-[42px] rounded-md border border-[var(--border-1)] bg-[var(--bg-canvas)] p-1"
            />
            <button
              type="button"
              disabled={pending || !selectedTemplateId}
              onClick={createNodeType}
              className="rounded-md border border-[var(--border-1)] px-3 py-2 text-[13px] font-semibold disabled:opacity-50"
            >
              Add type
            </button>
          </div>
        </>
      )}
    </section>
  );
}
