// Walkthru stand-in for Survey's src/components/DialogCard.jsx (KAL-990): the
// same card, on Walkthru's one dialog shell (Survey's look, KAL-789), so
// Escape, Tab, focus and the exit work as in every other Walkthru dialog.
// Walkthru's own file, never synced.
import { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { DialogScrim } from '@/components/dialog-presence';
import { DialogCloseButton } from '@/components/dialog-close-button';
import { DIALOG_CARD, DIALOG_FOOT, DIALOG_HEAD, DIALOG_SUB, DIALOG_TITLE } from '@/components/dialog-look';

/** A press inside a dialog (its scrim too), wherever it is mounted. */
export const isModalDialogPress = (target) => Boolean(target?.closest?.('[data-dialog-scrim]'));

export const DIALOG_FIELD_STYLE = Object.freeze({
  display: 'block', width: '100%', height: 32, boxSizing: 'border-box', padding: '0 10px',
  background: 'var(--paper-deep)', border: '1px solid var(--edge)', borderRadius: 'var(--radius-sm)',
  color: 'var(--ink)', fontSize: 13, fontFamily: 'inherit', outline: 'none',
});

export const DIALOG_LABEL_STYLE = Object.freeze({ display: 'block', fontSize: 11, color: 'var(--ink-muted)', marginBottom: 6, userSelect: 'none' });

export default function DialogCard({
  open = true, title, message, ariaLabel, onClose, onScrim, busy = false, width = 380, children, footer,
  as: Card = 'div', role = 'dialog', cardProps,
}) {
  const titleId = useId();
  // Survey closes on a whole click on the scrim, not on a drag let go there.
  const pressedScrim = useRef(false);
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <DialogScrim
      className="z-[10000]"
      busy={busy}
      onClose={onClose}
      onPointerDown={(event) => { pressedScrim.current = event.target === event.currentTarget; }}
      onClick={(event) => {
        if (event.target === event.currentTarget && pressedScrim.current && !busy) (onScrim || onClose)?.();
      }}
    >
      <Card
        role={role}
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabel ? undefined : titleId}
        className={`flex max-h-[calc(100dvh-32px)] flex-col ${DIALOG_CARD}`}
        {...cardProps}
        style={{ maxWidth: width, ...cardProps?.style }}
      >
        <div className={DIALOG_HEAD}>
          <div className="min-w-0">
            <h2 id={titleId} className={`m-0 ${DIALOG_TITLE}`}>{title}</h2>
            {message ? <p className={`mb-0 ${DIALOG_SUB}`}>{message}</p> : null}
          </div>
          <DialogCloseButton onClick={onClose} disabled={busy} touchTarget />
        </div>
        {children ? <div className="survey-panel min-h-0 overflow-y-auto px-[18px] pb-4 text-[12px]" style={{ lineHeight: 1.5 }}>{children}</div> : null}
        {footer ? <div className={`survey-panel ${DIALOG_FOOT}`}>{footer}</div> : null}
      </Card>
    </DialogScrim>,
    document.body,
  );
}
