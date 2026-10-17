import type { IndoorTrackingSnapshot } from "/workspace/scratch/indoor-runtime/packages/shared/src/indoor/types";
import type { TranslationDirection } from "/workspace/scratch/indoor-runtime/packages/shared/src/indoor/translation-direction";

/** A display vector under the existing two-fix similarity assumption; no yaw,
 * compass, walking classification or calibrated angular error is inferred. */
export function registeredMovementVector(snapshot: IndoorTrackingSnapshot,
  direction: TranslationDirection | null): { x: number; y: number } | null {
  const pose = snapshot.localPose, page = snapshot.pageEstimate;
  if (snapshot.mode !== "tracking" || snapshot.state !== "estimated" || snapshot.registrationProgress !== "registered" ||
    !pose || !page || direction?.state !== "conditional" || !direction.unitVector || !direction.frame || !direction.to ||
    direction.qualification !== "conditional-device-translation" ||
    direction.to.eventId !== pose.eventId || direction.frame.providerId !== pose.providerId ||
    direction.frame.frameId !== pose.frameId || direction.frame.frameEpoch !== pose.frameEpoch ||
    direction.frame.horizontalHandedness !== pose.horizontalHandedness ||
    !Number.isFinite(snapshot.atSessionMs) || !Number.isFinite(direction.to.receivedSessionMs) ||
    snapshot.atSessionMs < direction.to.receivedSessionMs || snapshot.atSessionMs - direction.to.receivedSessionMs > 1000) return null;
  const registration = page.registration;
  if (registration.documentId !== page.documentId || registration.assetId !== page.assetId ||
    registration.pageIndex !== page.pageIndex || registration.width !== page.width || registration.height !== page.height ||
    registration.providerYSign !== (pose.horizontalHandedness === "right-handed-up" ? -1 : 1) ||
    ![registration.a, registration.b, page.width, page.height, direction.unitVector.x, direction.unitVector.y].every(Number.isFinite) ||
    page.width <= 0 || page.height <= 0) return null;
  const { x, y } = direction.unitVector;
  const dx = registration.a*x - registration.b*y*registration.providerYSign;
  const dy = registration.b*x + registration.a*y*registration.providerYSign;
  const length = Math.hypot(dx, dy);
  return Number.isFinite(length) && length > 0 ? { x: dx/length, y: dy/length } : null;
}
