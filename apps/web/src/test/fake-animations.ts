/**
 * jsdom has no Web Animations. The glides (lib/layout-glide.ts) do nothing
 * without them, so tests that check a glide install this small stand-in: it
 * records each animate() call and hands back an Animation-like object that a
 * test can finish or cancel.
 */
export type FakeAnimation = {
  id: string;
  node: Element;
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  currentTime: number;
  cancelled: boolean;
  onfinish: (() => void) | null;
  oncancel: (() => void) | null;
  cancel: () => void;
  finish: () => void;
};

type Animatable = HTMLElement & { __fakeAnimations?: FakeAnimation[] };

export function installFakeAnimations() {
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  const original = { animate: proto.animate, getAnimations: proto.getAnimations };
  const calls: FakeAnimation[] = [];
  proto.animate = function animate(
    this: Animatable,
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions = {},
  ) {
    const anim: FakeAnimation = {
      id: options.id ?? "",
      node: this,
      keyframes,
      options,
      currentTime: 0,
      cancelled: false,
      onfinish: null,
      oncancel: null,
      cancel() {
        if (anim.cancelled) return;
        anim.cancelled = true;
        anim.oncancel?.();
      },
      finish() {
        anim.onfinish?.();
      },
    };
    (this.__fakeAnimations ??= []).push(anim);
    calls.push(anim);
    return anim;
  };
  proto.getAnimations = function getAnimations(this: Animatable) {
    return (this.__fakeAnimations ?? []).filter((anim) => !anim.cancelled);
  };
  return {
    calls,
    on(node: Element) {
      return calls.filter((anim) => anim.node === node && !anim.cancelled);
    },
    restore() {
      proto.animate = original.animate;
      proto.getAnimations = original.getAnimations;
    },
  };
}

/** Stubs matchMedia so prefers-reduced-motion reads as `reduce`. */
export function setReducedMotion(reduce: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: reduce && query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      onchange: null,
      dispatchEvent: () => false,
    }),
  });
}
