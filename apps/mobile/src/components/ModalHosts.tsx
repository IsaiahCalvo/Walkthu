// The app's toasts and dialogs, shown inside a native Modal (the camera, the
// media viewer, the PDF editor, a SheetModal). A native Modal covers the root
// hosts in App.tsx, so a toast or a confirm asked for from inside one would
// land behind it; this pair takes over while the Modal is up (hostStack.ts)
// and hands back when it closes.
import { ToastHost } from "./Toast";
import { DialogHost } from "./Dialog";
import { dialogStore } from "./dialogStore";
import { handleBack } from "@/lib/backStack";

export function ModalHosts({ toastTop = 0 }: {
  /**
   * Points below the safe area where toasts start: under the Modal's own top
   * bar. "keep": where the screen under it shows them (a sheet, which keeps
   * the screen's bar in view), so a toast doesn't jump when the sheet closes.
   */
  toastTop?: number | "keep";
}) {
  return (
    <>
      <ToastHost top={toastTop} />
      <DialogHost />
    </>
  );
}

/**
 * A native Modal's Android Back: an open dialog answers Cancel first (Back
 * never reaches the app's Back stack while a Modal is up), else the Modal's
 * own close.
 */
export function modalBack(close: () => void): () => void {
  return () => {
    if (dialogStore.current()) handleBack();
    else close();
  };
}
