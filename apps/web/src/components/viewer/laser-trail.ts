// Laser pointer (Nightly, flag "laser-pointer"): Survey's own
// utils/laserTrail.js, mirrored (KAL-966). Change it in Survey.
import type { LaserPoint } from "@/vendor/survey-viewer/src/utils/laserTrail.js";

export * from "@/vendor/survey-viewer/src/utils/laserTrail.js";
export type { LaserPoint };

export type LaserStroke = {
  id: string;
  points: LaserPoint[];
  /** null while the stroke is still being drawn. */
  endedAt: number | null;
};
