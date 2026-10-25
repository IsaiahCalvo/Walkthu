import { bakeAnnotationsIntoPdf, type BakeResult, type ExportPageLayout } from "./bake-annotations";
import { PdfExportError } from "./errors";
import type { ExportAnnotationsByPage } from "./export-annotation";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";

type RequestMessage = {
  sourceBytes: ArrayBuffer;
  annotationsByPage: ExportAnnotationsByPage;
  importedEdits: ConfirmedImportedPdfAnnotationEdit[];
  pageOrder?: number[];
  pageLayout?: ExportPageLayout[];
  documentIdentity?: {floorId:string;assetId:string};
  copySources?:Record<string,Uint8Array>;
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
        { returnAudit: true, importedEdits: event.data.importedEdits, pageOrder: event.data.pageOrder, pageLayout:event.data.pageLayout, documentIdentity:event.data.documentIdentity,copySources:event.data.copySources },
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
