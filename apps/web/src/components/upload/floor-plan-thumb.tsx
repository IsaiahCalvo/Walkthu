"use client";

export type FloorPlanKind = "office" | "warehouse" | "aerial" | "house" | "retail";

const KINDS: FloorPlanKind[] = ["office", "warehouse", "aerial", "house", "retail"];

export function kindForId(id: string): FloorPlanKind {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) | 0;
  return KINDS[Math.abs(h) % KINDS.length];
}

export function FloorPlanThumb({
  kind,
  className,
}: {
  kind: FloorPlanKind;
  className?: string;
}) {
  const common = {
    viewBox: "0 0 120 150",
    className,
    fill: "none" as const,
    stroke: "currentColor",
    strokeWidth: 0.6,
  };

  if (kind === "office") {
    return (
      <svg {...common}>
        <rect x="6" y="6" width="108" height="138" />
        <line x1="6" y1="42" x2="78" y2="42" />
        <line x1="78" y1="6" x2="78" y2="86" />
        <line x1="78" y1="86" x2="114" y2="86" />
        <line x1="42" y1="42" x2="42" y2="86" />
        <line x1="6" y1="86" x2="78" y2="86" />
        <line x1="42" y1="86" x2="42" y2="144" />
        <line x1="78" y1="110" x2="114" y2="110" />
        <circle cx="20" cy="60" r="0.9" fill="currentColor" />
        <circle cx="56" cy="100" r="0.9" fill="currentColor" />
        <circle cx="94" cy="50" r="0.9" fill="currentColor" />
      </svg>
    );
  }
  if (kind === "warehouse") {
    return (
      <svg {...common}>
        <rect x="6" y="6" width="108" height="138" />
        <line x1="6" y1="34" x2="114" y2="34" />
        <line x1="32" y1="34" x2="32" y2="120" />
        <line x1="60" y1="34" x2="60" y2="120" />
        <line x1="88" y1="34" x2="88" y2="120" />
        <line x1="6" y1="120" x2="114" y2="120" />
        <line x1="6" y1="120" x2="6" y2="144" />
        <line x1="60" y1="120" x2="60" y2="144" />
        <line x1="114" y1="120" x2="114" y2="144" />
        <circle cx="46" cy="78" r="0.9" fill="currentColor" />
      </svg>
    );
  }
  if (kind === "aerial") {
    return (
      <svg {...common}>
        <rect x="6" y="6" width="108" height="138" />
        <path d="M 14 30 L 48 30 L 48 58 L 80 58 L 80 30 L 106 30 L 106 96 L 14 96 Z" />
        <path d="M 30 110 L 90 110 L 90 134 L 30 134 Z" />
        <line x1="14" y1="60" x2="48" y2="60" strokeDasharray="2 2" />
        <line x1="80" y1="76" x2="106" y2="76" strokeDasharray="2 2" />
      </svg>
    );
  }
  if (kind === "house") {
    return (
      <svg {...common}>
        <rect x="6" y="6" width="108" height="138" />
        <line x1="6" y1="64" x2="68" y2="64" />
        <line x1="68" y1="6" x2="68" y2="98" />
        <line x1="68" y1="98" x2="114" y2="98" />
        <line x1="6" y1="98" x2="68" y2="98" />
        <line x1="34" y1="64" x2="34" y2="98" />
        <line x1="34" y1="98" x2="34" y2="144" />
        <line x1="68" y1="124" x2="114" y2="124" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <rect x="6" y="6" width="108" height="138" />
      <line x1="6" y1="120" x2="114" y2="120" />
      <line x1="40" y1="6" x2="40" y2="120" />
      <line x1="80" y1="6" x2="80" y2="120" />
      <line x1="6" y1="60" x2="40" y2="60" />
      <line x1="80" y1="60" x2="114" y2="60" />
      <line x1="58" y1="120" x2="58" y2="144" />
    </svg>
  );
}
