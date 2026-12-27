"use client";

import { useEffect, useState, type ComponentType } from "react";
import { buttonClass } from "@/components/dialog-look";
import { phoneSignTokenFromPath, submitPhoneSignature } from "@/vendor/survey-viewer/src/signature/phoneSign.js";
import SignaturePadJsx from "@/vendor/survey-viewer/src/signature/SignaturePad.jsx";
import { SIGNATURE_INKS, SIGNATURE_WIDTHS } from "@/vendor/survey-viewer/src/signature/signaturePicture.js";
import "@/vendor/survey-viewer/src/components/SignatureCard.css";

type Stroke = Array<{ x: number; y: number }>;
const SignaturePad = SignaturePadJsx as unknown as ComponentType<{
  strokes: Stroke[];
  setStrokes: (next: Stroke[] | ((before: Stroke[]) => Stroke[])) => void;
  ink: string;
  lineWidth: number;
}>;

const TALL = "min-h-11 min-w-[88px]";

/**
 * /sign/<token>: what a phone opens from the QR code in Add signature
 * (Survey's PhoneSignPage.jsx). No sign-in: the token is the only key, works
 * once and runs out after 10 minutes.
 */
export default function PhoneSignRoute() {
  const [token] = useState(() => phoneSignTokenFromPath(window.location.pathname) as string | null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [status, setStatus] = useState<"drawing" | "sending" | "sent" | "failed">("drawing");
  const hasInk = strokes.some((stroke) => stroke.length > 0);
  const sending = status === "sending";

  useEffect(() => {
    document.title = "Signature | Walkthru";
  }, []);

  const send = async () => {
    if (!hasInk || sending) return;
    setStatus("sending");
    const ok = await submitPhoneSignature(token, strokes).catch(() => false);
    setStatus(ok ? "sent" : "failed");
  };

  if (!token || status === "sent") {
    return (
      <main className="phone-sign-page">
        <h1>{token ? "Sent" : "This link doesn’t work"}</h1>
        <p>
          {token
            ? "Your signature is on your computer now. You can close this page."
            : "Open Add signature on your computer, pick Phone and scan the new code."}
        </p>
      </main>
    );
  }

  return (
    <main className="phone-sign-page">
      <h1>Sign here</h1>
      <p>Draw your signature with your finger, then tap Send.</p>
      <SignaturePad
        strokes={strokes}
        setStrokes={setStrokes}
        ink={SIGNATURE_INKS[0].hex}
        lineWidth={SIGNATURE_WIDTHS[1].px}
      />
      {status === "failed" ? (
        <p role="alert">Couldn’t send. The code may have run out: make a new one on your computer.</p>
      ) : null}
      <div className="phone-sign-page__actions">
        <button
          type="button"
          className={`${buttonClass("ghost")} ${TALL}`}
          onClick={() => setStrokes([])}
          disabled={!hasInk || sending}
        >
          Clear
        </button>
        <button
          type="button"
          className={`${buttonClass("primary")} ${TALL}`}
          onClick={() => void send()}
          disabled={!hasInk || sending}
        >
          {sending ? "Sending…" : "Send"}
        </button>
      </div>
    </main>
  );
}
