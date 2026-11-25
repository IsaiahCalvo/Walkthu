import { useEffect, useRef, useState } from "react";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";
import { readDockChoice, writeDockChoice } from "./viewer-session";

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
  walkthroughId,
  templates,
  fallbackNodeTypes,
}: {
  walkthroughId?: string;
  templates: TemplateRecord[];
  fallbackNodeTypes: NodeTypeRecord[];
}) {
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(
    templates[0]?.id ?? null,
  );
  // `null` means "Default node" is active. The dock must not auto-pick the
  // first category because Default is a legitimate user choice.
  const [selectedNodeTypeId, setSelectedNodeTypeId] = useState<string | null>(null);

  // After a reload of this walk (a plan file added, a new version), pick up
  // the Template and Category that were picked before it. Read after mount,
  // so the server render and the first client render agree.
  const restoredRef = useRef(false);
  useEffect(() => {
    if (!walkthroughId || restoredRef.current) return;
    restoredRef.current = true;
    const saved = readDockChoice(walkthroughId);
    if (!saved?.templateId) return;
    const template = templates.find((one) => one.id === saved.templateId);
    if (!template) return;
    return deferStateSync(() => {
      setSelectedTemplateId(template.id);
      const nodeTypeOk =
        saved.nodeTypeId !== null &&
        (template.nodeTypes.some((nodeType) => nodeType.id === saved.nodeTypeId) ||
          fallbackNodeTypes.some((nodeType) => nodeType.id === saved.nodeTypeId));
      setSelectedNodeTypeId(nodeTypeOk ? saved.nodeTypeId : null);
    });
  }, [walkthroughId, templates, fallbackNodeTypes]);

  useEffect(() => {
    if (!walkthroughId || !restoredRef.current) return;
    writeDockChoice(walkthroughId, { templateId: selectedTemplateId, nodeTypeId: selectedNodeTypeId });
  }, [walkthroughId, selectedTemplateId, selectedNodeTypeId]);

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
