'use client';
import {useMemo,useState} from 'react';
import {useViewerSessionHistory,type ViewerHistoryRow} from './viewer-session-history';
import {buildHistoryFeed,HISTORY_FILTERS,historyClockLabel,type HistoryGroup} from './survey/utils/historyFeed';
import {SurveyIcon} from './survey/SurveyIcon';
import './survey/sidebar/historyPanel.css';
export function HistoryPanel({walkthroughId,onJump}:{walkthroughId:string;onJump:(floorId:string,pageIndex:number)=>void}){
 const rows=useViewerSessionHistory(walkthroughId),[filter,setFilter]=useState('all'),[query,setQuery]=useState(''),[selected,setSelected]=useState<string|null>(null);
 const feed=useMemo(()=>buildHistoryFeed(rows,{currentUserId:'session-user',filter,query}),[rows,filter,query]);
 const groups=feed.items.filter((item):item is {type:'group';group:HistoryGroup}=>item.type==='group').map(item=>item.group);
 const pick=(group:HistoryGroup)=>{setSelected(group.key);const row=group.last.row as ViewerHistoryRow;if(row.floorId!==null&&row.pageIndex!==null)onJump(row.floorId,row.pageIndex);};
 return <section className="dh-panel" aria-label="History"><div className="dh-head"><div className="dh-headrow"><span className="dh-count">{feed.groupCount} {feed.groupCount===1?'entry':'entries'}</span><input type="search" className="dh-search" aria-label="Search history" placeholder="Search history" value={query} onChange={event=>setQuery(event.target.value)}/></div><div className="dh-chips" role="group" aria-label="Show">{HISTORY_FILTERS.map(option=><button key={option.id} type="button" className={`dh-chip${filter===option.id?' on':''}`} aria-pressed={filter===option.id} onClick={()=>{setFilter(option.id);setSelected(null);}}>{option.label}</button>)}</div><p className="text-xs text-[var(--text-muted)]">Changes saved in this session. Earlier changes are not available.</p></div>
 <div className="dh-body" role="listbox" aria-label="History entries" tabIndex={0} onKeyDown={event=>{const index=groups.findIndex(group=>group.key===selected);if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();const next=groups[Math.max(0,Math.min(groups.length-1,index+(event.key==='ArrowDown'?1:-1)))];if(next)pick(next);}if(event.key==='Enter'){event.preventDefault();const group=groups.find(g=>g.key===selected);if(group)pick(group);}if(event.key==='Escape'){event.preventDefault();setSelected(null);}}}>
 {!groups.length?<div className="dh-empty">No changes recorded in this session.</div>:null}
 {feed.items.map(item=>item.type==='day'?<div key={item.key} className="dh-day">{item.label}</div>:<div key={item.group.key} role="option" aria-selected={selected===item.group.key} data-status={item.group.last.status} className={`dh-row${selected===item.group.key?' sel':''}`} onClick={()=>pick(item.group)}><span className="dh-st" aria-hidden="true"/><span className="dh-g" aria-hidden="true"><SurveyIcon name={item.group.last.glyph} size={18}/></span><div><div className="dh-s"><b>{item.group.last.actorShort}</b> {item.group.last.verb} {item.group.last.noun}{item.group.count>1?` · ${item.group.count} edits`:''}</div><div className="dh-m">{historyClockLabel(item.group.last.ms)}{item.group.last.page?` · Page ${item.group.last.page}`:''}</div></div></div>)}
 </div></section>;
}
