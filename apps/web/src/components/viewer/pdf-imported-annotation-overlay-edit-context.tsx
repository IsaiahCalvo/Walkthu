"use client";

import {
  createContext,
  useContext,
  useMemo,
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

type ScopedEditRecord = PersistedImportedPdfAnnotationEdit & {
  walkthroughId: string;
  floorId: string;
  assetId: string;
  sourceAssetId: string;
  pageIndex: number;
};

type ImportedPdfAnnotationEditContextValue = {
  walkthroughId: string;
  floors: readonly FloorIdentity[];
  editsByAssetPage: Readonly<Record<string, readonly ScopedEditRecord[]>>;
};

export type ImportedPdfAnnotationEditPageScope = {
  walkthroughId: string;
  floorId: string;
  assetId: string;
  sourceAssetId: string;
  pageIndex: number;
  initialEdits: readonly PersistedImportedPdfAnnotationEdit[];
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
  const value = useMemo(
    () => ({ walkthroughId, floors, editsByAssetPage }),
    [editsByAssetPage, floors, walkthroughId],
  );
  return (
    <ImportedPdfAnnotationEditContext.Provider value={value}>
      {children}
    </ImportedPdfAnnotationEditContext.Provider>
  );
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
    return {
      walkthroughId: context.walkthroughId,
      floorId: page.floorId,
      assetId: asset.id,
      sourceAssetId,
      pageIndex: page.pageIndex,
      initialEdits,
    };
  }, [context, pageKey]);
}
