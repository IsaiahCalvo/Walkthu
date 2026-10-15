import type { LinkPage } from "@/lib/indoor-page-links";

/** Entirely synthetic plan artwork; never fetches or exposes a customer's plan. */
export function PlanArt({
  page,
  miniature = false,
}: {
  page: LinkPage;
  miniature?: boolean;
}) {
  const east = page.sheetNumber === 2 || page.sheetNumber === 4;
  const lower = page.sheetNumber === 3 || page.sheetNumber === 4;
  const rooms = east
    ? ["Meeting 01", "Meeting 02", "Studio 03", "Studio 04"]
    : ["Studio 01", "Studio 02", "Focus 01", "Focus 02"];
  return (
    <svg
      viewBox="0 0 720 480"
      aria-hidden="true"
      className={miniature ? "ipl-plan-mini" : "ipl-plan-art"}
    >
      <rect width="720" height="480" fill="#f1efe7" />
      <g fill="none" stroke="#cac6bc" strokeWidth=".6">
        {Array.from({ length: 14 }, (_, i) => (
          <path key={`v${i}`} d={`M${30 + i * 50} 28V420`} />
        ))}
        {Array.from({ length: 8 }, (_, i) => (
          <path key={`h${i}`} d={`M28 ${28 + i * 50}H692`} />
        ))}
      </g>
      <g fill="#f8f6ef" stroke="#555950" strokeWidth="4">
        <path d="M66 68H654V372H66Z" />
        <path d="M66 190H654M66 252H654" />
        <path d="M224 68V190M430 68V190M224 252V372M430 252V372" />
      </g>
      <g fill="#e3e1d6" stroke="#9c9e94" strokeWidth="1.3">
        {[100, 260, 470].map((x) => (
          <g key={x}>
            <rect x={x} y="95" width="70" height="36" rx="2" />
            <rect x={x} y="294" width="70" height="36" rx="2" />
            <path d={`M${x + 10} 139h50m-50 199h50`} />
          </g>
        ))}
        <rect x="572" y="277" width="60" height="74" />
        {Array.from({ length: 7 }, (_, i) => (
          <path key={i} d={`M575 ${286 + i * 9}h54`} />
        ))}
      </g>
      <g fill="#f1efe7" stroke="#777d72" strokeWidth="1.4">
        <path d="M180 190v-30a30 30 0 0 1 30 30M390 190v-30a30 30 0 0 1 30 30M190 252v30a30 30 0 0 1-30-30M390 252v30a30 30 0 0 1-30-30" />
      </g>
      <g
        fill="#62695f"
        fontFamily="Arial, sans-serif"
        fontSize="12"
        textAnchor="middle"
      >
        <text x="145" y="157">
          {rooms[0]}
        </text>
        <text x="326" y="157">
          {rooms[1]}
        </text>
        <text x="145" y="348">
          {rooms[2]}
        </text>
        <text x="326" y="348">
          {rooms[3]}
        </text>
        <text x="540" y="157">
          {east ? "Project room" : "Shared workspace"}
        </text>
        <text x="362" y="227" letterSpacing="4">
          {lower ? "LOWER" : "UPPER"} CORRIDOR
        </text>
        <text x="602" y="366" fontSize="8">
          STAIR
        </text>
      </g>
      <g fill="#e07a5e">
        <circle cx={east ? 470 : 275} cy="222" r="7" />
        <circle cx="162" cy="161" r="5" opacity=".7" />
      </g>
      <g fill="#71776e" fontFamily="Arial, sans-serif">
        <text x="66" y="420" fontSize="10">
          {page.physicalFloorLabel ?? "FLOOR UNASSIGNED"} / SAMPLE OFFICE
        </text>
        <text x="66" y="444" fontSize="15" fontWeight="600">
          {page.title.toUpperCase()}
        </text>
        <text x="654" y="443" textAnchor="end" fontSize="20">
          A–10{page.sheetNumber}
        </text>
      </g>
      {!miniature && (
        <g stroke="#777d72" fill="none" strokeWidth="1">
          <path d="M66 47h158m-158-5v10m158-10v10M42 68v122m-5-122h10m-10 122h10" />
          <text
            x="140"
            y="40"
            fill="#777d72"
            stroke="none"
            fontSize="9"
            textAnchor="middle"
          >
            SYNTHETIC PLAN · NOT TO SCALE
          </text>
        </g>
      )}
    </svg>
  );
}
