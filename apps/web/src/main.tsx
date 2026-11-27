import React from "react";
import { createRoot } from "react-dom/client";
import "./app/globals.css";
import { SpaApp } from "./SpaApp";
import { installInputKindTracker } from "./lib/input-kind";

installInputKindTracker();

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <SpaApp />
    </React.StrictMode>,
  );
}
