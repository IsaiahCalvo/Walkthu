// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import {
  ImportedPdfAnnotationEditProvider,
  useImportedPdfAnnotationEditPageScope,
} from "./pdf-imported-annotation-overlay-edit-context";

const WALKTHROUGH = "11111111-1111-4111-8111-111111111111";
const FLOOR = "22222222-2222-4222-8222-222222222222";
const ASSET = "33333333-3333-4333-8333-333333333333";
const SOURCE = "44444444-4444-4444-8444-444444444444";

function Provider({ children }: { children: ReactNode }) {
  return (
    <ImportedPdfAnnotationEditProvider
      walkthroughId={WALKTHROUGH}
      floors={[
        {
          id: FLOOR,
          active_asset_id: ASSET,
          floor_assets: [
            {
              id: ASSET,
              source_asset_id: SOURCE,
            },
          ],
        },
      ]}
      editsByAssetPage={{
        [`${ASSET}:2`]: [
          {
            walkthroughId: WALKTHROUGH,
            floorId: FLOOR,
            assetId: ASSET,
            sourceAssetId: SOURCE,
            pageIndex: 2,
            sourceId: "annotation-1",
            box: {
              leftPct: 0.1,
              topPct: 0.2,
              widthPct: 0.3,
              heightPct: 0.2,
            },
            rotationDeg: 0,
            hidden: false,
            revision: 3,
            updatedAt: "2026-07-15T12:00:00.000Z",
          },
        ],
      }}
    >
      {children}
    </ImportedPdfAnnotationEditProvider>
  );
}

function Scope({ pageKey }: { pageKey: string }) {
  const scope = useImportedPdfAnnotationEditPageScope(pageKey);
  return <output>{scope ? JSON.stringify(scope) : "none"}</output>;
}

describe("imported PDF annotation edit context", () => {
  it("resolves one exact viewer/page scope with its persisted edits", () => {
    render(
      <Provider>
        <Scope pageKey={`${FLOOR}:2`} />
      </Provider>,
    );

    expect(JSON.parse(screen.getByRole("status").textContent ?? "null")).toMatchObject({
      walkthroughId: WALKTHROUGH,
      floorId: FLOOR,
      assetId: ASSET,
      sourceAssetId: SOURCE,
      pageIndex: 2,
      initialEdits: [{ sourceId: "annotation-1", revision: 3 }],
    });
  });
});
