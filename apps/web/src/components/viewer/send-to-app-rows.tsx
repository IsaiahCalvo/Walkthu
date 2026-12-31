import type { SendTarget } from "./send-to-app-dialog";
import { PlotAppRowIcon, SurveyAppRowIcon, SHARE_MENU_ROW as ROW, ShareRowWords } from "./share-menu-icons";

/** The Share menu's Send rows. Each opens the Send window (send-to-app-dialog.tsx). */
export function SendToAppRows({ onPick }: { onPick: (target: SendTarget) => void }) {
  return (
    <>
      <button type="button" role="menuitem" className={ROW} onClick={() => onPick("survey")}>
        <SurveyAppRowIcon /><ShareRowWords words="Send to Survey" />
      </button>
      <button type="button" role="menuitem" className={ROW} data-testid="send-to-plot" onClick={() => onPick("plot")}>
        <PlotAppRowIcon /><ShareRowWords words="Send to Plot" />
      </button>
    </>
  );
}
