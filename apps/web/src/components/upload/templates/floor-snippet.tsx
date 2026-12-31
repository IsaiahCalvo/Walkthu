import { NodePin } from "./node-pin";

export function FloorSnippet({
  pinColor,
  pinFill,
  pinTextColor,
  glyph,
  iconUrl,
  name,
  iconMode,
  iconOffsetX,
  iconOffsetY,
  iconScale,
}: {
  pinColor: string;
  pinFill: string;
  pinTextColor: string | null;
  glyph: string | null;
  iconUrl: string | null;
  name: string | null;
  iconMode?: "inset" | "fullbleed" | null;
  iconOffsetX?: number | null;
  iconOffsetY?: number | null;
  iconScale?: number | null;
}) {
  return (
    <div
      className="relative aspect-[4/3] w-full overflow-hidden rounded-[6px] border"
      style={{
        // Paper stays white in dark mode, as on the plan, so a Node looks here as it will there.
        background: "#ffffff",
        borderColor: "var(--rule)",
      }}
    >
      <svg
        viewBox="0 0 200 150"
        className="absolute inset-0 h-full w-full"
        fill="none"
        stroke="currentColor"
        strokeWidth="0.8"
        style={{ color: "#d4d4d4" }}
      >
        <rect x="10" y="10" width="180" height="130" />
        <line x1="10" y1="60" x2="120" y2="60" />
        <line x1="120" y1="10" x2="120" y2="100" />
        <line x1="120" y1="100" x2="190" y2="100" />
        <line x1="60" y1="60" x2="60" y2="140" />
      </svg>
      <div
        className="absolute"
        style={{ left: "62%", top: "38%", transform: "translate(-50%, -50%)" }}
      >
        <NodePin
          type={{
            color: pinColor,
            fill: pinFill,
            textColor: pinTextColor,
            glyph,
            iconUrl,
            name,
            iconMode,
            iconOffsetX,
            iconOffsetY,
            iconScale,
          }}
          size={28}
        />
      </div>
    </div>
  );
}
