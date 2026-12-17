// Walkthru shim for Survey's src/utils/surveyAnalytics.js (KAL-953). The
// engine reports load timings to Survey's analytics; Walkthru keeps its own,
// so the event is dropped. Walkthru's own file, never synced.
export function trackSurveyAnalyticsEvent() {}
