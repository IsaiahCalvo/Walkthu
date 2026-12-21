// Survey's own rule for where a search query matches (Match case, Whole word),
// copied byte for byte into vendor/survey-viewer (KAL-966). Both apps count
// overlapping hits. Change it in Survey, then run scripts/sync-survey-viewer.mjs.
export { searchMatchLength, searchMatchStarts } from "@/vendor/survey-viewer/src/utils/searchMatchOptions";
