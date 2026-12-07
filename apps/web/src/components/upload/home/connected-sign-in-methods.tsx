"use client";

import { useEffect, useState } from "react";
import type { UserIdentity } from "@supabase/supabase-js";
import { authCallbackUrl } from "@/lib/auth-redirect";
import { createClient } from "@/utils/supabase/client";
import { BUTTON, PAGE_CARD, PAGE_COUNT } from "./home-control-classes";

const providers = [
  { id: "google", name: "Google" },
  { id: "azure", name: "Microsoft" },
] as const;

export function ConnectedSignInMethods() {
  const [identities, setIdentities] = useState<UserIdentity[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const result = await createClient().auth.getUserIdentities();
        if (result.error) throw result.error;
        if (!cancelled) setIdentities(result.data.identities);
      } catch {
        if (!cancelled) setError("Could not load sign-in methods.");
      }
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  async function change(provider: "google" | "azure", identity?: UserIdentity) {
    setBusy(true);
    setError("");
    try {
      const auth = createClient().auth;
      if (!identity) {
        const { error } = await auth.linkIdentity({
          provider,
          options: {
            redirectTo: authCallbackUrl(window.location.origin, "/?section=settings"),
            scopes: provider === "azure" ? "email" : "openid email profile",
          },
        });
        if (error) throw error;
        return;
      }
      const latest = await auth.getUserIdentities();
      if (latest.error) throw latest.error;
      if (latest.data.identities.length < 2) {
        setIdentities(latest.data.identities);
        setError("Keep at least one sign-in method.");
        return;
      }
      const { error } = await auth.unlinkIdentity(identity);
      if (error) throw error;
      setIdentities(latest.data.identities.filter(({ identity_id }) => identity_id !== identity.identity_id));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not change the sign-in method.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${PAGE_CARD} my-4 p-4`} aria-labelledby="connected-sign-in-heading">
      <h3 id="connected-sign-in-heading" className="text-sm font-medium">Connected Sign-In Methods</h3>
      {identities && providers.map(({ id, name }) => {
        const linked = identities.filter(({ provider }) => provider === id);
        return (
          <div className="mt-3" key={id}>
            {linked.length ? linked.map((identity) => (
              <div className="flex flex-wrap items-center justify-between gap-2" key={identity.identity_id}>
                <p className={PAGE_COUNT}>{name} · {identity.identity_data?.email ?? "Linked"}</p>
                <button type="button" className={BUTTON} disabled={busy || identities.length <= 1}
                  aria-label={`Unlink ${name}`} onClick={() => void change(id, identity)}>Unlink</button>
              </div>
            )) : (
              <button type="button" className={BUTTON} disabled={busy} onClick={() => void change(id)}>Link {name}</button>
            )}
          </div>
        );
      })}
      {!identities && !error ? <p role="status" className={PAGE_COUNT}>Loading…</p> : null}
      {error ? <p role="alert" className="text-sm text-[var(--danger-text)]">{error}</p> : null}
    </section>
  );
}
