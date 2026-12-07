import { useEffect, useRef, useState } from "react";
import type { CurrentUser } from "@/lib/auth";
import { HomeRoute } from "./pages";

type TeamsSdk = typeof import("@microsoft/teams-js");
const SIGN_IN = "/auth?next=%2Fteams%3Fsignin%3Ddone";
const SIGNED_IN = "walkthru:teams:sign-in-finished";

export function TeamsRoute({ user, bootstrapped }: { user: CurrentUser | null; bootstrapped: boolean }) {
  const [message, setMessage] = useState("");
  const sdk = useRef<TeamsSdk | null>(null);

  useEffect(() => {
    const isPopup = new URLSearchParams(window.location.search).get("signin") === "done";
    if (isPopup) {
      if (!user) return;
      window.opener?.postMessage(SIGNED_IN, window.location.origin);
      void import("@microsoft/teams-js").then(async ({ app, authentication }) => {
        await app.initialize();
        authentication.notifySuccess();
      }).catch(() => {});
      return;
    }
    if (window.parent === window) return;
    void import("@microsoft/teams-js").then(async (teams) => {
      await teams.app.initialize();
      sdk.current = teams;
      teams.app.notifySuccess();
    }).catch(() => {});
  }, [user]);

  async function refreshSession() {
    const response = await fetch("/api/_page-data/bootstrap", { cache: "no-store" }).catch(() => null);
    const state = response?.ok ? await response.json().catch(() => null) : null;
    if (state?.user) window.location.reload();
    else setMessage("Walkthru could not see your session. Open Walkthru in a browser if Teams blocks sign-in.");
  }

  async function signIn() {
    setMessage("Finish signing in in the new window.");
    if (sdk.current) {
      try {
        await sdk.current.authentication.authenticate({
          url: new URL(SIGN_IN, window.location.origin).href,
          width: 600,
          height: 680,
        });
        await refreshSession();
      } catch {
        setMessage("Sign-in did not finish. Try again.");
      }
      return;
    }
    const popup = window.open(SIGN_IN, "walkthru-teams-signin", "popup,width=600,height=680");
    if (!popup) {
      setMessage("Allow pop-ups and try again.");
      return;
    }
    function signedIn(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== popup || event.data !== SIGNED_IN) return;
      window.removeEventListener("message", signedIn);
      popup?.close();
      void refreshSession();
    }
    window.addEventListener("message", signedIn);
    window.setTimeout(() => window.removeEventListener("message", signedIn), 10 * 60 * 1000);
  }

  if (new URLSearchParams(window.location.search).get("signin") === "done" && user) {
    return <main className="grid h-full place-content-center p-6">Signed in. Return to Teams.</main>;
  }
  if (!bootstrapped || user) return <HomeRoute user={user} bootstrapped={bootstrapped} />;
  return (
    <main className="grid h-full place-content-center gap-3 p-6 text-center">
      <h1 className="text-xl font-semibold">Walkthru in Teams</h1>
      <button type="button" className="underline" onClick={() => void signIn()}>Sign in to Walkthru</button>
      {message ? <p role="status">{message}</p> : null}
      {message ? <a className="underline" href="/" target="_blank" rel="noopener noreferrer">Open Walkthru in a browser</a> : null}
    </main>
  );
}
