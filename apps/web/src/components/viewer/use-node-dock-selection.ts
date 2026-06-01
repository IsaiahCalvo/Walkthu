import { useEffect, useState } from "react";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";

function deferStateSync(callback: () => void) {
  let cancelled = false;
  queueMicrotask(() => {
    if (!cancelled) callback();
  });
  return () => {
    cancelled = true;
  };
}

export function useNodeDockSelection({
  templates,
  fallbackNodeTypes,
}: {
  templates: TemplateRecord[];
  fallbackNodeTypes: NodeTypeRecord[];
}) {
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(
    templates[0]?.id ?? null,
  );
  // `null` means "Default node" is active. The dock must not auto-pick the
  // first category because Default is a legitimate user choice.
  const [selectedNodeTypeId, setSelectedNodeTypeId] = useState<string | null>(null);

  useEffect(() => {
    if (templates.length === 0) {
      if (selectedTemplateId !== null) {
        return deferStateSync(() => setSelectedTemplateId(null));
      }
      return;
    }
    const stillValid = templates.some((template) => template.id === selectedTemplateId);
    if (stillValid) return;
    return deferStateSync(() => {
      setSelectedTemplateId(templates[0]?.id ?? null);
      setSelectedNodeTypeId(null);
    });
  }, [templates, selectedTemplateId]);

  useEffect(() => {
    if (!selectedNodeTypeId) return;
    const found =
      templates.some((template) =>
        template.nodeTypes.some((nodeType) => nodeType.id === selectedNodeTypeId),
      ) ||
      fallbackNodeTypes.some((nodeType) => nodeType.id === selectedNodeTypeId);
    if (!found) return deferStateSync(() => setSelectedNodeTypeId(null));
  }, [fallbackNodeTypes, templates, selectedNodeTypeId]);

  return {
    selectedTemplateId,
    selectedNodeTypeId,
    setSelectedTemplateId,
    setSelectedNodeTypeId,
  };
}
