"use client";

import { useState, useSyncExternalStore } from "react";
import { readMarkSnapping, subscribeMarkSnapping, writeMarkSnapping } from "@/components/viewer/selection/mark-snapping";
import {
  readSnapAngle,
  readSnapContent,
  SNAP_ANGLE_CHOICES,
  writeSnapAngle,
  writeSnapContent,
} from "@/vendor/survey-viewer/src/utils/annotationPreferences.js";
import { Segment } from "./settings-controls-primitives";
import { PrefRow, PrefSwitch, SettingsSection } from "./settings-row-primitives";

/** Survey's Settings > Annotations, for the drawing settings Walkthru has.
 * They are kept on this device, as in Survey. */
export function AnnotationsSection() {
  const snapping = useSyncExternalStore(subscribeMarkSnapping, readMarkSnapping, () => true);
  const [snapContent, setSnapContent] = useState(readSnapContent);
  const [snapAngle, setSnapAngle] = useState(readSnapAngle);
  return (
    <SettingsSection title="Drawing" labelId="settings-drawing-heading">
      <PrefRow
        title="Snapping"
        titleId="settings-pref-snapping"
        description="Lines up marks with nearby annotations, pulls line ends onto other ends, and stops turns at right angles. Shift+S also turns it on and off. Hold Alt while dragging to skip it once."
      >
        <PrefSwitch checked={snapping} onChange={writeMarkSnapping} labelledBy="settings-pref-snapping" />
      </PrefRow>
      <PrefRow
        title="Snap to the drawing"
        titleId="settings-pref-snap-content"
        description="Pulls marks onto the lines and corners in the PDF itself."
      >
        <PrefSwitch
          checked={snapContent}
          onChange={(on) => setSnapContent(writeSnapContent(on))}
          labelledBy="settings-pref-snap-content"
        />
      </PrefRow>
      <PrefRow
        title="Shift snap angle"
        titleId="settings-pref-snap-angle"
        description="Hold Shift to keep lines, polygon sides and turns on these steps."
      >
        <Segment
          size="sm"
          labelledBy="settings-pref-snap-angle"
          value={String(snapAngle)}
          onChange={(angle) => setSnapAngle(writeSnapAngle(Number(angle)))}
          options={SNAP_ANGLE_CHOICES.map((degrees) => ({ id: String(degrees), label: `${degrees}°` }))}
        />
      </PrefRow>
    </SettingsSection>
  );
}
