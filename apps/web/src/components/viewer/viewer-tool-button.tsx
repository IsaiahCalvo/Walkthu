"use client";
import {cloneElement,isValidElement,type HTMLAttributes,type ReactNode} from "react";
import {VIEWER_TOOLS,ViewerToolIcon,type ToolId} from "./viewer-tool-catalog";
import {SurveyIcon} from "./survey/SurveyIcon";
import {useTooltip} from "./survey/tabs/Tooltip";
import {toolTooltip} from "./survey/utils/toolShortcuts";
export function ToolButtonTooltip({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const tip = useTooltip();
  return <span className="inline-flex shrink-0">
    {isValidElement<HTMLAttributes<HTMLElement>>(children)
      ? cloneElement(children, tip(label, "below"))
      : children}
  </span>;
}

export function ViewerToolGroupButton({ label, icon, pressed, onClick }: {
  label: string; icon: string; pressed: boolean; onClick: () => void;
}) {
  return <ToolButtonTooltip label={label === "Shape tools" ? "Shapes" : label.replace(" tools", "")}><button type="button" data-tool-switch="" aria-label={label} aria-pressed={pressed} onClick={onClick}
    className="flex h-7 w-7 items-center justify-center rounded-sm text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] aria-pressed:text-[var(--accent)]"
  ><SurveyIcon name={icon} size={16} /></button></ToolButtonTooltip>;
}

export function ToolbarToolButton({
  tool,
  activeTool,
  onClick,
  pressed,
}: {
  pressed?:boolean;
  tool: (typeof VIEWER_TOOLS)[number];
  activeTool: ToolId;
  onClick: (toolId: ToolId) => void;
}) {
  const isActive = pressed ?? (tool.id === activeTool || (tool.id === "select" && activeTool === "text-select"));
  return (
    <ToolButtonTooltip label={toolTooltip(tool.label,tool.id)}>
      <button
        type="button"
        onClick={event => {onClick(tool.id);if(tool.id==="shape-polygon"||tool.id==="shape-polyline")event.currentTarget.blur();}}
        data-tool-switch=""
        data-tool={tool.id}
        data-morph-icon={tool.id==="shape-rect"?"rect":tool.id==="shape-ellipse"?"ellipse":tool.id==="shape-line"?"line":tool.id==="shape-arrow"?"arrow":tool.id==="shape-polygon"?"polygon":tool.id==="shape-polyline"?"polyline":tool.id==="text"?"textBox":tool.id}
        data-active={isActive}
        aria-pressed={isActive}
        aria-label={tool.ariaLabel}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] data-[active=true]:text-[var(--accent)]"
      >
        {tool.id==="select"?<SurveyIcon name="selectGroup" size={16}/>:<ViewerToolIcon icon={tool.icon} size={16} />}
      </button>
    </ToolButtonTooltip>
  );
}

