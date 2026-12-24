// Walkthru stand-in for Survey's src/utils/annotationCreationCommit.js
// (KAL-1000). The Hyperlink tool starts a mark from this; Walkthru makes its
// own mark from what comes out (hyperlink-tool.tsx). Walkthru's own file,
// never synced.
export const FABRIC_BASE_ENVELOPE = Object.freeze({ originX: 'left', originY: 'top', scaleX: 1, scaleY: 1, angle: 0 });

/** Survey stamps the open Module or Region on a new mark; Walkthru has neither. */
export const applyScope = (json, { selectedModuleId, stampRegionId, activeRegionId } = {}) => {
  if (selectedModuleId) json.moduleId = selectedModuleId;
  if (stampRegionId) json.regionId = activeRegionId;
  return json;
};
