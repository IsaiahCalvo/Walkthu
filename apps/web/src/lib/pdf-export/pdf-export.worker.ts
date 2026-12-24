import { bakeAnnotationsIntoPdf, type BakeResult } from "./bake-annotations";
import { PdfExportError } from "./errors";
import type { ExportAnnotationsByPage } from "./export-annotation";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";
import type { FormValueRow } from "@/lib/form-values";
import type { ExportPageLayout } from "./page-layout-export";

type RequestMessage = {
  sourceBytes: ArrayBuffer;
  annotationsByPage: ExportAnnotationsByPage;
  importedEdits: ConfirmedImportedPdfAnnotationEdit[];
  pageLayout?: ExportPageLayout;
  walkNote?: string;
  formValues?: FormValueRow[];
};

type WorkerScope = {
  onmessage: ((event: MessageEvent<RequestMessage>) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
};

const workerScope = self as unknown as WorkerScope;

workerScope.onmessage = (event) => {
  void (async () => {
    try {
      const result = await bakeAnnotationsIntoPdf(
        new Uint8Array(event.data.sourceBytes),
        event.data.annotationsByPage,
        {
          returnAudit: true,
          importedEdits: event.data.importedEdits,
          pageLayout: event.data.pageLayout,
          walkNote: event.data.walkNote,
          formValues: event.data.formValues,
        },
      ) as BakeResult;
      const bytes = result.bytes.slice();
      workerScope.postMessage(
        { ok: true, bytes, audit: result.audit },
        [bytes.buffer],
      );
    } catch (error) {
      workerScope.postMessage(
        {
          ok: false,
          message:
            error instanceof PdfExportError
              ? error.message
              : "The PDF could not be exported safely.",
        },
        [],
      );
    }
  })();
};
