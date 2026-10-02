import React, {useState,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import CompactColorPicker from './components/CompactColorPicker';
function PickerHost({host,options}) {
  const boundary=useRef(host);
  const [channel,setChannel]=useState(options.tabs?'border':'ink');
  const [,refresh]=useState(0);
  const paint=options.getPaint(channel);
  const fill=options.tabs?options.getPaint('fill'):null;
  return <CompactColorPicker color={paint.color} opacity={paint.opacity/100}
    outsideBoundaryRef={boundary}
    tabs={options.tabs?{items:[{id:'fill',label:'Fill'},{id:'border',label:'Border'}],active:channel,onSelect:setChannel}:null}
    firstPreset={fill&&channel==='border'?{kind:'match',color:fill.color,opacity:fill.opacity/100}:'transparent'}
    onChange={(hex,alpha,meta)=>{options.onChange(channel,hex,alpha*100,meta);refresh(n=>n+1);}}
    onClose={options.onClose}/>
}
window.SurveyPicker={
  mount(host,options){const root=createRoot(host);host._surveyRoot=root;flushSync(()=>root.render(<PickerHost host={host} options={options}/>));},
  unmount(host){host?._surveyRoot?.unmount();if(host)delete host._surveyRoot;}
};
