// Walkthru stand-in for Survey's src/components/dialogPrompts.jsx (KAL-1001):
// its PromptModal and usePromptDialog, word for word, on Walkthru's dialog
// card. Survey's file also holds useConfirmDialog, which would pull in its
// Home and sign-in; Walkthru has its own. Walkthru's own file, never synced.
import { useCallback, useEffect, useRef, useState } from 'react';
import DialogCard, { DIALOG_FIELD_STYLE, DIALOG_LABEL_STYLE } from './DialogCard.jsx';

/**
 * Themed stand-in for native `prompt()`.
 *
 * Resolves through `onSubmit(value)` on confirm (value may be an empty string,
 * exactly like `prompt()` returning '') and `onCancel()` on dismissal, so the
 * "user typed nothing but pressed OK" case stays distinguishable from
 * "user cancelled" — the lock flow depends on that distinction.
 */
export function PromptModal({
  open,
  title = '',
  message = '',
  label = '',
  placeholder = '',
  defaultValue = '',
  confirmLabel = 'OK',
  danger = false,
  canSubmit = null,
  zIndex,
  onSubmit,
  onCancel,
}) {
  const [value, setValue] = useState(defaultValue);
  const inputRef = useRef(null);

  // Reset the field every time the dialog opens so a previous answer never
  // leaks into the next one.
  useEffect(() => {
    if (open) setValue(defaultValue);
  }, [open, defaultValue]);

  // A typed-word confirm (Delete account) keeps its button off until the word
  // is right, so it can never close the dialog on a wrong answer.
  const ready = typeof canSubmit === 'function' ? canSubmit(value) : true;
  const submit = () => { if (ready) onSubmit?.(value); };

  // KAL-461: a tap on the scrim cancels only while nothing has been typed;
  // with a changed answer it does nothing (Cancel, x and Escape still cancel),
  // so a stray tap never throws the typing away.
  const onScrim = () => { if (value === defaultValue) onCancel?.(); };

  // Design review 2026-10-27: the prompt had its own card (a boxed x, an ALL
  // CAPS label, a small gold button). It now sits on the one dialog shell
  // (DialogCard: KAL-66 focus trap, Escape cancels, focus goes back to the
  // opener) with the shared field and hub buttons.
  return (
    <DialogCard
      open={open}
      title={title}
      ariaLabel={typeof title === 'string' && title ? title : 'Enter a value'}
      message={message}
      onClose={onCancel}
      onScrim={onScrim}
      width={400}
      zIndex={zIndex}
      footer={(
        <>
          <button type="button" className="hub-btn dialog-touch-pad" onClick={onCancel}>Cancel</button>
          <button type="button" className={danger ? 'hub-btn hub-btn--primary is-danger dialog-touch-pad' : 'hub-btn hub-btn--primary dialog-touch-pad'} onClick={submit} disabled={!ready}>{confirmLabel}</button>
        </>
      )}
    >
      <label style={{ display: 'block', marginTop: message ? 2 : 0 }}>
        {label && <span style={DIALOG_LABEL_STYLE}>{label}</span>}
        <input
          ref={inputRef}
          className="dialog-prompt-input"
          type="text"
          aria-label={label || title || undefined}
          value={value}
          placeholder={placeholder}
          onChange={(e) => setValue(e.target.value)}
          // Enter submits, matching the native prompt()'s keyboard contract.
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }}
          style={DIALOG_FIELD_STYLE}
        />
      </label>
    </DialogCard>
  );
}

/**
 * `const [askPrompt, promptDialog] = usePromptDialog();`
 *
 * `askPrompt({ title, message, label, placeholder, defaultValue, confirmLabel, zIndex })`
 * returns a Promise resolving to the entered string (possibly '') on confirm,
 * or `null` on any dismissal — the same contract native `prompt()` had.
 */
export function usePromptDialog() {
  const [state, setState] = useState(null);
  const resolveRef = useRef(null);

  const settle = useCallback((answer) => {
    const resolve = resolveRef.current;
    resolveRef.current = null;
    if (!resolve) return;
    setState(null);
    resolve(answer);
  }, []);

  useEffect(() => () => {
    const resolve = resolveRef.current;
    resolveRef.current = null;
    resolve?.(null);
  }, []);

  const askPrompt = useCallback((options = {}) => new Promise((resolve) => {
    const pending = resolveRef.current;
    resolveRef.current = null;
    pending?.(null);

    resolveRef.current = resolve;
    setState({ defaultValue: '', confirmLabel: 'OK', ...options });
  }), []);

  const element = (
    <PromptModal
      open={!!state}
      title={state?.title}
      message={state?.message}
      label={state?.label}
      placeholder={state?.placeholder}
      defaultValue={state?.defaultValue ?? ''}
      confirmLabel={state?.confirmLabel}
      danger={Boolean(state?.danger)}
      canSubmit={state?.canSubmit || null}
      zIndex={state?.zIndex}
      onSubmit={(value) => settle(value)}
      onCancel={() => settle(null)}
    />
  );

  return [askPrompt, element];
}
