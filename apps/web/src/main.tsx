import React from "react";
import { createRoot } from "react-dom/client";
import "./app/globals.css";
import "./app/phone-fields.css";
import { SpaApp } from "./SpaApp";
import { installInputKindTracker } from "./lib/input-kind";
import { redirectLegacySpa } from "./lib/legacy-domain-redirect";

if (!redirectLegacySpa(window)) {
  installInputKindTracker();

  const rootEl = document.getElementById("root");
  if (rootEl) {
    createRoot(rootEl).render(
      <React.StrictMode>
        <SpaApp />
      </React.StrictMode>,
    );
  }
}
