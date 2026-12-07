const POST_PEN_LIFT_MS = 350;

type Contact = {
  pointerId: number;
  pointerType: string;
  width: number;
  height: number;
};

export function createMarkupPointerGuard(now = Date.now) {
  let active: Contact | undefined;
  const fingers = new Set<number>();
  let penLift = -Infinity;

  return {
    down(contact: Contact): "start" | "replace" | "cancel" | "ignore" {
      if (contact.pointerType === "pen") {
        if (active?.pointerType === "pen") return "ignore";
        const replace = Boolean(active);
        active = contact;
        return replace ? "replace" : "start";
      }
      if (contact.pointerType === "touch") {
        if (contact.width > 30 || contact.height > 30) return "ignore";
        fingers.add(contact.pointerId);
        if (active?.pointerType === "pen" || now() - penLift < POST_PEN_LIFT_MS) return "ignore";
        if (fingers.size > 1) {
          if (active?.pointerType !== "touch") return "ignore";
          active = undefined;
          return "cancel";
        }
      }
      if (active) return "ignore";
      active = contact;
      return "start";
    },
    owns(pointerId: number) {
      return active?.pointerId === pointerId;
    },
    cancelForNavigation() {
      if (!active || active.pointerType === "pen") return false;
      active = undefined;
      return true;
    },
    end(pointerId: number, cancelled = false) {
      fingers.delete(pointerId);
      if (active?.pointerId !== pointerId) return "ignore";
      if (active.pointerType === "pen") penLift = now();
      active = undefined;
      return cancelled ? "discard" : "commit";
    },
    reset() {
      if (active?.pointerType === "pen") penLift = now();
      active = undefined;
      fingers.clear();
    },
  };
}
