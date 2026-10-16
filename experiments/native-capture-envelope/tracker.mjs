// Original MIT experiment. Canonical source/defaults and prior80-point variant stay unchanged.
import { VisualFeatureTracker, VISUAL_FEATURE_CONFIG as c } from '../visual-features/tracker.js';
import { replenish } from '../jsfeat-replenishment/tracker.mjs';

// Derived before data access from the existing30 current/shared support gate and
// original.5 track-retention ratio. This bounds dilution, not visual health.
export const REPLENISHMENT_QUOTA = Object.freeze({ minimumCurrentSupport: 30,
  futurePoolTarget: Math.floor(30 / c.minTrackRatio), initialSeedMaximum: c.maxFeatures });

/** Explicit experimental opt-in via constructing this class; never app default. */
export class QuotaReplenishingFeatureTracker extends VisualFeatureTracker {
  accept(frame) {
    const result = super.accept(frame);
    this.lastReplenishment = { added: 0, retained: result.tracks.length,
      futurePoolTarget: REPLENISHMENT_QUOTA.futurePoolTarget, deferredUntilFutureFlow: true };
    if (result.state === 'tracked') {
      const retained = this.previous.points;
      const vacancies = REPLENISHMENT_QUOTA.futurePoolTarget - retained.length;
      if (vacancies > 0) {
        // Reuse exact prior licensed FAST/cache/spacing/ranking semantics. Keep
        // only the deterministic prefix fitting the separately declared quota.
        const additions = replenish(this.previous.gray, frame.width, frame.height, retained).slice(0, vacancies);
        this.previous.points = [...retained, ...additions];
        this.lastReplenishment.added = additions.length;
      }
    }
    return result;
  }
}
