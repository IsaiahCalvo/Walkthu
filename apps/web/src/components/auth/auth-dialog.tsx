"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { DIALOG_CARD, DIALOG_EXIT_MS, dialogLeavingProps } from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { useKeptWhileLeaving } from "@/components/upload/home/home-popover";
import type { OAuthProvider } from "@/lib/auth-redirect";
import { authRedirect } from "@/lib/web-runtime/action-client";
import { AuthForms, type AuthView } from "./auth-card";
import { AUTH_NO_ACCOUNT } from "./auth-look";
import { useAccountsHandOff } from "./accounts-sign-in";
import { keepNoAccountChoice, signInDialog } from "./sign-in-dialog-host";

type Card = { view?: AuthView; error?: string; notice?: string; justSignedUp?: boolean };

const VIEWS: readonly string[] = ["create", "forgot", "company"];
const asView = (view: string | null): AuthView | undefined =>
  view && VIEWS.includes(view) ? (view as AuthView) : undefined;

/** A sign-in action's answer that belongs in the dialog's card, or null when
 * the page must be left for it (signed in, or on to Google or a company). */
export function cardForAuthAnswer(dest: string): (Card & { domain?: string }) | null {
  if (dest !== "/auth" && !dest.startsWith("/auth?")) return null;
  const params = new URLSearchParams(dest.split("?")[1] ?? "");
  const error = params.get("error") ?? undefined;
  return {
    view: asView(params.get("view")),
    error,
    notice: params.get("notice") ?? undefined,
    justSignedUp: params.get("step") === "confirm" && !error,
    domain: params.get("domain") ?? undefined,
  };
}

/**
 * "Welcome back" over Home (KAL-1001, E29 and E33): Survey's AuthModal. The
 * same card as /auth, on the app's one dialog. While Home holds this, every
 * "Sign in" on it opens the dialog in place of the page (sign-in-dialog-host).
 */
export function useAuthDialog({
  startOpen = false,
  next,
  oauthProviders,
  onDismiss,
}: {
  startOpen?: boolean;
  /** Read when the dialog is drawn: the page to come back to once signed in. */
  next: () => string;
  oauthProviders?: OAuthProvider[];
  onDismiss?: () => void;
}) {
  const [card, setCard] = useState<(Card & { domain?: string }) | null>(startOpen ? {} : null);
  const [answer, setAnswer] = useState(0);
  const isOpen = card !== null;

  useEffect(() => {
    const open = (view?: AuthView) => setCard({ view });
    signInDialog.open = open;
    return () => {
      if (signInDialog.open === open) signInDialog.open = null;
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const inPlace = (dest: string) => {
      const answered = cardForAuthAnswer(dest);
      if (!answered) return false;
      setCard(answered);
      setAnswer((count) => count + 1);
      return true;
    };
    authRedirect.inPlace = inPlace;
    return () => {
      if (authRedirect.inPlace === inPlace) authRedirect.inPlace = null;
    };
  }, [isOpen]);

  const close = useCallback(() => {
    setCard(null);
    onDismiss?.();
  }, [onDismiss]);
  // On kalvoe.com the dialog is the Kal Voe sign-in page (KAL-1057).
  const onAccountsPage = useAccountsHandOff(card, {
    next,
    onLeave: () => {
      keepNoAccountChoice();
      close();
    },
  });
  const shown = useKeptWhileLeaving(card, DIALOG_EXIT_MS);

  return shown && !onAccountsPage && typeof document !== "undefined"
    ? createPortal(
        <AuthDialog
          card={shown}
          answer={answer}
          leaving={!isOpen}
          next={next()}
          oauthProviders={oauthProviders}
          onView={(view) => setCard({ view })}
          onClose={close}
        />,
        document.body,
      )
    : null;
}

function AuthDialog({
  card,
  answer,
  leaving,
  next,
  oauthProviders,
  onView,
  onClose,
}: {
  card: Card & { domain?: string };
  answer: number;
  leaving: boolean;
  next: string;
  oauthProviders?: OAuthProvider[];
  onView: (view?: AuthView) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const pressedGround = useRef(false);
  return (
    <DialogScrim
      onClose={leaving ? undefined : onClose}
      className="viewer-editorial z-[220] text-[var(--ink)]"
      {...dialogLeavingProps(leaving)}
      onPointerDown={(event) => {
        pressedGround.current = event.target === event.currentTarget;
      }}
      // Only a press that started on the ground closes it: a pick of the
      // email's words that ends outside the card must not.
      onClick={(event) => {
        if (event.target === event.currentTarget && pressedGround.current) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="auth-dialog"
        className={`${DIALOG_CARD} relative max-h-[calc(100dvh-32px)] max-w-[440px] !overflow-y-auto p-7 max-sm:p-5`}
      >
        <AuthForms
          dialog
          titleId={titleId}
          view={card.view}
          error={card.error}
          notice={card.notice}
          justSignedUp={card.justSignedUp}
          domain={card.domain}
          answer={answer}
          next={next}
          oauthProviders={oauthProviders}
          onView={onView}
          noAccount={
            <button type="button" className={AUTH_NO_ACCOUNT} onClick={onClose}>
              Continue without an account
            </button>
          }
        />
        <div className="absolute right-4 top-4">
          <DialogCloseButton onClick={onClose} touchTarget />
        </div>
      </div>
    </DialogScrim>
  );
}
