"use client";

import { useState, type ChangeEvent, type RefObject } from "react";
import { TOAST_ACTION, TOAST_ERROR } from "../../toast-look";
import { StackedToast } from "../../toast-stack";

const MAX_MEDIA_FILES = 10;

// The picker cannot enforce a file count. Reject the batch before any
// upload starts, so choosing again cannot duplicate the first ten files.
export function MediaFileInput({ inputRef, onChange }: {
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const [rejected, setRejected] = useState(0);
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        className="hidden"
        aria-hidden
        onChange={(event) => {
          const count = event.currentTarget.files?.length ?? 0;
          if (count > MAX_MEDIA_FILES) {
            event.currentTarget.value = "";
            setRejected(count);
            return;
          }
          setRejected(0);
          if (count) onChange(event);
        }}
      />
      <StackedToast show={rejected > 0} kind="error" clockKey={rejected} onDone={() => setRejected(0)}>
        <div className={TOAST_ERROR} role="alert">
          <span className="min-w-0">None of the {rejected} files were added. Choose up to {MAX_MEDIA_FILES} at a time.</span>
          <button type="button" className={TOAST_ACTION} onClick={() => setRejected(0)}>Dismiss</button>
        </div>
      </StackedToast>
    </>
  );
}
