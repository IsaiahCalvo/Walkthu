import { DIALOG_LABEL } from "@/components/dialog-look";

const LABEL = `${DIALOG_LABEL} mb-1.5 block`;

export const ORIENTATIONS = [
  { id: "portrait", label: "Portrait" },
  { id: "landscape", label: "Landscape" },
] as const;

/** One pick of a few, in a row. Survey's; the blank page window uses it too. */
export function ChoiceRow<T extends string>({ label, options, value, onChange, disabled }: {
  label: string;
  options: readonly { id: T; label: string }[];
  /** null: none is picked. */
  value: T | null;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div>
      <span className={LABEL} aria-hidden="true">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex gap-1.5">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={value === option.id}
            disabled={disabled}
            className="dialog-choice"
            onClick={() => onChange(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
