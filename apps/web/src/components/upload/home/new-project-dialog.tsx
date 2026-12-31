"use client";

import { useEffect, useRef, useState } from "react";
import { DIALOG_INPUT, DIALOG_LABEL, buttonClass } from "@/components/dialog-look";
import { createSuiteProject } from "@/lib/suite/project-client";
import { PROJECT_NAME_MAX, type ProjectEntry } from "@/lib/suite/project-types";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { projectNameProblem } from "@/vendor/survey-home/home/projectNameRules.js";
import { ICON_BUTTON } from "./home-control-classes";
import { HomeDialog } from "./home-dialog";
import { HomeIcon } from "./home-icons";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

const isPdf = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

/** Survey's Create project box (CreateProjectModal): the name, and the PDFs
 * to start it with. The caller puts the files in once the project is made. */
export function NewProjectDialog({ onClose, onCreated }: {
  onClose: () => void;
  onCreated: (project: ProjectEntry, files: File[]) => void;
}) {
  const [name, setName] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  // Focused once the scrim has noted what opened it, so focus goes back.
  useEffect(() => field.current?.focus({ preventScroll: true }), []);

  function create() {
    if (busy || !name.trim()) return;
    const problem = projectNameProblem(name);
    if (problem) return setError(problem);
    setBusy(true);
    setError("");
    void createSuiteProject(name.trim()).then((project) => onCreated(project, files), (failure: unknown) => {
      setBusy(false);
      setError(failureWords("Could not create the project.", failure));
    });
  }

  return (
    <HomeDialog
      title="Create project"
      sub="Add PDFs now or start with an empty project."
      width={440}
      busy={busy}
      onClose={onClose}
      onSubmit={create}
      footer={
        <>
          <button type="button" className={buttonClass("ghost")} disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className={buttonClass("primary")} disabled={busy || !name.trim()} aria-busy={busy || undefined}>
            <BusyLabel busy={busy} doing="Creating project…">Create project</BusyLabel>
          </button>
        </>
      }
    >
      <label className="block">
        <span className={DIALOG_LABEL}>Project name</span>
        <input ref={field} className={`mt-1.5 ${DIALOG_INPUT}`} disabled={busy} required maxLength={PROJECT_NAME_MAX}
          value={name} onChange={(event) => { setName(event.target.value); setError(""); }} />
      </label>
      <div className="mt-4">
        <p className={`${DIALOG_LABEL} mb-1.5`}>PDF files (optional)</p>
        <button type="button" className={buttonClass("ghost")} disabled={busy} onClick={() => picker.current?.click()}>
          <HomeIcon name="plus" size={12} />
          {files.length ? "Add more PDFs" : "Choose PDFs"}
        </button>
        <input
          ref={picker}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          hidden
          aria-label="PDF files"
          onChange={(event) => {
            const picked = [...(event.target.files ?? [])];
            event.target.value = "";
            setError(picked.every(isPdf) ? "" : "Only PDF files can be added here.");
            setFiles((was) => [...was, ...picked.filter((file) => isPdf(file) &&
              !was.some((held) => held.name === file.name && held.size === file.size && held.lastModified === file.lastModified))]);
          }}
        />
        {files.length ? (
          <ul aria-label="PDFs to add" className="mt-2 divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
            {files.map((file, at) => (
              <li key={`${file.name}-${file.size}-${file.lastModified}`} className="flex min-h-[34px] items-center gap-2 text-[12px]">
                <HomeIcon name="document" size={13} />
                <span className="min-w-0 flex-1 truncate" data-tip={file.name}>{file.name}</span>
                <button type="button" aria-label={`Remove ${file.name}`} data-tip="Remove" className={ICON_BUTTON} disabled={busy}
                  onClick={() => setFiles((was) => was.filter((_, index) => index !== at))}><HomeIcon name="close" size={12} /></button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {error ? <p role="alert" className="mt-3.5 text-[13px] leading-[1.45] text-[var(--danger-text)]">{error}</p> : null}
    </HomeDialog>
  );
}
