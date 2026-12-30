import { closesRing, minPathCorners, type PathDraft } from "./path-tool";

/** Survey's blues. On the plan the accent is for ink, never for handles. */
const FINISH_BLUE = "#2f6fed";
const CORNER_BLUE = "#4a90e2";

type Props = {
  draft: PathDraft;
  pageWidth: number;
  pageHeight: number;
  screenToLocal: number;
  onFinish: (draft: PathDraft) => void;
};

/** Survey marks the last point with a tick, and closed shapes also offer the first. */
export function PathDraftCorners({ draft, pageWidth, pageHeight, screenToLocal, onFinish }: Props) {
  const closed = closesRing(draft.tool);
  const ready = draft.tool !== "measure-angle" && draft.points.length >= minPathCorners(draft.tool);
  const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse), (hover: none)").matches;
  // Survey draws a Length live, with no corner dots.
  if (draft.tool === "measure-length") return null;
  return draft.points.map((point, index) => {
    const last = index === draft.points.length - 1;
    const finish = ready && (last || (closed && index === 0));
    return (
      <g key={index} data-path-corner={index}
        transform={`translate(${point.xPct * pageWidth} ${point.yPct * pageHeight}) scale(${screenToLocal})`}>
        {finish ? (
          <g
            data-path-finish={last ? "finish" : "close"}
            aria-label={last ? "Finish path" : "Close shape"}
            role="button"
            style={{ pointerEvents: "auto", cursor: "pointer" }}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.stopPropagation();
              event.preventDefault();
              onFinish(last ? draft : { ...draft, closed: true });
            }}
          >
            <circle r={coarse ? 24 : 20} fill="transparent" />
            <circle r={9.5} fill={FINISH_BLUE} stroke="white" strokeWidth={2} />
            <path d="M-4.6 0.23 -1.2 3.31 4.83 -3.91" fill="none" stroke="white" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        ) : <circle r={3} fill="white" stroke={CORNER_BLUE} strokeWidth={1.5} />}
      </g>
    );
  });
}
