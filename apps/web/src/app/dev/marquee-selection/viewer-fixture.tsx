"use client";
import { useEffect, useEffectEvent, useState } from "react";
import {TabStrip} from "@/components/tab-shell/tab-strip";
import {useTabState} from "@/components/tab-shell/tab-state";
import { DeferredWalkthroughViewer } from "@/components/tab-shell/deferred-walkthrough-viewer";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
export function MarqueeViewerFixture({
  initialData,
  mode,
  withTabs=false,
}: {
  initialData: WalkthroughDetails;
  mode: "edit" | "readonly";
  withTabs?:boolean;
}) {
  const [details, setDetails] = useState(initialData);
  useEffect(
    () =>
      addWalkthroughEventListener(
        "walkthrough.content.refreshed",
        ({ detail }) => {
          if (detail.id === initialData.id) setDetails(detail);
        },
      ),
    [initialData.id],
  );
  return <div className="flex h-screen min-h-0 flex-col">{withTabs?<FixtureTabs id={initialData.id}/>:null}<div className="min-h-0 flex-1"><DeferredWalkthroughViewer initialData={details} mode={mode} /></div></div>;
}

function FixtureTabs({id}:{id:string}) {
  const tabs=useTabState();
  const hydrate=useEffectEvent(()=>tabs.applyHydratedTabs([
    {kind:"home"},
    {kind:"walkthrough",walkthroughId:id,name:"Sample floor plan.pdf"},
    ...Array.from({length:8},(_,i)=>({kind:"walkthrough" as const,walkthroughId:`${id}-${i}`,name:`Sample drawing ${i+2} — full tab name.pdf`})),
  ],id));
  useEffect(()=>{hydrate()},[]);
  return <TabStrip state={tabs} actions={tabs} user={{id:"",email:null,displayName:"Local fixture"}}
    onActivateHome={()=>{}} onActivateWalkthrough={()=>{}} canDownload={()=>false}/>;
}
