/** Emit native buffered bytes before the host's bubbling autosave listeners. */
export function installNotesLifecycleFlush(root:Document,flush:()=>void) {
  const page=root.defaultView;
  const hidden=()=>{if(root.visibilityState === "hidden")flush();};
  page?.addEventListener("pagehide",flush,true);
  root.addEventListener("visibilitychange",hidden,true);
  return ()=>{
    page?.removeEventListener("pagehide",flush,true);
    root.removeEventListener("visibilitychange",hidden,true);
  };
}
