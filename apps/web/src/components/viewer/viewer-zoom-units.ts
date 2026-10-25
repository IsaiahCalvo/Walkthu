import {PDF_DPI_FACTOR} from "./pdf-render-math";
// Retain the saved 96dpi canvas coordinates; Survey labels zoom in PDF points.
export const toSurveyZoom=(canvasScale:number)=>canvasScale*PDF_DPI_FACTOR;
export const fromSurveyZoom=(pointScale:number)=>pointScale/PDF_DPI_FACTOR;

export const VIEWER_PAGE_GAP=16*PDF_DPI_FACTOR;
export const canvasLengthToPoints=(pixels:number)=>pixels/PDF_DPI_FACTOR;
export const pointsToCanvasLength=(points:number)=>points*PDF_DPI_FACTOR;
