import { presentationJobView } from '../../data/presentation';
import { FreshnessChip, observedTime } from '../layout/PresentationStatus';
import {useState} from 'react';
import type {JobSummary,ModuleKind} from '../../types/engineering';
import {listState,provenance as makeProvenance,resumeTarget,statistics, type DataProvenance,type QueryEvidence,type JobViewModel,type AgentConnectivity} from '../../data/view';
import {Button,Skeleton,ErrorState,SegmentedStatusBar} from '../ui';
import {useAmbientSuspend} from '../ambient/useAmbientBus';
import {DurationTrendChart} from './DurationTrendChart';
import {ModuleCard,drawingLabel} from './ModuleCard';
import {CommandCenterAmbient} from './CommandCenterAmbient';
import '../../styles/app/command-center.css';
export interface CommandCenterProps {
 onSelectModule:(module:ModuleKind)=>void; jobs?:JobSummary[];
 onSelectJob?:(id:string)=>void; onRetry?:()=>void;
 evidence?:QueryEvidence; provenance?:DataProvenance; jobViews?:Record<string,JobViewModel>;
 sessionLabel?:string; workstations?:readonly {id:string;name:string;connectivity:AgentConnectivity;version?:string;pairedAt?:Date}[];
 workstationProvenance?:DataProvenance;
}
const MODULES=[{kind:'HeatExchangerFab',title:'Heat Exchanger',art:'hx',description:'Shell-and-tube fabrication, tube sheet, bonnet flange and general arrangement.'},{kind:'ShopTank',title:'Shop Tank',art:'shop',description:'Shop-built vessels, dished heads and supports. Calculation, BOM and drawing.'},{kind:'SiteTank',title:'Site Tank',art:'site',description:'Field-erected storage, shell courses and roof framing. Calculation and drawing.'}] as const;
export function ModulesHome({onSelectModule,jobs=[],onSelectJob,onRetry,evidence,provenance,jobViews,sessionLabel,workstations,workstationProvenance}:CommandCenterProps){
 // Stop the legacy full-page Duty Field while this localized composition is mounted.
 useAmbientSuspend('page',true);
 const [filter,setFilter]=useState<'all'|'failed'>('all');
 const q=evidence??{hasData:jobs.length>0};const p=provenance??makeProvenance(q);
 const sorted=[...jobs].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
 const visible=filter==='failed'?sorted.filter(j=>j.status==='failed'):sorted;
 const state=listState(q,jobs.length,visible.length);const stats=statistics(jobs),resume=resumeTarget(jobs);
 const unavailable=state.state==='error'||state.state==='offline';
 const drawing={...stats.drawing};{Object.keys(drawing).forEach(k=>{drawing[k as keyof typeof drawing]=0;});jobs.forEach(j=>drawing[(jobViews?.[j.id]??presentationJobView(j)).drawing]++);}
 const emptyLabel=unavailable?'Job data unavailable':!evidence?'Job history not reported':'No jobs yet';
 return <div className="app-command-center" data-state={state.state}>
 <header className="app-cc-header"><CommandCenterAmbient/><div className="app-cc-heading"><small>MEGA / ENGINEERING WORKSPACE</small><h1>Command Center</h1><p>From engineering intent to fabrication detail.</p></div><span className="app-cc-header-note">Reference geometry</span></header>
 <div className="app-cc-titleblock"><span><small>SESSION</small>{sessionLabel??'Not reported'}</span><span><small>WORKSTATIONS ONLINE / PAIRED</small>{workstations&&workstations.every(w=>w.connectivity!=='unknown')?`${workstations.filter(w=>w.connectivity==='online').length} / ${workstations.length}`:'Not reported'}</span><span><small>OBSERVATION</small>{p.observedAt&&Number.isFinite(p.observedAt.getTime())?observedTime(p.observedAt):'Not reported'}</span><Button variant="primary" disabled={!resume||!onSelectJob} onClick={()=>resume&&onSelectJob?.(resume)}>Open latest incomplete job</Button></div>
 <div className="app-cc-freshness"><FreshnessChip provenance={p}/><span>Statistics describe the loaded dataset only</span></div>
 {state.state==='initialLoading'?<div className="app-cc-module-grid">{MODULES.map(m=><Skeleton key={m.kind} label={`Loading ${m.title}`}/>)}</div>:<div className="app-cc-module-grid">{MODULES.map(m=><ModuleCard key={m.kind} {...m} jobs={jobs} views={jobViews} onOpen={()=>onSelectModule(m.kind)} emptyLabel={emptyLabel}/>)}</div>}
 {(state.state==='error'||state.state==='staleAfterFailedRefresh')&&<ErrorState kind={state.error?.kind??'unknown'} onRetry={onRetry}/>}
 {state.state==='offline'&&<p role="status" className="app-cc-notice">Offline — job data is unavailable or last observed. Reconnect to refresh.</p>}
 {state.state==='staleAfterFailedRefresh'&&<p role="status">Stale data — refresh failed. Showing previously loaded jobs.</p>}
 <div className="app-cc-bento" data-ambient-quiet><section className="app-cc-panel app-cc-recent"><header><div><small>01 / JOB REGISTER</small><h2>Recent engineering jobs</h2></div><Button aria-pressed={filter==='failed'} onClick={()=>setFilter(v=>v==='all'?'failed':'all')}>{filter==='all'?`Failed jobs (${stats.calculation.failed})`:'Show all jobs'}</Button></header>
 {state.state==='filteredEmpty'?<p>No failed jobs in the loaded dataset.</p>:visible.length===0?<p>{state.state==='initialLoading'?'Loading jobs…':emptyLabel}</p>:<ul>{visible.slice(0,5).map(j=>{const v=jobViews?.[j.id]??presentationJobView(j);return <li key={j.id}><button disabled={!onSelectJob} onClick={()=>onSelectJob?.(j.id)}><code>{j.id}</code><span>{j.module}</span><span>{v.calculation}</span><span>Drawing: {drawingLabel(v.drawing)}</span></button></li>;})}</ul>}
 </section><section className="app-cc-panel"><small>02 / CONNECTIVITY</small><h2>Workstation availability</h2>{workstations?.length?<ul>{workstations.map(w=><li key={w.id}>{w.name} · {w.connectivity==='unknown'?'Not reported':w.connectivity}<small>{w.version?`Version ${w.version}`:'Version not reported'} · CAD readiness not reported</small></li>)}</ul>:<p>{workstations?'No paired workstations reported':'Workstation data not reported'}</p>}{workstationProvenance&&<FreshnessChip provenance={workstationProvenance}/>}<p>Agent connectivity describes availability to receive work.</p></section>
 <section className="app-cc-panel"><small>03 / LOADED DATASET</small><h2>Operational statistics</h2><div className="app-cc-numbers">{[['Jobs',stats.total],['Running',stats.calculation.running],['Completed',stats.calculation.completed],['Failed',stats.calculation.failed]].map(([k,v])=><span key={k}><strong>{v}</strong>{k}</span>)}</div><p>Last completed: {stats.lastCompletedAt?.toLocaleString()??'Not reported'}</p><FreshnessChip provenance={p}/></section>
 <section className="app-cc-panel"><small>04 / SEPARATE STATUS CHANNELS</small><h2>Calculation & drawing</h2><p>Calculation</p><SegmentedStatusBar label="Calculation summary" segments={Object.entries(stats.calculation).map(([label,value])=>({label,value}))}/><p>Drawing</p><SegmentedStatusBar label="Drawing summary" segments={Object.entries(drawing).map(([label,value])=>({label:drawingLabel(label),value}))}/><p>{drawing.generated} generated · {drawing.generating} generating · {drawing.failed} failed · {drawing.not_generated} not generated · {drawing.unknown} Not reported</p></section></div>
 <DurationTrendChart jobs={jobs}/>
 </div>;
}
