"use client";

import {
  useCallback,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { commitImportedPdfAnnotationEditsAction } from "@/lib/device-walkthrough/imported-edit-saves";
import type { AnnotationHistoryCommand } from "./stroke-layer/annotation-history";
import { useViewerActiveState } from "./viewer-active-state";
import { useViewerHistory } from "./viewer-history";
import { useIsReadonly } from "./viewer-mode";
import { publishPdfEdits } from "./markups/markups-store";
import {
  isImportedPdfAnnotationEditUuid,
  parsePersistedImportedPdfAnnotationEdit,
  type PersistedImportedPdfAnnotationEdit,
} from "@/lib/imported-pdf-annotation-edit-contract";

type FloorIdentity = {
  id: string;
  active_asset_id: string | null;
  floor_assets: Array<{
    id: string;
    source_asset_id?: string | null;
  }>;
};

export type ImportedPdfAnnotationEditScopeIdentity = {
  walkthroughId: string;
  floorId: string;
  assetId: string;
  sourceAssetId: string;
  pageIndex: number;
};

type ScopedEditRecord =
  PersistedImportedPdfAnnotationEdit & ImportedPdfAnnotationEditScopeIdentity;

type AuthoritativeEditBySource = ReadonlyMap<
  string,
  PersistedImportedPdfAnnotationEdit | null
>;

type ImportedPdfAnnotationEditContextValue = {
  walkthroughId: string;
  floors: readonly FloorIdentity[];
  editsByAssetPage: Readonly<Record<string, readonly ScopedEditRecord[]>>;
  authoritativeEditsByScope: ReadonlyMap<
    string,
    AuthoritativeEditBySource
  >;
  recordLocalRevision: (scope: ImportedPdfAnnotationEditScopeIdentity, sourceId: string, from: number, to: number) => void;
  recordAuthoritativeEdits: (
    scope: ImportedPdfAnnotationEditScopeIdentity,
    edits: readonly PersistedImportedPdfAnnotationEdit[],
  ) => void;
  recordAuthoritativeEditAbsence: (
    scope: ImportedPdfAnnotationEditScopeIdentity,
    sourceId: string,
  ) => void;
  registerEditApplier: (
    scope: ImportedPdfAnnotationEditScopeIdentity,
    apply: EditApplier,
  ) => () => void;
};

type EditApplier = (edits: readonly PersistedImportedPdfAnnotationEdit[]) => void;

/** One mark on one side of an undo step for the PDF's own marks. */
export type ImportedPdfHistoryEdit = {
  sourceId: string;
  box: PersistedImportedPdfAnnotationEdit["box"];
  copySourceId?: string;
  copyOrigin?: import("@/lib/imported-copy-origin").ImportedCopyOrigin;
  style?: PersistedImportedPdfAnnotationEdit["style"];
  rotationDeg: number;
  hidden: boolean;
  expectedRevision: number;
};

/** One side of that step: every mark changed at once, on one page. */
export type ImportedPdfHistorySide = {
  scope: ImportedPdfAnnotationEditScopeIdentity;
  edits: ImportedPdfHistoryEdit[];
};

export type ImportedPdfHistoryCommand =
  AnnotationHistoryCommand<ImportedPdfHistorySide>;

function isImportedPdfHistoryCommand(
  command: AnnotationHistoryCommand<unknown>,
): command is ImportedPdfHistoryCommand {
  const ok = (value: unknown) =>
    !!value &&
    typeof value === "object" &&
    Array.isArray((value as { edits?: unknown }).edits) &&
    !!(value as { scope?: unknown }).scope;
  return ok(command.undo) && ok(command.redo);
}

export type ImportedPdfAnnotationEditPageScope =
  ImportedPdfAnnotationEditScopeIdentity & {
  initialEdits: readonly PersistedImportedPdfAnnotationEdit[];
  recordLocalRevision?: (sourceId: string, from: number, to: number) => void;
  recordAuthoritativeEdits?: (
    edits: readonly PersistedImportedPdfAnnotationEdit[],
  ) => void;
  recordAuthoritativeEditAbsence?: (sourceId: string) => void;
  registerEditApplier?: (apply: EditApplier) => () => void;
  };

const ImportedPdfAnnotationEditContext =
  createContext<ImportedPdfAnnotationEditContextValue | null>(null);

export function ImportedPdfAnnotationEditProvider({
  walkthroughId,
  floors,
  editsByAssetPage = {},
  children,
}: {
  walkthroughId: string;
  floors: readonly FloorIdentity[];
  editsByAssetPage?: Readonly<Record<string, readonly ScopedEditRecord[]>>;
  children: ReactNode;
}) {
  const [authoritativeEditsByScope, setAuthoritativeEditsByScope] = useState<
    ReadonlyMap<string, AuthoritativeEditBySource>
  >(new Map());
  const updateAuthoritativeEdits = useCallback(
    (
      scope: ImportedPdfAnnotationEditScopeIdentity,
      incoming: Iterable<
        readonly [string, PersistedImportedPdfAnnotationEdit | null]
      >,
    ) => {
      if (scope.walkthroughId !== walkthroughId) return;
      const key = importedPdfAnnotationEditScopeKey(scope);
      setAuthoritativeEditsByScope((current) => {
        const next = new Map(current);
        next.set(
          key,
          mergeImportedPdfAnnotationEditsBySource(
            current.get(key) ?? new Map(),
            incoming,
          ),
        );
        return next;
      });
    },
    [walkthroughId],
  );
  const recordAuthoritativeEdits = useCallback(
    (
      scope: ImportedPdfAnnotationEditScopeIdentity,
      edits: readonly PersistedImportedPdfAnnotationEdit[],
    ) => {
      if (scope.walkthroughId !== walkthroughId || edits.length === 0) return;
      const parsed = edits.map(parsePersistedImportedPdfAnnotationEdit);
      if (parsed.some((edit) => !edit)) return;
      updateAuthoritativeEdits(
        scope,
        parsed.flatMap((edit) => (edit ? [[edit.sourceId, edit] as const] : [])),
      );
    },
    [updateAuthoritativeEdits, walkthroughId],
  );
  const recordAuthoritativeEditAbsence = useCallback(
    (scope: ImportedPdfAnnotationEditScopeIdentity, sourceId: string) => {
      if (!sourceId) return;
      updateAuthoritativeEdits(scope, [[sourceId, null]]);
    },
    [updateAuthoritativeEdits],
  );
  // Pages on screen apply undo/redo results to their local markup state;
  // pages off screen pick them up from the authoritative store on load.
  const appliersRef = useRef(new Map<string, Set<EditApplier>>());
  const registerEditApplier = useCallback(
    (scope: ImportedPdfAnnotationEditScopeIdentity, apply: EditApplier) => {
      const key = importedPdfAnnotationEditScopeKey(scope);
      const set = appliersRef.current.get(key) ?? new Set<EditApplier>();
      set.add(apply);
      appliersRef.current.set(key, set);
      return () => {
        set.delete(apply);
        if (set.size === 0) appliersRef.current.delete(key);
      };
    },
    [],
  );

  // Only an uninterrupted run of this viewer's confirmed changes can advance
  // an old Undo. A change made by a different writer must still conflict.
  const localRevisions = useRef(new Map<string, { first: number; last: number }>());
  const recordLocalRevision = useCallback((scope: ImportedPdfAnnotationEditScopeIdentity, sourceId: string, from: number, to: number) => {
    if (to !== from + 1) return;
    const key = importedPdfAnnotationEditScopeKey(scope) + "\u0000" + sourceId;
    const prior = localRevisions.current.get(key);
    localRevisions.current.set(key, { first: prior?.last === from ? prior.first : from, last: to });
  }, []);

  const activeViewer = useViewerActiveState();
  const isReadonly = useIsReadonly();
  const ownsActiveViewer =
    !isReadonly &&
    activeViewer.isActive &&
    activeViewer.walkthroughId === walkthroughId;
  const { register } = useViewerHistory();
  useEffect(() => {
    if (!ownsActiveViewer) return;
    return register("importedPdf", async (direction, command) => {
      if (
        !isImportedPdfHistoryCommand(command) ||
        command.walkthroughId !== walkthroughId
      ) {
        return { ok: false };
      }
      const side = command[direction];
      const edits = side.edits.map((edit) => {
        const chain = localRevisions.current.get(importedPdfAnnotationEditScopeKey(side.scope) + "\u0000" + edit.sourceId);
        return chain && edit.expectedRevision >= chain.first && edit.expectedRevision <= chain.last
          ? { ...edit, expectedRevision: chain.last }
          : edit;
      });
      const opposite = direction === "undo" ? "redo" : "undo";
      try {
        const result = await commitImportedPdfAnnotationEditsAction({
          ...side.scope,
          mutationId: globalThis.crypto.randomUUID(),
          edits,
        });
        if (!result.ok) return { ok: false };
        const saved = edits.flatMap(({ sourceId }) =>
          result.edits.map(parsePersistedImportedPdfAnnotationEdit).find((edit) => edit?.sourceId === sourceId) ?? []);
        if (saved.length !== edits.length || result.edits.length !== edits.length) return { ok: false };
        saved.forEach((edit, index) =>
          recordLocalRevision(side.scope, edit.sourceId, edits[index]!.expectedRevision, edit.revision));
        recordAuthoritativeEdits(side.scope, saved);
        const appliers = appliersRef.current.get(
          importedPdfAnnotationEditScopeKey(side.scope),
        );
        for (const apply of appliers ?? []) apply(saved);
        return {
          ok: true,
          command: {
            ...command,
            [opposite]: {
              ...command[opposite],
              edits: command[opposite].edits.map((edit) => ({
                ...edit,
                expectedRevision: saved.find(({ sourceId }) => sourceId === edit.sourceId)?.revision ?? edit.expectedRevision,
              })),
            },
          },
        };
      } catch {
        return { ok: false };
      }
    });
  }, [ownsActiveViewer, recordAuthoritativeEdits, recordLocalRevision, register, walkthroughId]);

  // The Pages panel, in another branch of the viewer, draws these on its pictures.
  useEffect(() => {
    publishPdfEdits(walkthroughId, editsByPage({ walkthroughId, floors, editsByAssetPage, authoritativeEditsByScope }));
  }, [authoritativeEditsByScope, editsByAssetPage, floors, walkthroughId]);

  const value = useMemo(
    () => ({
      walkthroughId,
      floors,
      editsByAssetPage,
      authoritativeEditsByScope,
      recordAuthoritativeEdits,
      recordAuthoritativeEditAbsence,
      registerEditApplier,
      recordLocalRevision,
    }),
    [
      authoritativeEditsByScope,
      editsByAssetPage,
      floors,
      recordAuthoritativeEditAbsence,
      recordAuthoritativeEdits,
      registerEditApplier,
      recordLocalRevision,
      walkthroughId,
    ],
  );
  return (
    <ImportedPdfAnnotationEditContext.Provider value={value}>
      {children}
    </ImportedPdfAnnotationEditContext.Provider>
  );
}

export function importedPdfAnnotationEditScopeKey(
  scope: ImportedPdfAnnotationEditScopeIdentity,
) {
  return [
    scope.walkthroughId,
    scope.floorId,
    scope.assetId,
    scope.sourceAssetId,
    scope.pageIndex,
  ].join("\u0000");
}

function mergeImportedPdfAnnotationEditsBySource(
  current: AuthoritativeEditBySource,
  incoming: Iterable<
    readonly [string, PersistedImportedPdfAnnotationEdit | null]
  >,
) {
  const merged = new Map(current);
  for (const [sourceId, edit] of incoming) {
    const previous = merged.get(sourceId);
    if (
      edit === null ||
      previous === undefined ||
      previous === null ||
      edit.revision >= previous.revision
    ) {
      merged.set(sourceId, edit);
    }
  }
  return merged;
}

function parsePageKey(pageKey: string) {
  const separator = pageKey.lastIndexOf(":");
  if (separator <= 0) return null;
  const floorId = pageKey.slice(0, separator);
  const pageIndex = Number(pageKey.slice(separator + 1));
  if (!Number.isInteger(pageIndex) || pageIndex < 0) return null;
  return { floorId, pageIndex };
}

type EditSource = Pick<
  ImportedPdfAnnotationEditContextValue,
  "walkthroughId" | "floors" | "editsByAssetPage" | "authoritativeEditsByScope"
>;

/** One page's place in the file and its saved edits, or null when they can't be trusted. */
function pageEdits(context: EditSource, pageKey: string) {
  const page = parsePageKey(pageKey);
  if (
    !page ||
    !isImportedPdfAnnotationEditUuid(context.walkthroughId) ||
    !isImportedPdfAnnotationEditUuid(page.floorId)
  ) {
    return null;
  }
  const floor = context.floors.find((candidate) => candidate.id === page.floorId);
  if (!floor?.active_asset_id) return null;
  const asset = floor.floor_assets.find(
    (candidate) => candidate.id === floor.active_asset_id,
  );
  if (!asset || !isImportedPdfAnnotationEditUuid(asset.id)) return null;
  const sourceAssetId = asset.source_asset_id ?? asset.id;
  if (!isImportedPdfAnnotationEditUuid(sourceAssetId)) return null;
  const records = context.editsByAssetPage[`${asset.id}:${page.pageIndex}`] ?? [];
  const initialEdits: PersistedImportedPdfAnnotationEdit[] = [];
  const sourceIds = new Set<string>();
  for (const record of records) {
    if (
      record.walkthroughId !== context.walkthroughId ||
      record.floorId !== page.floorId ||
      record.assetId !== asset.id ||
      record.sourceAssetId !== sourceAssetId ||
      record.pageIndex !== page.pageIndex ||
      sourceIds.has(record.sourceId)
    ) {
      return null;
    }
    const parsed = parsePersistedImportedPdfAnnotationEdit(record);
    if (!parsed) return null;
    sourceIds.add(parsed.sourceId);
    initialEdits.push(parsed);
  }
  const scopeIdentity = {
    walkthroughId: context.walkthroughId,
    floorId: page.floorId,
    assetId: asset.id,
    sourceAssetId,
    pageIndex: page.pageIndex,
  };
  const editsBySource = mergeImportedPdfAnnotationEditsBySource(
    new Map(
    initialEdits.map((edit) => [edit.sourceId, edit]),
    ),
    context.authoritativeEditsByScope.get(
      importedPdfAnnotationEditScopeKey(scopeIdentity),
    ) ?? [],
  );
  return {
    scopeIdentity,
    edits: Array.from(editsBySource.values()).filter(
      (edit): edit is PersistedImportedPdfAnnotationEdit => edit !== null,
    ),
  };
}

/** Every page with saved edits of the PDF's own marks. */
function editsByPage(context: EditSource) {
  const pageKeys = new Set<string>();
  for (const floor of context.floors) {
    const prefix = `${floor.active_asset_id}:`;
    for (const key of Object.keys(context.editsByAssetPage)) {
      if (floor.active_asset_id && key.startsWith(prefix)) pageKeys.add(`${floor.id}:${key.slice(prefix.length)}`);
    }
  }
  for (const key of context.authoritativeEditsByScope.keys()) {
    const [, floorId, , , pageIndex] = key.split("\u0000");
    pageKeys.add(`${floorId}:${pageIndex}`);
  }
  return new Map(
    [...pageKeys].flatMap((pageKey) => {
      const edits = pageEdits(context, pageKey)?.edits;
      return edits?.length ? [[pageKey, edits] as const] : [];
    }),
  );
}

export function useImportedPdfAnnotationEditPageScope(
  pageKey: string,
): ImportedPdfAnnotationEditPageScope | null {
  const context = useContext(ImportedPdfAnnotationEditContext);
  return useMemo(() => {
    const page = context && pageEdits(context, pageKey);
    if (!page) return null;
    const { scopeIdentity, edits: initialEdits } = page;
    return {
      ...scopeIdentity,
      initialEdits,
      recordLocalRevision: (sourceId, from, to) => context.recordLocalRevision(scopeIdentity, sourceId, from, to),
      recordAuthoritativeEdits: (edits) =>
        context.recordAuthoritativeEdits(scopeIdentity, edits),
      recordAuthoritativeEditAbsence: (sourceId) =>
        context.recordAuthoritativeEditAbsence(scopeIdentity, sourceId),
      registerEditApplier: (apply) =>
        context.registerEditApplier(scopeIdentity, apply),
    };
  }, [context, pageKey]);
}
