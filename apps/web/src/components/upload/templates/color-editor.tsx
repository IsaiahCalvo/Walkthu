import type { ReactNode } from "react";

export function ColorEditor({
  value,
  onChange,
  swatches,
  allowEmpty = false,
  emptyLabel = "Auto",
}: {
  value: string;
  onChange: (next: string) => void;
  swatches: readonly string[];
  allowEmpty?: boolean;
  emptyLabel?: string;
}) {
  const isEmpty = value === "";
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {allowEmpty ? (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label={emptyLabel}
            data-tip={emptyLabel}
            className="flex h-6 w-6 items-center justify-center rounded-full border-2"
            style={{
              borderColor: isEmpty ? "var(--ink)" : "var(--rule-strong)",
              outline: isEmpty ? "1px solid var(--ink)" : "1px solid var(--rule)",
              background:
                "linear-gradient(45deg, var(--paper) 47%, var(--accent) 47%, var(--accent) 53%, var(--paper) 53%)",
            }}
          />
        ) : null}
        {swatches.map((c) => {
          const active = !isEmpty && value.toLowerCase() === c.toLowerCase();
          return (
            <button
              key={c}
              type="button"
              onClick={() => onChange(c)}
              aria-label={c}
              aria-pressed={active}
              data-tip={c}
              // Suite rule: a swatch never gets a hover or press fill over the
              // user's colour; it gets a ring instead.
              data-plain-states=""
              className="h-6 w-6 cursor-pointer rounded-full border-2 transition-shadow duration-[var(--motion-state)] ease-[var(--ease-state)] hover:shadow-[0_0_0_2px_var(--edge)]"
              style={{
                background: c,
                borderColor: active ? "var(--ink)" : "var(--paper)",
                outline: active ? "1px solid var(--ink)" : "1px solid var(--rule)",
              }}
            />
          );
        })}
        <label
          className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-dashed"
          style={{ borderColor: "var(--rule-strong)" }}
          data-tip="Custom color"
        >
          <input
            type="color"
            value={isEmpty ? "#000000" : value}
            onChange={(e) => onChange(e.target.value)}
            className="h-0 w-0 opacity-0"
          />
          <svg
            viewBox="0 0 16 16"
            className="h-3 w-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            style={{ color: "var(--ink-muted)" }}
          >
            <path d="M3 13 L13 3 M10 3 H13 V6" />
          </svg>
        </label>
      </div>
      <input
        type="text"
        value={value}
        placeholder={allowEmpty ? "auto · paste hex" : "#000000 — paste hex"}
        onChange={(e) => onChange(e.target.value.trim())}
        spellCheck={false}
        className="rounded-[6px] border bg-transparent px-2 py-1 text-[12px] focus:outline-none"
        style={{ borderColor: "var(--rule)", color: "var(--ink)" }}
      />
    </div>
  );
}

export function ColorPreviewSwatch({ value }: { value: string }) {
  const isTransparent = value.trim() === "";
  return (
    <span
      className="h-4 w-4 rounded-full border"
      style={{
        background: isTransparent
          ? "linear-gradient(45deg, transparent 46%, var(--accent) 46%, var(--accent) 54%, transparent 54%)"
          : value,
        borderColor: isTransparent ? "var(--rule-strong)" : "var(--paper)",
        outline: "1px solid var(--rule-strong)",
      }}
    />
  );
}

export function CollapsibleSection({
  label,
  open,
  onToggle,
  preview,
  disabled = false,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  preview?: ReactNode;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left pointer-coarse:min-h-[44px] phone:min-h-[44px] aria-disabled:cursor-not-allowed"
        aria-disabled={disabled}
      >
        <span
          className="text-[11px] font-semibold"
          style={{ color: "var(--ink-quiet)" }}
        >
          {label}
        </span>
        <span className="flex items-center gap-2">
          {preview}
          <svg
            viewBox="0 0 16 16"
            aria-hidden="true"
            className="h-3 w-3 transition-transform"
            style={{
              color: "var(--ink-muted)",
              opacity: disabled ? 0.35 : 1,
              transform: open ? "rotate(180deg)" : "rotate(0deg)",
            }}
          >
            <path
              d="M4 6 L8 10 L12 6"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>
      {open ? (
        <div
          className="border-t px-3 py-2"
          style={{ borderColor: "var(--rule)" }}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
