"use client";

import { useEffect, useState, type ReactNode } from "react";
import { LinkPasswordForm } from "@/components/link-password-form";
import { isLinkPasswordStatus, type LinkPasswordStatus } from "@/lib/link-password";

function passwordUrl(token: string) {
  return `/api/shared/${encodeURIComponent(token)}/password`;
}

async function readStatus(response: Response): Promise<LinkPasswordStatus | null> {
  const body = (await response.json().catch(() => null)) as { status?: unknown } | null;
  return response.ok && isLinkPasswordStatus(body?.status) ? body.status : null;
}

/**
 * A view link with a password asks for it before the walk. The walk loads at
 * the same time as the question, so a link with none opens as fast as before;
 * it shows once the answer is in, so its "not found" never flashes first.
 */
export function SharePasswordGate({ token, children }: { token: string; children: ReactNode }) {
  const [state, setState] = useState<"asking" | "password" | "open">("asking");

  useEffect(() => {
    let gone = false;
    fetch(passwordUrl(token), { cache: "no-store" })
      .then(readStatus)
      .catch(() => null)
      .then((status) => {
        // No answer: the walk's own load says what is wrong.
        if (!gone) setState(status && status !== "ok" ? "password" : "open");
      });
    return () => {
      gone = true;
    };
  }, [token]);

  async function send(password: string): Promise<LinkPasswordStatus> {
    const response = await fetch(passwordUrl(token), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    }).catch(() => null);
    const status = response ? await readStatus(response) : null;
    if (!status) throw new Error("Could not check the password. Check your connection and try again.");
    // The proof is in a cookie now; the walk mounts again and loads with it.
    if (status === "ok") setState("open");
    return status;
  }

  if (state === "password") {
    return (
      <main className="flex min-h-full items-center justify-center bg-[var(--bg-canvas-deep)] px-5 text-[var(--text-primary)]">
        <LinkPasswordForm send={send} />
      </main>
    );
  }
  return (
    <div className="h-full" style={state === "asking" ? { visibility: "hidden" } : undefined}>
      {children}
    </div>
  );
}
