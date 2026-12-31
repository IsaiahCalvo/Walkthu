import { useRef, useState, type FormEvent } from "react";
import { categoryTypeProblem, cleanTypeName, type CategoryType } from "@/lib/category-types";
import { HomeIcon } from "../home/home-icons";
import { SortableRow, SortableRows } from "../home/home-sortable";

const newId = () => crypto.randomUUID();

/**
 * The Types under an open Category (Camera: PTZ, Fisheye), one line each as
 * Survey's checklist lines: a handle, the name (a press edits it) and a cross.
 * The field at the end adds one on Enter. Each change saves the whole list.
 */
export function CategoryTypesList({ categoryName, types, readOnly = false, onChange }: {
  categoryName: string;
  types: CategoryType[];
  readOnly?: boolean;
  onChange: (types: CategoryType[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const add = (event?: FormEvent) => {
    event?.preventDefault();
    if (!draft.trim()) {
      setProblem(null);
      return;
    }
    const reason = categoryTypeProblem(types, draft);
    setProblem(reason);
    if (reason) return;
    onChange([...types, { id: newId(), name: cleanTypeName(draft) }]);
    setDraft("");
  };
  return (
    <div data-testid="category-types" className="bg-[var(--paper-deep)] pb-3 pl-[26px] pr-3.5 pt-1.5 phone:pl-3">
      {types.length === 0 && readOnly ? (
        <p className="py-1 text-[11px] text-[var(--ink-muted)]">No Types.</p>
      ) : null}
      <SortableRows ids={types.map(({ id }) => id)} onReorder={(ids) => onChange(ids.map((id) => types.find((type) => type.id === id)!))}>
        {types.map((type) => (
          <SortableRow key={type.id} id={type.id} name={type.name} disabled={readOnly || types.length < 2}>
            {(handle) => (
              <div className="flex min-h-8 items-center gap-1.5 border-b border-dashed border-b-[var(--rule)] bg-[var(--paper-deep)] pointer-coarse:min-h-11">
                <span className="grid w-6 shrink-0 place-items-center">{handle}</span>
                {readOnly ? <span className="min-w-0 flex-1 truncate text-[12px] text-[var(--ink)]">{type.name}</span> : (
                  <TypeName
                    key={type.name}
                    type={type}
                    problemOf={(name) => categoryTypeProblem(types, name, type.id)}
                    onRename={(name) => onChange(types.map((row) => (row.id === type.id ? { ...row, name } : row)))}
                  />
                )}
                {readOnly ? null : (
                  <button
                    type="button"
                    aria-label={`Delete ${type.name}`}
                    data-tip="Delete"
                    data-tip-side="below"
                    onClick={() => {
                      onChange(types.filter(({ id }) => id !== type.id));
                      field.current?.focus({ preventScroll: true });
                    }}
                    className="home-icon-btn grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-[6px] text-[var(--ink-muted)] hover:text-[var(--ink)] pointer-coarse:h-11 pointer-coarse:w-11"
                  ><HomeIcon name="close" size={12} /></button>
                )}
              </div>
            )}
          </SortableRow>
        ))}
      </SortableRows>
      {readOnly ? null : (
        <form onSubmit={add} className="flex min-h-8 items-center gap-1.5 pt-1.5">
          <span className="w-9 shrink-0 text-[11px] text-[var(--ink-muted)]">Types</span>
          <input
            ref={field}
            value={draft}
            aria-label={`Add a Type to ${categoryName}`}
            aria-invalid={problem ? true : undefined}
            placeholder={types.length ? "Add a Type" : "Add a Type, such as PTZ"}
            onChange={(event) => {
              setDraft(event.target.value);
              setProblem(null);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              event.stopPropagation();
              setDraft("");
              setProblem(null);
            }}
            onBlur={() => add()}
            className="h-6 min-w-[100px] flex-1 rounded-none border-0 border-b border-dashed border-b-[var(--rule-strong)] bg-transparent px-0.5 text-[12px] outline-none focus:border-solid focus:border-b-[var(--ink-muted)] text-[var(--ink)] placeholder:text-[var(--ink-muted)] pointer-coarse:h-9 phone:text-[16px]"
          />
        </form>
      )}
      {problem ? <p role="alert" className="pt-1 text-[11px] text-[var(--danger-text)]">{problem}</p> : null}
    </div>
  );
}

/** One Type's name, always a field: Enter or leaving saves, Escape keeps the
 * old name, and an empty or taken name goes back to it and says why. */
function TypeName({ type, problemOf, onRename }: { type: CategoryType; problemOf: (name: string) => string | null; onRename: (name: string) => void }) {
  const [name, setName] = useState(type.name);
  const [problem, setProblem] = useState<string | null>(null);
  const leave = () => {
    const next = cleanTypeName(name);
    if (!next || next === type.name) {
      setName(type.name);
      return;
    }
    const reason = problemOf(next);
    setProblem(reason);
    if (reason) setName(type.name);
    else onRename(next);
  };
  return (
    <span className="min-w-0 flex-1">
      <input
        value={name}
        aria-label={`Type name, ${type.name}`}
        aria-invalid={problem ? true : undefined}
        onChange={(event) => {
          setName(event.target.value);
          setProblem(null);
        }}
        onBlur={leave}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          else if (event.key === "Escape") {
            event.stopPropagation();
            setName(type.name);
          }
        }}
        className="h-6 w-full min-w-0 truncate rounded-none border-0 border-b border-b-transparent bg-transparent px-0.5 text-[12px] outline-none focus:border-b-[var(--ink-muted)] text-[var(--ink)] pointer-coarse:h-9 phone:text-[16px]"
      />
      {problem ? <span role="alert" className="block pb-1 text-[11px] text-[var(--danger-text)]">{problem}</span> : null}
    </span>
  );
}
