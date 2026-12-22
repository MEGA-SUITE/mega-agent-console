import {useEffect} from 'react';
import {presentationJobView} from '../../data/presentation';
import type {JobSummary,ModuleKind} from '../../types/engineering';
import {sameModuleGroup} from '../../utils/moduleGroup';
import {statistics, type JobViewModel} from '../../data/view';
import {ambientBus} from '../ambient/ambientBus';
import {IconArrowRight} from '../common/Icon';
import {studioBus} from '../../studio/studioBus';
import {StudioIcon} from '../../studio/StudioIcon';
import {ReferenceArt, type EquipmentKind} from './ReferenceArt';
export const drawingLabel=(s:string)=>s==='unknown'?'Not reported':s.replaceAll('_',' ');

/** Finished work first, then in progress, then what needs attention, then nothing to show yet. */
const ORDER=['completed','generated','running','generating','failed','queued','not_generated','unknown'];
/** One status channel: a readable count beside a proportional bar. The label carries every count. */
function StatusRow({title,name,counts,done,empty}:{title:string;name:string;counts:Record<string,number>;done:string;empty:string}){
 const total=Object.values(counts).reduce((a,b)=>a+b,0);
 const notes=[counts.failed&&`${counts.failed} failed`,counts.unknown&&`${counts.unknown} not reported`].filter(Boolean);
 return <div className="app-module-status"><span className="app-module-label">{name}</span>
 <div className="app-module-meter" role="img" aria-label={`${title} ${name.toLowerCase()}: ${Object.entries(counts).map(([k,v])=>`${name==='Drawing'?drawingLabel(k):k} ${v}`).join(', ')}`}>{ORDER.filter(k=>counts[k]>0).map(k=><span key={k} data-status={k} style={{flexGrow:counts[k]}}/>)}</div>
 <span className="app-module-count" data-empty={total===0||undefined}>{total===0?empty:<>{counts[done]} of {total} {done}{notes.map(n=><em key={String(n)} data-failed={String(n).endsWith('failed')||undefined}>{n}</em>)}</>}</span></div>;
}

export function ModuleCard({kind,title,description,art,jobs,views,onOpen,emptyLabel}:{kind:ModuleKind;title:string;description:string;art:EquipmentKind;jobs:JobSummary[];views?:Record<string,JobViewModel>;onOpen:()=>void;emptyLabel:string}) {
 const local=jobs.filter(j=>sameModuleGroup(j.module,kind));
 const latest=[...local].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt))[0];
 const counts=statistics(local);const drawing:Record<string,number>={};
 for(const k of Object.keys(counts.drawing))drawing[k]=0;
 for(const j of local)drawing[(views?.[j.id]??presentationJobView(j)).drawing]++;
 useEffect(()=>()=>{if(ambientBus.getSnapshot().highlight===kind)ambientBus.highlight(null);},[kind]);
 // An empty list only means zero when the list really loaded.
 const empty=emptyLabel==='No jobs yet'?'None':'Not reported';
 const latestView=latest&&(views?.[latest.id]??presentationJobView(latest));
 return <article className="app-module-card" data-studio-card={art} onPointerEnter={()=>ambientBus.highlight(kind)} onPointerLeave={()=>ambientBus.highlight(null)} onFocus={()=>ambientBus.highlight(kind)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))ambientBus.highlight(null);}}>
 <ReferenceArt kind={art}/>
 <div className="app-module-copy"><h2>{title}</h2><p>{description}</p>
 <div className="app-module-record">
 <div className="app-module-latest"><span className="app-module-label">Latest job</span>{latest?<div><code title={latest.id}>{latest.id}</code><span>{latestView?.calculation} · Drawing: {drawingLabel(latestView?.drawing??'unknown')}</span></div>:<div><span>{emptyLabel}</span></div>}</div>
 <StatusRow title={title} name="Calculation" counts={counts.calculation} done="completed" empty={empty}/>
 <StatusRow title={title} name="Drawing" counts={drawing} done="generated" empty={empty}/>
 </div>
 <button type="button" onClick={onOpen} aria-label={`Open ${title} module`}><span>Open module</span><IconArrowRight size={16} aria-hidden="true"/></button>
 <button type="button" className="app-module-3d" onClick={e=>studioBus.open(art,e.currentTarget)} aria-label={`View ${title} in 3D`}><StudioIcon size={17}/>View in 3D</button></div></article>;
}
