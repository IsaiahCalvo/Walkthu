export type ToastType = "info" | "success" | "warn" | "error";
export type ToastOptions = {
  action?: { label: string; onClick: () => void; id?: string };
  onEvict?: () => void;
  duration?: number;
  id?: string;
  keep?: string;
  passThrough?: boolean;
};
export function showToast(message: string, type?: ToastType, options?: ToastOptions): string | null;
export function dismissToast(id: string | null | undefined): void;
export const TOAST_USER_DISMISS_EVENT: string;
