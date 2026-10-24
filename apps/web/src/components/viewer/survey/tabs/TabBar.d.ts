import type { ComponentType } from "react";
export type SurveyTab = { id: string; name: string; isHome?: boolean; canRename?: boolean; canDownload?: boolean; hasUnsavedAnnotations?: boolean };
export type TabMenuAction = "close" | "closeOthers" | "closeAll" | "download" | "rename";
declare const TabBar: ComponentType<{tabs: SurveyTab[]; activeTabId: string; signedIn?: boolean; onTabClick:(id:string)=>void; onTabClose:(id:string)=>void; onTabReorder:(tabs:SurveyTab[])=>void; onTabMenuAction:(action:TabMenuAction,id:string|null)=>void}>;
export default TabBar;
