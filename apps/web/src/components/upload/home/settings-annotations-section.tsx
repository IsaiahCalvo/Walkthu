"use client";

import { useState, useSyncExternalStore } from "react";
import { readMarkSnapping, subscribeMarkSnapping, writeMarkSnapping } from "@/components/viewer/selection/mark-snapping";
import {
  readSnapAngle,
  readSnapContent,
  readTextboxAutoFit,
  readUnits,
  SNAP_ANGLE_CHOICES,
  writeSnapAngle,
  writeSnapContent,
  writeTextboxAutoFit,
  writeUnits,
} from "@/vendor/survey-viewer/src/utils/annotationPreferences.js";
import { usePhoneLayout } from "@/lib/phone-layout";
import { Segment } from "./settings-controls-primitives";
import { PrefRow, PrefSwitch, SettingsSection } from "./settings-row-primitives";

/** Survey's Settings > Annotations, for the drawing settings Walkthru has.
 * They are kept on this device, as in Survey. */
export function AnnotationsSection() {
  const snapping = useSyncExternalStore(subscribeMarkSnapping, readMarkSnapping, () => true);
  const [snapContent, setSnapContent] = useState(readSnapContent);
  const [snapAngle, setSnapAngle] = useState(readSnapAngle);
  const [units, setUnits] = useState(readUnits);
  const phone = usePhoneLayout();
  const [autoFit, setAutoFit] = useState(readTextboxAutoFit);
  return (
    <>
      <SettingsSection title="Drawing" labelId="settings-drawing-heading" line={false}>
        <PrefRow
          title="Snapping"
          titleId="settings-pref-snapping"
          description={`Lines up marks with nearby annotations, pulls line ends onto other ends, and stops turns at right angles.${
            // A phone has no Shift or Alt.
            phone ? "" : " Shift+S also turns it on and off. Hold Alt while dragging to skip it once."
          }`}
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
        {phone ? null : (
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
        )}
        <PrefRow
          title="Units"
          titleId="settings-pref-units"
          description="Where Set page scale and new blank documents start: feet and Letter, or metres and A4. Scales you have set stay as they are."
        >
          <Segment
            size="sm"
            labelledBy="settings-pref-units"
            value={units}
            onChange={(next) => setUnits(writeUnits(next))}
            options={[
              { id: "imperial", label: "Imperial" },
              { id: "metric", label: "Metric" },
            ]}
          />
        </PrefRow>
      </SettingsSection>
      <SettingsSection title="Text boxes" labelId="settings-text-boxes-heading">
        <PrefRow
          title="Fit text boxes to their text"
          titleId="settings-pref-text-fit"
          description={
            autoFit
              ? "A new box shrinks to fit what you type. Once you resize a box yourself, it keeps your size."
              : "Boxes keep the size you draw them. They only grow when the text needs more room."
          }
        >
          <PrefSwitch
            checked={autoFit}
            onChange={(on) => setAutoFit(writeTextboxAutoFit(on))}
            labelledBy="settings-pref-text-fit"
          />
        </PrefRow>
      </SettingsSection>
    </>
  );
}
