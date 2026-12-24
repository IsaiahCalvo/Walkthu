import { prefersReducedMotion } from "@/lib/motion";

/**
 * Whether a closing rail keeps its open width while its panel slides back
 * under the strip. It does while the slide plays; under Reduce motion it
 * closes at once.
 */
export function railHoldsOpenWidth(open: boolean, leaving: boolean) {
  return open || (leaving && !prefersReducedMotion());
}
