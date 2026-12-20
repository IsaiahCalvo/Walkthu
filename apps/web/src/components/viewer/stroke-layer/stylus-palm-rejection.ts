export const PEN_LIFT_GRACE_MS = 350;

type Contact = { width?: number; height?: number };

/**
 * Survey's palm limit (vendor survey-viewer touchContact.js, from Drawboard
 * PDF): a touch contact 120 CSS px or more across is a resting hand. A
 * fingertip is about 15 to 50 px, and iOS reports its real size, so the old
 * 30 px limit refused every finger on an iPhone: no stroke, no measure, no
 * tap on a Node (KAL-959).
 */
export const PALM_CONTACT_MIN_PX = 120;

export function isPalmContact({ width = 0, height = 0 }: Contact): boolean {
  return width >= PALM_CONTACT_MIN_PX || height >= PALM_CONTACT_MIN_PX;
}

export function createStylusPalmGuard(now = () => performance.now()) {
  const pens = new Set<number>();
  let lastLift = -Infinity;
  return {
    penDown(pointerId: number) {
      pens.add(pointerId);
    },
    penEnd(pointerId: number) {
      if (pens.delete(pointerId)) lastLift = now();
    },
    reset() {
      if (pens.size) lastLift = now();
      pens.clear();
    },
    rejectsTouch(contact: Contact) {
      return pens.size > 0 || now() - lastLift < PEN_LIFT_GRACE_MS || isPalmContact(contact);
    },
  };
}
