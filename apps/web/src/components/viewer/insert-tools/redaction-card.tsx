"use client";

import { useEffect, useState, type ComponentType } from "react";
import type { RedactionBoxes, RedactionProgress } from "@/lib/pdf-export/redacted-copy";
import type { FloorRecord } from "@/lib/walkthroughs";
import { failureWords } from "@/vendor/survey-home/failureWords";
import ApplyRedactionsModalJsx from "@/vendor/survey-viewer/src/components/ApplyRedactionsModal.jsx";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast.js";
import { usePdfExport } from "../use-pdf-export";
import { redactionCards, type RedactionCardRequest, type RedactionRequest } from "./insert-requests";

const ApplyRedactionsModal = ApplyRedactionsModalJsx as unknown as ComponentType<{
  open: boolean;
  redactionCount: number;
  busy: boolean;
  progress: RedactionProgress | null;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
}>;

const FAILED = "Could not create the permanent redacted copy.";

/** The boxes asked for, by the plan they are on: each plan is a file of its own. */
function boxesByPlan(marks: RedactionRequest["marks"]): Map<string, RedactionBoxes[]> {
  const plans = new Map<string, RedactionBoxes[]>();
  for (const { id, pageKey, rects } of marks) {
    const at = pageKey.lastIndexOf(":");
    const floorId = pageKey.slice(0, at);
    plans.set(floorId, [...(plans.get(floorId) ?? []), { id, pageIndex: Number(pageKey.slice(at + 1)), rects }]);
  }
  return plans;
}

/** Survey's last stop before a redacted copy of the PDF is made. The open plan never changes. */
export function RedactionCard({ walkthroughId, isActive, floors, title }: {
  walkthroughId: string;
  isActive: boolean;
  floors: readonly FloorRecord[];
  title: string;
}) {
  const [request, setRequest] = useState<RedactionCardRequest | null>(null);
  const marks = request?.marks ?? null;
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<RedactionProgress | null>(null);
  const [error, setError] = useState("");
  const { exportActiveFloor } = usePdfExport({ walkthroughId, floors, activeFloorId: null, title });

  useEffect(() => {
    if (!isActive) return;
    return redactionCards.listen(walkthroughId, (request) => {
      setError("");
      setProgress(null);
      setRequest(request);
    });
  }, [isActive, walkthroughId]);

  async function redact() {
    if (!marks || busy) return;
    setBusy(true);
    setError("");
    try {
      const [{ permanentlyRedact }, { triggerBrowserDownload }] = await Promise.all([
        import("@/lib/pdf-export/redacted-copy"),
        import("@/lib/pdf-export/download-export"),
      ]);
      const files: { name: string; blob: Blob }[] = [];
      for (const [floorId, boxes] of boxesByPlan(marks)) {
        const marked = await exportActiveFloor("redact", floorId, boxes);
        if (!marked) throw new Error("Only a PDF can be redacted.");
        const bytes = await permanentlyRedact(new Uint8Array(await marked.blob.arrayBuffer()), boxes, setProgress);
        files.push({
          name: marked.fileName.replace(/(-annotated)?\.pdf$/i, "-redacted.pdf"),
          blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" }),
        });
      }
      for (const { blob, name } of files) triggerBrowserDownload(blob, name);
      setRequest(null);
      showToast("Permanent redacted copy created. The open PDF was not changed.", "success");
    } catch (caught) {
      console.error("[redaction] Copy failed:", caught);
      setError(failureWords(FAILED, caught));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <ApplyRedactionsModal
      open={marks !== null}
      redactionCount={marks?.length ?? 0}
      busy={busy}
      progress={progress}
      error={error}
      onCancel={() => {
        if (busy) return;
        setRequest(null);
        request?.onCancel();
        showToast("Permanent redaction cancelled.", "info");
      }}
      onConfirm={() => void redact()}
    />
  );
}
