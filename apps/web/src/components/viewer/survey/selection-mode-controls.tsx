"use client";
import {useTooltip} from "./tabs/Tooltip";
import {SurveyIcon} from "./SurveyIcon";
import {SELECT_MODE_OPTIONS,getSelectModeIconName,type SelectMode} from "./utils/selectModes";
import {selectionModeStore,useSelectionSettings} from "./selection-mode-store";

export function SelectionModeControls({onChange}:{onChange:(mode:SelectMode)=>void}){
  const settings=useSelectionSettings();
  const tip=useTooltip();
  return <div data-select-mode-toggle="true" role="group" aria-label="Selection mode" className="flex shrink-0 items-center gap-1.5">
    {SELECT_MODE_OPTIONS.map(option=><button key={option.mode} type="button" data-tool-switch="" data-morph-icon={getSelectModeIconName(option.mode)} {...tip(option.label,"below")} aria-label={option.label} aria-pressed={settings.mode===option.mode} onClick={()=>onChange(option.mode)} className="flex h-7 w-7 items-center justify-center rounded-sm text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--accent)]"><SurveyIcon name={getSelectModeIconName(option.mode)} size={16}/></button>)}
  </div>;
}

export function LassoTouchControls(){
  const settings=useSelectionSettings();
  if(settings.mode!=="lasso")return null;
  return <div className="flex shrink-0 items-center gap-2" data-lasso-touch-controls="">
    <div role="group" aria-label="Selection operation" className="flex items-center gap-1">
      {(["replace","add","subtract"] as const).map(operation=><button type="button" key={operation} aria-label={`${operation} selection`} aria-pressed={settings.operation===operation} onClick={()=>selectionModeStore.set({operation})} className="px-2 py-1 text-xs capitalize aria-pressed:text-[var(--accent)]">{operation}</button>)}
    </div>
    <div role="group" aria-label="Lasso inclusion" className="flex items-center gap-1">
      {(["window","crossing","fence"] as const).map(lassoMode=><button type="button" key={lassoMode} aria-label={`${lassoMode} lasso`} aria-pressed={settings.lassoMode===lassoMode} onClick={()=>selectionModeStore.set({lassoMode})} className="px-2 py-1 text-xs capitalize aria-pressed:text-[var(--accent)]">{lassoMode}</button>)}
    </div>
  </div>;
}
