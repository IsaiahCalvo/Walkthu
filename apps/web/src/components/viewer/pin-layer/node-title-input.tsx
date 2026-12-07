"use client";

import { useId, type ComponentPropsWithRef } from "react";

const MAX_NODE_TITLE_LENGTH = 200;

export function NodeTitleInput({
  value,
  onValueChange,
  orderClassName,
  className,
  ...props
}: Omit<ComponentPropsWithRef<"input">, "value" | "onChange" | "maxLength"> & {
  value: string;
  onValueChange: (value: string) => void;
  orderClassName?: string;
}) {
  const limitId = useId();
  const atLimit = value.length >= MAX_NODE_TITLE_LENGTH;
  return (
    <div className={`flex min-w-0 flex-1 items-center gap-1 rounded focus-within:ring-2 focus-within:ring-[var(--focus)] ${orderClassName ?? ""}`}>
      <input
        {...props}
        className={className}
        value={value}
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
