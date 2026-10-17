"use client";
import { useEffect } from "react";
import { installOverlayScrollbars } from "./utils/overlayScrollbars";

export function SurveyScrollbars() {
  useEffect(() => installOverlayScrollbars(), []);
  return null;
}
