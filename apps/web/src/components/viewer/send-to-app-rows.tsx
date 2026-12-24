import type { SendTarget } from "./send-to-app-dialog";
import { SendToPlotIcon, SendToSurveyIcon, SHARE_MENU_ROW as ROW } from "./share-menu-icons";

/** The Share menu's Send rows. Each opens the Send window (send-to-app-dialog.tsx). */
export function SendToAppRows({ onPick }: { onPick: (target: SendTarget) => void }) {
  return (
    <>
      <button type="button" role="menuitem" className={ROW} data-testid="send-to-plot" onClick={() => onPick("plot")}>
        <SendToPlotIcon />Send to Plot
      </button>
      <button type="button" role="menuitem" className={ROW} onClick={() => onPick("survey")}>
        <SendToSurveyIcon />Send to Survey
      </button>
    </>
  );
}
