import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bakePdfInWorker,
  type PdfBakeWorkerPort,
} from "./bake-in-worker";
import { PDF_EXPORT_LIMITS } from "./limits";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";

class FakeWorker implements PdfBakeWorkerPort {
  messageListeners = new Set<(event: MessageEvent<unknown>) => void>();
  errorListeners = new Set<(event: ErrorEvent) => void>();
  messageErrorListeners = new Set<(event: MessageEvent<unknown>) => void>();
  postMessage = vi.fn();
  terminate = vi.fn();

  addEventListener(type: "message" | "error" | "messageerror", listener: never) {
    if (type === "message") this.messageListeners.add(listener);
    else if (type === "error") this.errorListeners.add(listener);
    else this.messageErrorListeners.add(listener);
  }

  removeEventListener(type: "message" | "error" | "messageerror", listener: never) {
    if (type === "message") this.messageListeners.delete(listener);
    else if (type === "error") this.errorListeners.delete(listener);
    else this.messageErrorListeners.delete(listener);
  }

  emitMessage(data: unknown) {
    for (const listener of this.messageListeners) {
      listener({ data } as MessageEvent<unknown>);
    }
  }

  emitMessageError() {
    for (const listener of this.messageErrorListeners) {
      listener({ data: null } as MessageEvent<unknown>);
    }
  }

  emitError(event: Partial<ErrorEvent> = {}) {
    for (const listener of this.errorListeners) {
      listener(event as ErrorEvent);
    }
  }
}

afterEach(() => {
  vi.useRealTimers();
});

describe("bakePdfInWorker", () => {
  it("transfers source bytes, returns the worker result, and terminates", async () => {
    const worker = new FakeWorker();
    const source = new Uint8Array([1, 2, 3]);
    const pending = bakePdfInWorker(source, {}, undefined, () => worker);
    expect(worker.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ sourceBytes: source.buffer, annotationsByPage: {} }),
      [source.buffer],
    );
    worker.emitMessage({ ok: true, bytes: new Uint8Array([4, 5]), audit: { totalConsidered: 0, written: 0, removed: 0, updated: 0, bySubtype: {} } });
    await expect(pending).resolves.toMatchObject({ bytes: new Uint8Array([4, 5]) });
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it("sends confirmed imported edits to the worker", async () => {
    const worker = new FakeWorker();
    const source = new Uint8Array([1, 2, 3]);
    const importedEdit = {
      sourceId: "12R",
    } as ConfirmedImportedPdfAnnotationEdit;
    const pending = bakePdfInWorker(
      source,
      {},
      undefined,
      () => worker,
      [importedEdit],
    );
    expect(worker.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ importedEdits: [importedEdit] }),
      [source.buffer],
    );
    worker.emitMessage({
      ok: true,
      bytes: new Uint8Array([4]),
      audit: {
        totalConsidered: 0,
        written: 0,
        removed: 0,
        updated: 1,
        bySubtype: {},
      },
    });
    await expect(pending).resolves.toMatchObject({
      audit: { updated: 1 },
    });
  });

  it("terminates CPU work immediately when the viewer aborts", async () => {
    const worker = new FakeWorker();
    const controller = new AbortController();
    const pending = bakePdfInWorker(new Uint8Array([1]), {}, controller.signal, () => worker);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it("terminates a worker that exceeds the bounded bake time", async () => {
    vi.useFakeTimers();
    const worker = new FakeWorker();
    const pending = bakePdfInWorker(new Uint8Array([1]), {}, undefined, () => worker);
    const rejection = expect(pending).rejects.toThrow(/too long/i);
    await vi.advanceTimersByTimeAsync(PDF_EXPORT_LIMITS.maxBakeMs);
    await rejection;
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed worker data and message decoding failures", async () => {
    const malformedWorker = new FakeWorker();
    const malformed = bakePdfInWorker(new Uint8Array([1]), {}, undefined, () => malformedWorker);
    malformedWorker.emitMessage({ ok: true, bytes: "not-bytes", audit: {} });
    await expect(malformed).rejects.toThrow(/invalid data/i);
    expect(malformedWorker.terminate).toHaveBeenCalledTimes(1);

    const badAuditWorker = new FakeWorker();
    const badAudit = bakePdfInWorker(new Uint8Array([1]), {}, undefined, () => badAuditWorker);
    badAuditWorker.emitMessage({ ok: true, bytes: new Uint8Array([1]), audit: { totalConsidered: 2, written: 1, removed: -1, updated: -1, bySubtype: { Ink: "one" } } });
    await expect(badAudit).rejects.toThrow(/invalid data/i);
    expect(badAuditWorker.terminate).toHaveBeenCalledTimes(1);

    const emptyWorker = new FakeWorker();
    const empty = bakePdfInWorker(new Uint8Array([1]), {}, undefined, () => emptyWorker);
    emptyWorker.emitMessage({ ok: true, bytes: new Uint8Array(), audit: { totalConsidered: 0, written: 0, removed: 0, updated: 0, bySubtype: {} } });
    await expect(empty).rejects.toThrow(/invalid data/i);
    expect(emptyWorker.terminate).toHaveBeenCalledTimes(1);

    const decodingWorker = new FakeWorker();
    const decoding = bakePdfInWorker(new Uint8Array([1]), {}, undefined, () => decodingWorker);
    decodingWorker.emitMessageError();
    await expect(decoding).rejects.toThrow(/unreadable data/i);
    expect(decodingWorker.terminate).toHaveBeenCalledTimes(1);
  });

  it("cleans up when posting transferable data throws", async () => {
    const worker = new FakeWorker();
    worker.postMessage.mockImplementationOnce(() => {
      throw new DOMException("clone failed", "DataCloneError");
    });
    await expect(bakePdfInWorker(new Uint8Array([1]), {}, undefined, () => worker)).rejects.toMatchObject({
      name: "PdfExportWorkerUnavailableError",
      message: expect.stringMatching(/could not start/i),
    });
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it("classifies worker ErrorEvent and constructor failures as PdfExportWorkerUnavailableError with cause", async () => {
    const worker = new FakeWorker();
    const pending = bakePdfInWorker(new Uint8Array([1]), {}, undefined, () => worker);
    worker.emitError({
      message: "Failed to load module script",
      filename: "/assets/pdf-export.worker.js",
      lineno: 1,
    });
    const workerErr = await pending.catch((err: unknown) => err);
    expect(workerErr).toMatchObject({
      name: "PdfExportWorkerUnavailableError",
      message: "The PDF export worker failed.",
    });
    expect((workerErr as Error).cause).toBeInstanceOf(Error);
    expect(((workerErr as Error).cause as Error).message).toContain("Failed to load module script");
    expect(worker.terminate).toHaveBeenCalledTimes(1);

    const ctorErr = await bakePdfInWorker(new Uint8Array([1]), {}, undefined, () => {
      throw new SecurityErrorLike("Worker blocked");
    }).catch((err: unknown) => err);
    expect(ctorErr).toMatchObject({
      name: "PdfExportWorkerUnavailableError",
      message: "This browser cannot start a safe PDF export.",
    });
    expect((ctorErr as Error).cause).toBeInstanceOf(Error);
  });
});

class SecurityErrorLike extends Error {}
