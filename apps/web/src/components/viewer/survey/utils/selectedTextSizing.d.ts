export type TextMeasureRequest = {
  text: string;
  innerWidth?: number;
  fontSize: number;
  fontFamily: string;
  fontWeight: string;
  fontStyle: string;
  lineHeight: number;
  plainGlyphs?: boolean;
  query?: string;
};
export type TextMeasure = (request: TextMeasureRequest) => number | null;
export type SurveyCalloutTextBox = {
  text: string;
  textBoxPosition: { x: number; y: number };
  textBoxWidth: number;
  textBoxHeight: number;
  knee: { x: number; y: number } | null;
  arrowTip: { x: number; y: number } | null;
  style: {
    fontSize: number;
    fontFamily: string;
    bold?: boolean;
    italic?: boolean;
  };
};
export function measureTextLayoutHeight(
  request: TextMeasureRequest,
): number | null;
export function fittedTextBoxHeight(args: {
  text: string;
  width: number;
  height: number;
  padY: number;
  font: Omit<TextMeasureRequest, "text" | "innerWidth">;
  measure: TextMeasure;
}): number | null;
export function refitCalloutToText(
  callout: SurveyCalloutTextBox,
  size: { width: number; height: number },
  measure: TextMeasure,
  options?: { before?: SurveyCalloutTextBox | null },
): SurveyCalloutTextBox;
