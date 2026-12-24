"use client";

import { useEffect, useId, useRef, useState } from "react";
import { DIALOG_INPUT, DIALOG_LABEL, buttonClass } from "@/components/dialog-look";
import { HomeDialog } from "./home-dialog";

export type AskName = {
  title: string;
  label: string;
  /** The button's word, such as "Add" or "Rename". */
  action: string;
  initial?: string;
  placeholder?: string;
  onSave: (name: string) => void;
};

/** Survey's one-field box (dialogPrompts): asks for a name. */
export function HomeNameDialog({ title, label, action, initial = "", placeholder, onSave, onClose }: AskName & { onClose: () => void }) {
  const [name, setName] = useState(initial);
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    field.current?.focus({ preventScroll: true });
    field.current?.select();
  }, []);
  const save = () => {
    if (!name.trim()) return;
    onSave(name.trim());
    onClose();
  };
  return (
    <HomeDialog
      title={title}
      width={400}
      onClose={onClose}
      onSubmit={save}
      footer={
        <>
          <button type="button" className={buttonClass("ghost")} onClick={onClose}>Cancel</button>
          <button type="submit" className={buttonClass("primary")} disabled={!name.trim()}>{action}</button>
        </>
      }
    >
      <label htmlFor={id} className={DIALOG_LABEL}>{label}</label>
      <input ref={field} id={id} className={`mt-1.5 ${DIALOG_INPUT}`} value={name} maxLength={120} placeholder={placeholder}
        onChange={(event) => setName(event.target.value)} />
    </HomeDialog>
  );
}
