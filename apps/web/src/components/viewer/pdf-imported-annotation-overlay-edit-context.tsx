"use client";

import {
  useCallback,
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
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

type ImportedPdfAnnotationEditScopeIdentity = {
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
  recordAuthoritativeEdits: (
    scope: ImportedPdfAnnotationEditScopeIdentity,
    edits: readonly PersistedImportedPdfAnnotationEdit[],
  ) => void;
  recordAuthoritativeEditAbsence: (
    scope: ImportedPdfAnnotationEditScopeIdentity,
    sourceId: string,
  ) => void;
};

export type ImportedPdfAnnotationEditPageScope =
  ImportedPdfAnnotationEditScopeIdentity & {
  initialEdits: readonly PersistedImportedPdfAnnotationEdit[];
  recordAuthoritativeEdits?: (
    edits: readonly PersistedImportedPdfAnnotationEdit[],
  ) => void;
  recordAuthoritativeEditAbsence?: (sourceId: string) => void;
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
  const value = useMemo(
    () => ({
      walkthroughId,
      floors,
      editsByAssetPage,
      authoritativeEditsByScope,
      recordAuthoritativeEdits,
      recordAuthoritativeEditAbsence,
    }),
    [
      authoritativeEditsByScope,
      editsByAssetPage,
      floors,
      recordAuthoritativeEditAbsence,
      recordAuthoritativeEdits,
      walkthroughId,
    ],
  );
  return (
    <ImportedPdfAnnotationEditContext.Provider value={value}>
      {children}
    </ImportedPdfAnnotationEditContext.Provider>
  );
}

function importedPdfAnnotationEditScopeKey(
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

export function useImportedPdfAnnotationEditPageScope(
  pageKey: string,
): ImportedPdfAnnotationEditPageScope | null {
  const context = useContext(ImportedPdfAnnotationEditContext);
  return useMemo(() => {
    const page = parsePageKey(pageKey);
    if (
      !context ||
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
      ...scopeIdentity,
      initialEdits: Array.from(editsBySource.values()).filter(
        (edit): edit is PersistedImportedPdfAnnotationEdit => edit !== null,
      ),
      recordAuthoritativeEdits: (edits) =>
        context.recordAuthoritativeEdits(scopeIdentity, edits),
      recordAuthoritativeEditAbsence: (sourceId) =>
        context.recordAuthoritativeEditAbsence(scopeIdentity, sourceId),
    };
  }, [context, pageKey]);
}
