export type PopupStage = "compact-pill" | "compact-mid" | "full";
export type PopupTab = "notes" | "audio" | "media";

export function computeStage({
  titleEmpty,
  hasMedia,
  hasAudio,
  hasNotes,
  activeTab,
}: {
  titleEmpty: boolean;
  hasMedia: boolean;
  hasAudio: boolean;
  hasNotes: boolean;
  activeTab: PopupTab | null;
}): PopupStage {
  const hasAnyContent = hasMedia || hasAudio || hasNotes || activeTab !== null;
  if (hasAnyContent) return "full";
  if (titleEmpty) return "compact-pill";
  return "compact-mid";
}

export function pickDefaultTab({
  hasMedia,
  hasAudio,
  hasNotes,
}: {
  hasMedia: boolean;
  hasAudio: boolean;
  hasNotes: boolean;
}): PopupTab {
  if (hasNotes) return "notes";
  if (hasMedia) return "media";
  if (hasAudio) return "audio";
  return "notes";
}
