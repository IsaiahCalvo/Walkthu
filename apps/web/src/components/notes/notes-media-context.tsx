"use client";

import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import type { MediaRecord } from "@/lib/walkthrough-read-model/types";
import {
  fetchNotesMedia, loadPrivateNotesMedia, notesMediaSourceId, uploadNotesMedia, validNotesMediaScope, validateNotesMediaBlob,
  type NotesMediaLoader, type NotesMediaScope, type NotesMediaTransport, type NotesMediaUploader,
} from "./notes-media-client";

export type { NotesMediaScope, NotesMediaTransport } from "./notes-media-client";
type MediaContext = { walkthroughId: string; records: MediaRecord[]; transport?: NotesMediaTransport };
const NotesMediaContext = createContext<MediaContext | null>(null);

export function NotesMediaProvider({ walkthroughId, records, transport, children }: MediaContext & { children: ReactNode }) {
  const ancestor = useContext(NotesMediaContext);
  const inheritedTransport = transport ?? (ancestor?.walkthroughId === walkthroughId ? ancestor.transport : undefined);
  const value = useMemo(() => ({ walkthroughId, records, transport: inheritedTransport }), [walkthroughId, records, inheritedTransport]);
  return <NotesMediaContext.Provider value={value}>{children}</NotesMediaContext.Provider>;
}

function validTransportScope(scope?: NotesMediaScope): scope is NotesMediaScope {
  const boundedId = (id: string) => typeof id === "string" && id.length > 0 && id.length <= 128 && !/[\u0000-\u001f\u007f]/.test(id);
  return !!scope && boundedId(scope.walkthroughId) && (scope.nodeId == null || boundedId(scope.nodeId));
}

export function useNotesMedia({ scope, readOnly }: { scope?: NotesMediaScope; readOnly: boolean }): {
  loadMedia?: NotesMediaLoader; uploadMedia?: NotesMediaUploader;
} {
  const context = useContext(NotesMediaContext);
  const records = useRef(context?.records);
  useLayoutEffect(() => { records.current = context?.records; }, [context?.records]);
  const walkthroughId = scope?.walkthroughId;
  const nodeId = scope?.nodeId ?? null;
  const providerId = context?.walkthroughId;
  const transport = context?.transport;
  const authorizedScope = useMemo(() => {
    const candidate = walkthroughId ? { walkthroughId, nodeId } : undefined;
    const valid = transport ? validTransportScope(candidate) : validNotesMediaScope(candidate);
    return valid && providerId === walkthroughId ? candidate : undefined;
  }, [walkthroughId, nodeId, providerId, transport]);

  const loadMedia = useCallback<NotesMediaLoader>(async (sourceId, signal) => {
    if (!authorizedScope || !notesMediaSourceId(sourceId) || signal.aborted) return null;
    if (transport) {
      const blob = await transport.loadMedia(authorizedScope, sourceId, signal, readOnly);
      return blob && !signal.aborted ? validateNotesMediaBlob(blob) : null;
    }
    if (!readOnly) return loadPrivateNotesMedia(authorizedScope, sourceId, signal);
    const id = notesMediaSourceId(sourceId);
    // Readonly shares resolve only the complete authorized read model. They
    // must never fall back to an action requiring a signed-in session.
    for (let attempt = 0; attempt < 2; attempt++) {
      const record = records.current?.find(item => item.id === id && item.node_id === authorizedScope.nodeId);
      if (!record?.signedUrl || signal.aborted) return null;
      const result = await fetchNotesMedia(record.signedUrl, signal);
      if (result.blob || !result.forbidden) return result.blob;
    }
    return null;
  }, [authorizedScope, transport, readOnly]);

  const uploadMedia = useCallback<NotesMediaUploader>((file, signal, onProgress) => {
    if (!authorizedScope || readOnly) return Promise.reject(new Error("Open an editable note before attaching media."));
    return transport?.uploadMedia
      ? transport.uploadMedia(authorizedScope, file, signal, onProgress)
      : uploadNotesMedia(authorizedScope, file, signal, onProgress);
  }, [authorizedScope, transport, readOnly]);

  return useMemo(() => ({
    loadMedia: authorizedScope ? loadMedia : undefined,
    uploadMedia: authorizedScope && !readOnly && (!transport || transport.uploadMedia) ? uploadMedia : undefined,
  }), [authorizedScope, readOnly, transport, loadMedia, uploadMedia]);
}
