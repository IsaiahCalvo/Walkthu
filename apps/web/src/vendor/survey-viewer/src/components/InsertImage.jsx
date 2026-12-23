// Walkthru stand-in for Survey's src/components/InsertImage.jsx (KAL-990). An
// Image pin asks the open walk for a picture; pinned-tools-dock.tsx says how.
// Walkthru's own file, never synced.
let pick = null;

/** The open walk's way to pick a picture, or null when it closes. */
export function setImagePicker(next) {
  pick = next;
}

export function pickImageToInsert() {
  pick?.();
}
