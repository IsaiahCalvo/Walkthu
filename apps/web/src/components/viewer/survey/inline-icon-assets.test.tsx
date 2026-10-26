import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { SurveyIcon } from "./SurveyIcon";

it("renders the Survey mask icons without waiting for a second image request", () => {
  for (const name of ["selectGroup", "selectCursor", "lassoSelect", "textSelect", "shapes", "pan", "highlighter"]) {
    const html = renderToString(<SurveyIcon name={name} />);
    expect(html).toContain("data:image/svg+xml,");
    expect(html).not.toContain("/survey-icons/");
  }
});
