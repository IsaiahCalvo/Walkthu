export const SELECT_MODE_OPTIONS = Object.freeze([
  Object.freeze({ tool: 'select', mode: 'rectangle', label: 'Rectangle Select', hint: 'V' }),
  Object.freeze({ tool: 'select', mode: 'lasso', label: 'Lasso Select', hint: 'Alt+V' }),
  Object.freeze({ tool: 'text-select', mode: 'text', label: 'Text Select', hint: 'Shift+V' }),
]);

export const SELECT_MODE_STORAGE_KEY = 'lastSelectMode';

const isSelectMode = (mode) => SELECT_MODE_OPTIONS.some((option) => option.mode === mode);
const isPersistableSelectMode = (mode) => mode === 'rectangle' || mode === 'lasso';

export function getSelectModeIconName(mode = 'rectangle') {
  if (mode === 'lasso') return 'lassoSelect';
  if (mode === 'text') return 'textSelect';
  return 'selectCursor';
}

export function loadSelectMode(storage) {
  try {
    const store = storage ?? globalThis.localStorage;
    const stored = store?.getItem?.(SELECT_MODE_STORAGE_KEY);
    if (isPersistableSelectMode(stored)) return stored;
    if (stored === 'text') store?.removeItem?.(SELECT_MODE_STORAGE_KEY);
    return 'rectangle';
  } catch (_) {
    return 'rectangle';
  }
}

export function saveSelectMode(mode, storage) {
  if (!isSelectMode(mode) || !isPersistableSelectMode(mode)) return;
  try {
    (storage ?? globalThis.localStorage)?.setItem?.(SELECT_MODE_STORAGE_KEY, mode);
  } catch (_) {
    // Storage may be blocked in private browsing; the in-memory mode still works.
  }
}
