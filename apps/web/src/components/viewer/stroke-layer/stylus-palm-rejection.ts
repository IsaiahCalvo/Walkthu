export const PEN_LIFT_GRACE_MS = 350;

type Contact = { width?: number; height?: number };

export function isPalmContact({ width = 0, height = 0 }: Contact): boolean {
  return width > 30 || height > 30;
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
