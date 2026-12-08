import { describe, expect, it } from "vitest";
import { LOOSE_SURVEY_DOCUMENTS, isLooseSurveyDocuments, surveyLibraryDocumentUrl, assetCount, assetRows, filterAssets, otherAppAssets, plotDrawingUrl, surveyDocumentUrl } from "./projectAssets";

const PROJECT = "11111111-1111-4111-8111-111111111111";
const DOC = "22222222-2222-4222-8222-222222222222";
const JOB = "33333333-3333-4333-8333-333333333333";

describe("project assets on the phone", () => {
  it("reads Survey documents and Plot drawings from the suite asset list", () => {
    const lists = otherAppAssets({
      documents: [{ id: DOC, name: "Level 1 plan", project_item_ids: [] }, { id: "nope", name: "Bad id" }],
      walkthroughs: [],
      plot_jobs: [{ id: JOB, name: "  ", sheets: [] }],
    });
    expect(lists.surveyDocuments).toEqual([{ id: DOC, name: "Level 1 plan" }]);
    expect(lists.plotDrawings).toEqual([{ id: JOB, name: "Untitled" }]);
  });

  it("gives empty lists for a missing or odd answer", () => {
    expect(otherAppAssets(null)).toEqual({ surveyDocuments: [], plotDrawings: [] });
    expect(assetRows({ not: "a list" })).toEqual([]);
  });

  it("opens each in its own app on the same release channel", () => {
    expect(surveyDocumentUrl("stable", PROJECT, DOC)).toBe(`https://survey.kalvoe.com/?project=${PROJECT}&doc=${DOC}`);
    expect(surveyDocumentUrl("nightly", PROJECT, DOC)).toContain("https://survey-nightly.kalvoe.com/");
    expect(plotDrawingUrl("stable", PROJECT, JOB)).toBe(`https://plot.kalvoe.com/?nightly=0&project=${PROJECT}&job=${JOB}`);
  });

  it("filters every list by the search words", () => {
    const lists = {
      walks: [{ id: DOC, name: "Lobby walk" }],
      surveyDocuments: [{ id: DOC, name: "Lobby cameras" }, { id: JOB, name: "Roof" }],
      plotDrawings: [{ id: JOB, name: "Riser" }],
    };
    const shown = filterAssets(lists, " lobby ");
    expect(assetCount(shown)).toBe(2);
    expect(shown.plotDrawings).toEqual([]);
    expect(filterAssets(lists, "")).toBe(lists);
  });

  it("opens a Survey document outside any project from its library link", () => {
    expect(surveyLibraryDocumentUrl("stable", DOC)).toBe(`https://survey.kalvoe.com/?docId=${DOC}`);
    expect(isLooseSurveyDocuments(LOOSE_SURVEY_DOCUMENTS.id)).toBe(true);
    expect(isLooseSurveyDocuments(PROJECT)).toBe(false);
    expect(assetRows([{ id: LOOSE_SURVEY_DOCUMENTS.id, name: "x" }])).toEqual([]);
  });
});
