"use client";

import type { ReactNode } from "react";
import { buttonClass, FIELD, PICK_OFF, PICK_ON, SELECT_FIELD } from "./home-control-classes";

export function SettingsBlock({
  title,
  sub,
  tone,
  showTopBorder = true,
  children,
}: {
  title: string;
  sub?: string;
  tone?: "danger";
  showTopBorder?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={`${showTopBorder ? "border-t " : ""}py-5 first:pt-0`}
      style={{ borderColor: "var(--rule)" }}
    >
      <h3
        className="mb-1 text-[15px] font-bold leading-[1.3] tracking-[-0.3px]"
        style={{ color: tone === "danger" ? "var(--danger-text)" : "var(--ink)" }}
      >
        {title}
      </h3>
      {sub ? (
        <p
          className="mb-3 max-w-[60ch] text-[12px] leading-[1.5]"
          style={{ color: "var(--ink-muted)" }}
        >
          {sub}
        </p>
      ) : null}
      {children}
    </section>
  );
}

export function FieldRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint: string;
  children: ReactNode;
}) {
  // Survey's field: a 12px label over its control, the hint beside it.
  return (
    <div className="py-2.5">
      <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2 text-[12px] leading-[1.4]">
        <span className="font-semibold" style={{ color: "var(--ink)" }}>
          {label}
        </span>
        <span style={{ color: "var(--ink-muted)" }}>{hint}</span>
      </div>
      <div className="flex flex-col gap-1.5">{children}</div>
    </div>
  );
}

export function FieldDesc({ children }: { children: ReactNode }) {
  return (
    <span
      className="text-[12px] leading-[1.5]"
      style={{ color: "var(--ink-muted)" }}
    >
      {children}
    </span>
  );
}

export function TextInput({
  value,
  onChange,
  type = "text",
  placeholder,
  readOnly,
}: {
  value: string;
  onChange: (v: string) => void;
  type?: "text" | "email";
  placeholder?: string;
  readOnly?: boolean;
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      readOnly={readOnly}
      className={`h-[34px] w-full max-w-[480px] rounded-[6px] px-2.5 text-[13px] ${FIELD}`}
      style={{
        background: "var(--bg-elev-2)",
        color: readOnly ? "var(--ink-muted)" : "var(--ink)",
        cursor: readOnly ? "default" : "text",
      }}
    />
  );
}

export function SelectInput({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`h-[34px] w-full max-w-[480px] rounded-[6px] px-2 text-[13px] ${SELECT_FIELD}`}
      style={{
        backgroundColor: "var(--bg-elev-2)",
        color: "var(--ink)",
      }}
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

export function Segment<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ id: T; label: string }>;
}) {
  // The chosen pick takes the app's one selected fill; the others hover and
  // press with the state tints (suite rules). w-fit: the field column is a
  // flex column, which would stretch the row and leave a wide empty cell.
  return (
    <div
      className="inline-flex w-fit self-start overflow-hidden rounded-[6px]"
      style={{
        background: "var(--paper-deep)",
        border: "1px solid var(--rule-strong)",
      }}
    >
      {options.map((o, i) => {
        const active = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.id)}
            className={`h-7 px-2.5 text-[12px] ${
              active
                ? `${PICK_ON} font-semibold`
                : PICK_OFF
            }`}
            style={{
              borderRight:
                i < options.length - 1 ? "1px solid var(--rule-strong)" : "0",
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  // A real switch: Tab reaches it, Space flips it, and ON is the coral
  // accent (suite rules), so it never reads as a white block.
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="group inline-flex items-center gap-3 text-left"
    >
      <span
        aria-hidden="true"
        className="relative inline-block shrink-0 rounded-full border transition-colors duration-[var(--motion-state,150ms)]"
        style={{
          width: 36,
          height: 20,
          background: checked ? "var(--accent)" : "var(--paper-deep)",
          borderColor: checked ? "var(--accent)" : "var(--edge)",
        }}
      >
        <span
          className="absolute rounded-full transition-transform duration-[var(--motion-state,150ms)] motion-reduce:transition-none"
          style={{
            top: 2,
            left: 2,
            width: 14,
            height: 14,
            background: checked ? "var(--on-accent)" : "var(--ink-muted)",
            transform: checked ? "translateX(16px)" : "translateX(0)",
          }}
        />
      </span>
      <span className="text-[13px]" style={{ color: "var(--ink)" }}>
        {label}
      </span>
    </button>
  );
}

export function SessionRow({
  device,
  meta,
  when,
  current = false,
  onRevoke,
}: {
  device: string;
  meta: string;
  when: string;
  current?: boolean;
  onRevoke?: () => void;
}) {
  return (
    <div
      className="grid items-center gap-5 py-3.5"
      style={{
        gridTemplateColumns: "1fr auto auto",
        borderBottom: "1px solid var(--rule)",
      }}
    >
      <div>
        <div
          className="text-[13px] font-semibold"
          style={{ color: "var(--ink)" }}
        >
          {device}
        </div>
        <div
          className="mt-1 text-[12px]"
          style={{ color: "var(--ink-quiet)" }}
        >
          {meta}
        </div>
      </div>
      {current ? (
        <span
          className="text-[12px]"
          style={{ color: "var(--accent)" }}
        >
          This device
        </span>
      ) : (
        <button
          type="button"
          onClick={onRevoke}
          className={buttonClass("ghost", "sm")}
        >
          Revoke
        </button>
      )}
      <span
        className="text-[12px]"
        style={{ color: "var(--ink-muted)" }}
      >
        {when}
      </span>
    </div>
  );
}
