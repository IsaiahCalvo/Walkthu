export function applyToolBarHidden(hidden: boolean): void;
export function applyToolBarCompact(compact: boolean): void;
export function useToolBarHidden(): [boolean, (next: boolean | ((current: boolean) => boolean)) => void];
export function useToolBarCompact(): [boolean, (next: boolean | ((current: boolean) => boolean)) => void];
