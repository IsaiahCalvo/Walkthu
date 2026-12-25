"use client";

import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  type ComponentPropsWithRef,
  type Ref,
} from "react";
import { focusAfterFingerUp } from "@/lib/focus-after-finger-up";
import { useIsReadonly } from "../viewer-mode";

const MAX_NODE_TITLE_LENGTH = 200;

export function NodeTitleInput({
  value,
  onValueChange,
  orderClassName,
  className,
  autoFocus,
  ref,
  ...props
}: Omit<ComponentPropsWithRef<"input">, "value" | "onChange" | "maxLength"> & {
  value: string;
  onValueChange: (value: string) => void;
  orderClassName?: string;
}) {
  const limitId = useId();
  const readonly = useIsReadonly();
  const atLimit = value.length >= MAX_NODE_TITLE_LENGTH;
  const own = useRef<HTMLInputElement | null>(null);
  const setRef = useCallback(
    (el: HTMLInputElement | null) => {
      own.current = el;
      assignRef(ref, el);
    },
    [ref],
  );
  // Not the autoFocus attribute: a fresh Node opens from a finger press, and
  // focusing under the finger freezes iPhone WebKit (focus-after-finger-up).
  useLayoutEffect(() => {
    if (!autoFocus || !own.current) return;
    return focusAfterFingerUp(own.current);
    // Mount only, as the autoFocus attribute behaves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className={`flex min-w-0 flex-1 items-center gap-1 rounded focus-within:ring-2 focus-within:ring-[var(--focus)] ${orderClassName ?? ""}`}>
      <input
        {...props}
        ref={setRef}
        className={className}
        value={value}
        readOnly={readonly || props.readOnly}
        maxLength={MAX_NODE_TITLE_LENGTH}
        aria-describedby={atLimit ? limitId : undefined}
        onChange={(event) => {
          const raw = event.currentTarget.value;
          let clipped = raw.slice(0, MAX_NODE_TITLE_LENGTH);
          // A pasted supplementary character can straddle the limit.
          if (clipped.length < raw.length) clipped = clipped.replace(/[\uD800-\uDBFF]$/, "");
          onValueChange(clipped);
        }}
      />
      {atLimit ? (
        <small id={limitId} role="status" className="shrink-0 text-[10px] text-[var(--warn)]">
          {value.length}/{MAX_NODE_TITLE_LENGTH}
        </small>
      ) : null}
    </div>
  );
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") ref(value);
  else if (ref) (ref as { current: T | null }).current = value;
}
