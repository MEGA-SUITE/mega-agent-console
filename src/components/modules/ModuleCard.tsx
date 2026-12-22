import { presentationJobView } from '../../data/presentation';
import {useEffect,useRef, type PointerEvent} from 'react';
import type {JobSummary,ModuleKind} from '../../types/engineering';
import {sameModuleGroup} from '../../utils/moduleGroup';
import {statistics, type JobViewModel} from '../../data/view';
import {SegmentedStatusBar} from '../ui';
import {ambientBus} from '../ambient/ambientBus';
import {useAmbientBus} from '../ambient/useAmbientBus';
import {ReferenceArt} from './ReferenceArt';
import {studioBus} from '../../studio/studioBus';
import {StudioIcon} from '../../studio/StudioIcon';
export const drawingLabel=(s:string)=>s==='unknown'?'Not reported':s.replaceAll('_',' ');
export function ModuleCard({kind,title,tag,description,art,jobs,views,onOpen,emptyLabel}:{kind:ModuleKind;title:string;tag:string;description:string;art:'hx'|'shop'|'site';jobs:JobSummary[];views?:Record<string,JobViewModel>;onOpen:()=>void;emptyLabel:string}) {
 const local=jobs.filter(j=>sameModuleGroup(j.module,kind));
 const latest=[...local].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt))[0];
 const counts=statistics(local);const drawing={...counts.drawing};
 {Object.keys(drawing).forEach(k=>{drawing[k as keyof typeof drawing]=0;});local.forEach(j=>drawing[(views?.[j.id]??presentationJobView(j)).drawing]++);}
 const ref=useRef<HTMLElement>(null);const motion=useAmbientBus();const frame=useRef(0);
 useEffect(()=>()=>{cancelAnimationFrame(frame.current);if(ambientBus.getSnapshot().highlight===kind)ambientBus.highlight(null);},[kind]);
 function light(e:PointerEvent){if(motion.motionPref==='off'||motion.reducedMotion)return;const r=e.currentTarget.getBoundingClientRect();const x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;cancelAnimationFrame(frame.current);frame.current=requestAnimationFrame(()=>{ref.current?.style.setProperty('--light-x',String(x));ref.current?.style.setProperty('--light-y',String(y));});}
 const latestView=latest&&(views?.[latest.id]??presentationJobView(latest));
 return <article ref={ref} className="app-module-card" data-studio-card={art} onPointerMove={light} onPointerEnter={()=>ambientBus.highlight(kind)} onPointerLeave={()=>ambientBus.highlight(null)} onFocus={()=>ambientBus.highlight(kind)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))ambientBus.highlight(null);}}>
 <div className="app-module-id">{tag}<span>ENGINEERING MODULE</span></div>
 <ReferenceArt kind={art}/><div className="app-module-copy"><h2>{title}</h2><p>{description}</p>
 <div className="app-module-latest"><small>LATEST JOB</small>{latest?<><code title={latest.id}>{latest.id}</code><span>{latestView?.calculation} · Drawing: {drawingLabel(latestView?.drawing??'unknown')}</span></>:<span>{emptyLabel}</span>}</div>
 <div className="app-module-strips"><div><span>Calculation</span><SegmentedStatusBar label={`${title} calculation`} segments={Object.entries(counts.calculation).map(([label,value])=>({label,value}))}/></div><div><span>Drawing</span><SegmentedStatusBar label={`${title} drawing`} segments={Object.entries(drawing).map(([label,value])=>({label:drawingLabel(label),value}))}/></div></div>
 <button type="button" onClick={onOpen} aria-label={`Open ${title} module`}>Open module <span aria-hidden="true">↗</span></button>
 <button type="button" className="app-module-3d" onClick={e=>studioBus.open(art,e.currentTarget)} aria-label={`View ${title} in 3D`}><StudioIcon size={17}/>View in 3D</button></div></article>;
}
