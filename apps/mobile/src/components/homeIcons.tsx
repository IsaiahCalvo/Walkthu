// Home's glyphs (KAL-907 round 5): Survey's own icon set (SurveyIcon.tsx,
// generated from Survey's Icons.jsx) at Survey's 1.5 stroke. Three have no
// Survey glyph: Send to Survey and Send to Plot take the same Lucide glyphs
// Walkthru web's row menu draws, and Connected Storage takes one plain cloud
// (audit decision 4: one neutral cloud, no brand logo).
import { ClipboardCheck, Cloud, DraftingCompass } from "lucide-react-native";
import { SurveyIcon, type SurveyIconName } from "./SurveyIcon";
import { ICON_STROKE } from "@/phoneLayout";

export type HomeIconName =
  | "edit" | "copy" | "paste" | "tag" | "download" | "share" | "trash" | "survey" | "plot"
  | "archive" | "settings" | "cloud" | "info" | "signOut" | "document" | "folder" | "template"
  | "menu" | "filter" | "more" | "check" | "close" | "plus" | "search" | "listChecks" | "done" | "duplicate";

const SURVEY: Partial<Record<HomeIconName, SurveyIconName>> = {
  edit: "edit", copy: "copy", paste: "paste", tag: "tag", download: "download", share: "share", trash: "trash",
  archive: "archive", settings: "settings", info: "info", signOut: "signOut", document: "document", folder: "folder",
  template: "template", menu: "menu", filter: "filter", more: "more", check: "check", close: "close", plus: "plus",
  search: "search", listChecks: "listChecks", done: "done", duplicate: "duplicate",
};

export function HomeIcon({ name, size = 16, color, strokeWidth = ICON_STROKE }: {
  name: HomeIconName;
  size?: number;
  color: string;
  strokeWidth?: number;
}) {
  const survey = SURVEY[name];
  if (survey) return <SurveyIcon name={survey} size={size} color={color} strokeWidth={strokeWidth} />;
  const Lucide = name === "survey" ? ClipboardCheck : name === "plot" ? DraftingCompass : Cloud;
  return <Lucide size={size} color={color} strokeWidth={strokeWidth} />;
}
