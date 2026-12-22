import {AppShell} from '../layout/AppShell';
import {agentView} from '../../data/view';
import {act,cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import type {JobSummary} from '../../types/engineering';
import {ModulesHome} from './ModulesHome';
import {CommandCenterAmbient,mount} from './CommandCenterAmbient';
import {ambientBus} from '../ambient/ambientBus';
import {jobView} from '../../data/view';
vi.mock('../cad/VesselViewport3D',()=>({VesselViewport3D:({spec,onClose,onSelectModule}: {spec:{jobId:string};onClose:()=>void;onSelectModule:(m:string)=>void})=><div>Vessel {spec.jobId}<button onClick={()=>onSelectModule('TubeSheet')}>Select tube sheet</button><button onClick={onClose}>Close</button></div>}));
vi.mock('../cad/HeatExchangerGlbViewport3D',()=>({HeatExchangerGlbViewport3D:({onClose}:{onClose:()=>void})=><div>Detailed GLB<button onClick={onClose}>Close</button></div>}));
vi.mock('../cad/TankViewport3D',()=>({TankViewport3D:({spec,onClose}:{spec:{jobId:string};onClose:()=>void})=><div>Tank {spec.jobId}<button onClick={onClose}>Close</button></div>}));
vi.mock('../cad/GeneralArrangementViewport3D',()=>({GeneralArrangementViewport3D:({spec,onClose}:{spec:{jobId:string};onClose:()=>void})=><div>GA {spec.jobId}<button onClick={onClose}>Close</button></div>}));
let intersect:(entries:{isIntersecting:boolean}[])=>void;
const mq={matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()};
beforeEach(()=>{
 vi.stubGlobal('matchMedia',vi.fn(()=>mq));
 vi.stubGlobal('IntersectionObserver',class{constructor(cb:typeof intersect){intersect=cb;}observe(){}disconnect(){}});
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(null);
 ambientBus.reset();
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
const job=(id:string,status='completed',module='HeatExchangerFab',createdAt='2026-12-03T08:00:00Z')=>({id,status,module,createdAt,completedAt:'2026-12-03T08:02:00Z',drawingStatus:undefined,shellId:800}) as unknown as JobSummary;
function home(props:Partial<Parameters<typeof ModulesHome>[0]>={}){return render(<QueryClientProvider client={new QueryClient()}><ModulesHome onSelectModule={vi.fn()} {...props}/></QueryClientProvider>);}
describe('Command Center',()=>{
 it('offers exactly three module launchers with unchanged targets and reference labels',()=>{const select=vi.fn();home({onSelectModule:select});const cards=screen.getAllByRole('article');expect(cards).toHaveLength(3);['Heat Exchanger','Shop Tank','Site Tank'].forEach(t=>fireEvent.click(screen.getByRole('button',{name:`Open ${t} module`})));
 expect(select.mock.calls.map(x=>x[0])).toEqual(['HeatExchangerFab','ShopTank','SiteTank']);expect(screen.getAllByText('Reference illustration')).toHaveLength(3);expect(document.querySelectorAll('.equipment-art')).toHaveLength(3);});
 it('states status counts in words beside the bar, failures included',()=>{home({evidence:{hasData:true},jobs:[job('a'),job('b'),job('c','failed')]});const card=within(screen.getAllByRole('article')[0]);
 expect(card.getByText(/2 of 3 completed/)).toHaveTextContent('1 failed');expect(card.getByRole('img',{name:/Heat Exchanger calculation/})).toHaveAttribute('aria-label',expect.stringContaining('completed 2, failed 1'));
 expect(within(screen.getAllByRole('article')[1]).getAllByText('None')).toHaveLength(2);});
 it('does not claim zero jobs when job data is unavailable',()=>{home({evidence:{hasData:false,offline:true}});const card=within(screen.getAllByRole('article')[1]);expect(card.queryByText('None')).toBeNull();expect(card.getAllByText('Not reported')).toHaveLength(2);});
 it('ships each render at two sizes with reserved space',()=>{home();const art=[...document.querySelectorAll<HTMLImageElement>('.equipment-art')];expect(art.map(i=>i.getAttribute('srcset'))).toEqual(['hx','shop','site'].map(k=>expect.stringMatching(new RegExp(`${k}-640\\.webp 640w, .*${k}-1280\\.webp 1280w`))));art.forEach(i=>{expect(i).toHaveAttribute('width','1280');expect(i).toHaveAttribute('height','720');expect(i).toHaveAttribute('alt','');});});
 it('opens the newest valid incomplete job, not a completed run',()=>{const select=vi.fn();home({onSelectJob:select,jobs:[job('old','running'),job('latest','queued','SiteTank','2026-12-03T09:00:00Z'),job('complete')]});fireEvent.click(screen.getByRole('button',{name:'Open latest incomplete job'}));expect(select).toHaveBeenCalledWith('latest');});
 it('distinguishes offline, network error, stale and empty success',()=>{const h=home({evidence:{hasData:false,offline:true}});expect(screen.getByRole('status')).toHaveTextContent('Offline');expect(screen.queryByText('No jobs yet')).toBeNull();h.unmount();const e=home({evidence:{hasData:false,isError:true,error:new TypeError('fetch')}});expect(screen.getByRole('alert')).toHaveTextContent('Network connection failed');e.unmount();const s=home({jobs:[job('cached')],evidence:{hasData:true,isError:true}});expect(screen.getByRole('status')).toHaveTextContent('Stale data');s.unmount();home({evidence:{hasData:true}});expect(screen.getAllByText('No jobs yet').length).toBeGreaterThan(0);});
 it('renders loading skeletons, filtered empty, observation and unknown evidence',()=>{const h=home({evidence:{hasData:false,isPending:true}});expect(screen.getAllByRole('status')).toHaveLength(3);h.unmount();const j=job('one');home({jobs:[j],jobViews:{one:jobView({...j,drawingStatus:'not_generated'},{})},provenance:{source:'cached',completeness:'partial',observedAt:new Date('2026-12-03T10:00:00Z')}});expect(screen.getAllByText(/Not reported/).length).toBeGreaterThan(0);expect(screen.getAllByText(/Partial dataset/).length).toBeGreaterThan(0);expect(screen.getByRole('img',{name:/Heat Exchanger drawing/})).toHaveAttribute('aria-label',expect.stringContaining('Not reported 1'));fireEvent.click(screen.getByRole('button',{name:'Failed jobs (0)'}));expect(screen.getByText('No failed jobs in the loaded dataset.')).toBeVisible();});
 it('offers duration histogram and table with honest sample labels',()=>{home({jobs:[job('a'),job('b')]});fireEvent.click(screen.getByRole('button',{name:'Histogram'}));expect(screen.getByRole('img',{name:/Submit-to-completion distribution/})).toBeVisible();fireEvent.click(screen.getByRole('button',{name:'Table'}));expect(screen.getByRole('columnheader',{name:'Submit to completion'})).toBeVisible();});
 it('links keyboard focus and hover to the ambient bus',()=>{home();const card=screen.getAllByRole('article')[1];fireEvent.pointerEnter(card);expect(ambientBus.getSnapshot().highlight).toBe('ShopTank');fireEvent.pointerLeave(card);expect(ambientBus.getSnapshot().highlight).toBeNull();fireEvent.focus(within(card).getByRole('button',{name:'Open Shop Tank module'}));expect(ambientBus.getSnapshot().highlight).toBe('ShopTank');});
});
describe('localized ambient lifecycle',()=>{
 it('renders live frames and stops them for visibility, intersection, viewer, motion and context loss',async()=>{
 vi.useFakeTimers();
 const ctx={setTransform:vi.fn(),fillRect:vi.fn(),beginPath:vi.fn(),moveTo:vi.fn(),lineTo:vi.fn(),stroke:vi.fn(),createLinearGradient:()=>({addColorStop:vi.fn()})};
 vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
 vi.stubGlobal('OffscreenCanvas',class{});vi.stubGlobal('Worker',class{onmessage?: (e:{data:{ok:boolean;renderer:string}})=>void;constructor(){queueMicrotask(()=>this.onmessage?.({data:{ok:true,renderer:'Hardware test GPU'}}));}terminate(){}});
 vi.stubGlobal('URL',Object.assign(URL,{createObjectURL:()=> 'blob:test',revokeObjectURL:()=>{}}));
 const el=document.createElement('div');document.body.append(el);vi.spyOn(el,'getBoundingClientRect').mockReturnValue({width:900,height:132} as DOMRect);
 const api=mount(el);intersect([{isIntersecting:true}]);await vi.advanceTimersByTimeAsync(200);expect(api.getStats().frames).toBeGreaterThan(0);
 for(const reason of ['viewer','motion','hidden','intersection','context']){
 if(reason==='viewer')window.dispatchEvent(new CustomEvent('mega:viewer-active',{detail:{active:true}}));
 if(reason==='motion')api.setMode('off');
 if(reason==='hidden'){Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));}
 if(reason==='intersection')intersect([{isIntersecting:false}]);
 if(reason==='context')el.querySelector('canvas')!.dispatchEvent(new Event('webglcontextlost',{cancelable:true}));
 const frames=api.getStats().frames;await vi.advanceTimersByTimeAsync(300);expect(api.getStats().frames).toBe(frames);
 window.dispatchEvent(new CustomEvent('mega:viewer-active',{detail:{active:false}}));api.setMode('auto');Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));intersect([{isIntersecting:true}]);el.querySelector('canvas')!.dispatchEvent(new Event('webglcontextrestored'));await vi.advanceTimersByTimeAsync(150);
 }
 api.destroy();el.remove();vi.useRealTimers();
 });
 it('records visibility, viewer events, context loss and releases all resources',()=>{const el=document.createElement('div');document.body.append(el);const api=mount(el);intersect([{isIntersecting:true}]);window.dispatchEvent(new CustomEvent('mega:viewer-active',{detail:{active:true}}));expect(api.getStats().reasons).toContain('viewer');window.dispatchEvent(new CustomEvent('mega:viewer-active',{detail:{active:false}}));expect(api.getStats().reasons).not.toContain('viewer');el.querySelector('canvas')!.dispatchEvent(new Event('webglcontextlost',{cancelable:true}));expect(api.getStats().reasons).toContain('context');Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));expect(api.getStats().running).toBe(false);Object.defineProperty(document,'hidden',{configurable:true,value:false});api.destroy();expect(el.children.length).toBe(0);el.remove();});
 it('respects OS reduced motion even when the application preference is On',()=>{vi.stubGlobal('matchMedia',vi.fn(()=>({...mq,matches:true})));ambientBus.reset();ambientBus.setMotionPref('on');render(<CommandCenterAmbient/>);const el=document.querySelector('.app-cc-ambient') as HTMLElement & {ambientStats:()=>{mode:string;frames:number}};expect(el.ambientStats().frames).toBe(0);});
 it('follows in-app motion and shared viewer suspension without full-page self-suspension',()=>{render(<CommandCenterAmbient/>);const el=document.querySelector('.app-cc-ambient') as HTMLElement & {ambientStats:()=>{mode:string;reasons:string[];running:boolean}};act(()=>ambientBus.setMotionPref('off'));expect(el.ambientStats().mode).toBe('off');act(()=>ambientBus.setMotionPref('on'));expect(el.ambientStats().mode).toBe('on');act(()=>ambientBus.suspend('page'));expect(el.ambientStats().reasons).not.toContain('shared-viewer-or-overlay');act(()=>ambientBus.suspend('twin3d'));expect(el.ambientStats().reasons).toContain('shared-viewer-or-overlay');act(()=>ambientBus.resume('twin3d'));expect(el.ambientStats().reasons).not.toContain('shared-viewer-or-overlay');intersect([{isIntersecting:false}]);expect(el.ambientStats().running).toBe(false);});
});


it.each([[true,true,false], [undefined,undefined,undefined]])('keeps command strip, rail and sidebar consistent: %j', (...values) => {
 const agents=values.map((online,i)=>({agentId:String(i),name:String(i),online})) as unknown as import('../../api').PairedAgentInfo[];
 render(<QueryClientProvider client={new QueryClient()}><AppShell page="modules" workspaceModule={null} jobs={[]} agents={agents} apiOk={true} onRefresh={()=>{}} onGoHome={()=>{}} onNavigate={()=>{}} onSelectModule={()=>{}} onSelectJob={()=>{}} session={{userId:'test',email:'test@example.test',apiKey:'synthetic',expiresAt:9999999999999}} onLogout={()=>{}}><ModulesHome onSelectModule={()=>{}} workstations={agents.map(a=>({id:a.agentId,name:a.agentId,...agentView(a,a as unknown as Record<string,unknown>)}))}/></AppShell></QueryClientProvider>);
 const known=values[0]!==undefined;
 expect(document.querySelector('.app-cc-titleblock')?.textContent).toContain(known?'2 / 3':'Not reported');
 expect(document.querySelector('.pipeline-rail')?.textContent).toContain(known?'2 online':'Not reported');
 expect(document.querySelector('.sidebar-system-status')?.textContent).toContain(known?'2/3 agent online':'Not reported');
});

for(const reported of [false,true])it(`Command Center strips and recent jobs respect raw evidence ${reported}`,()=>{
 const j={...job('evidence'),drawingStatus:'not_generated' as const,drawingStatusReported:reported};
 home({jobs:[j]});
 expect(screen.getByRole('img',{name:/Heat Exchanger drawing/})).toHaveAttribute('aria-label',expect.stringContaining(`${reported?'not generated':'Not reported'} 1`));
 expect(screen.getByRole('img',{name:/Drawing summary/})).toHaveAttribute('aria-label',expect.stringContaining(`${reported?'not generated':'Not reported'} 1`));
 expect(screen.getAllByText(`Drawing: ${reported?'not generated':'Not reported'}`).length).toBeGreaterThan(0);
});
