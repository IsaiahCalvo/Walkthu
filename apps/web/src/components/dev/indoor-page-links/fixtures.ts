import {
  connectPageSide,
  type LinkPage,
  type PageLink,
} from "@/lib/indoor-page-links";

export const DEMO_PAGES: LinkPage[] = [
  {
    key: "plan-level-1:0",
    floorId: "plan-level-1",
    assetId: "fixture-level-1-v1",
    pageIndex: 0,
    title: "West wing · upper",
    sheetNumber: 1,
    physicalFloorId: "level-1",
    physicalFloorLabel: "Level 1",
  },
  {
    key: "plan-level-1:1",
    floorId: "plan-level-1",
    assetId: "fixture-level-1-v1",
    pageIndex: 1,
    title: "East wing · upper",
    sheetNumber: 2,
    physicalFloorId: "level-1",
    physicalFloorLabel: "Level 1",
  },
  {
    key: "plan-level-1:2",
    floorId: "plan-level-1",
    assetId: "fixture-level-1-v1",
    pageIndex: 2,
    title: "West wing · lower",
    sheetNumber: 3,
    physicalFloorId: "level-1",
    physicalFloorLabel: "Level 1",
  },
  {
    key: "plan-level-1:3",
    floorId: "plan-level-1",
    assetId: "fixture-level-1-v1",
    pageIndex: 3,
    title: "East wing · lower",
    sheetNumber: 4,
    physicalFloorId: "level-1",
    physicalFloorLabel: "Level 1",
  },
  {
    key: "plan-level-2:0",
    floorId: "plan-level-2",
    assetId: "fixture-level-2-v1",
    pageIndex: 0,
    title: "Meeting rooms",
    sheetNumber: 5,
    physicalFloorId: "level-2",
    physicalFloorLabel: "Level 2",
  },
  {
    key: "unassigned-plan:0",
    floorId: "unassigned-plan",
    assetId: "fixture-unassigned-v1",
    pageIndex: 0,
    title: "Annex · unassigned",
    sheetNumber: 6,
    physicalFloorId: null,
    physicalFloorLabel: null,
  },
];
export function demoLinks(complete = false): PageLink[] {
  let links = connectPageSide(
    DEMO_PAGES,
    [],
    DEMO_PAGES[0].key,
    "right",
    DEMO_PAGES[1].key,
  );
  links = connectPageSide(
    DEMO_PAGES,
    links,
    DEMO_PAGES[1].key,
    "bottom",
    DEMO_PAGES[3].key,
  );
  if (complete) {
    links = connectPageSide(
      DEMO_PAGES,
      links,
      DEMO_PAGES[3].key,
      "left",
      DEMO_PAGES[2].key,
    );
    links = connectPageSide(
      DEMO_PAGES,
      links,
      DEMO_PAGES[2].key,
      "top",
      DEMO_PAGES[0].key,
    );
  }
  return links;
}
