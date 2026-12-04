import { useEffect, useRef, useState } from "react";

export const turnstileSiteKey = import.meta.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
export const TURNSTILE_FIELD = "cf-turnstile-response";

type Turnstile = {
  render: (element: HTMLElement, options: Record<string, string>) => string;
  remove: (id: string) => void;
};
type TurnstileWindow = Window & { turnstile?: Turnstile };

let loading: Promise<Turnstile> | undefined;

function loadTurnstile(): Promise<Turnstile> {
  const browser = window as TurnstileWindow;
  if (browser.turnstile) return Promise.resolve(browser.turnstile);
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => {
      if (browser.turnstile) resolve(browser.turnstile);
      else reject(new Error("Turnstile did not initialize."));
    };
    script.onerror = () => reject(new Error("Turnstile could not load."));
    document.head.append(script);
  }).catch((error) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export function TurnstileWidget({ siteKey = turnstileSiteKey }: { siteKey?: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;
    let remove: (() => void) | undefined;
    void loadTurnstile().then((turnstile) => {
      if (cancelled || !container.current) return;
      const id = turnstile.render(container.current, {
        sitekey: siteKey,
        size: "flexible",
        "response-field-name": TURNSTILE_FIELD,
      });
      remove = () => turnstile.remove(id);
    }).catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
      remove?.();
    };
  }, [siteKey]);

  if (!siteKey) return null;
  return <div className="my-3">
    <div ref={container} />
    {failed && <p role="alert">Could not load the security check. Reload the page to try again.</p>}
  </div>;
}
