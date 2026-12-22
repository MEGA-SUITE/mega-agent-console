// Header reference linework: the card renders' own models, as hidden-line-removed CAD edges.
import { useEffect, useRef } from 'react';
import { useTheme } from '../../theme/useTheme';
import { useAmbientBus } from '../ambient/useAmbientBus';
import hxLines from '../../assets/equipment/hx.json';
import shopLines from '../../assets/equipment/shop.json';
import siteLines from '../../assets/equipment/site.json';
/* Exported by scripts/equipment-art from the same meshes and camera as the card renders. No job inputs. */
const NS = 'http://www.w3.org/2000/svg';
type ModelKey = 'hx' | 'shop' | 'site';
type Theme = 'dark' | 'light';
type Mode = 'auto' | 'on' | 'off';
type Point = number[];
/** c: 0 silhouette, 1 edge, 2 weld seam, 3 centreline. Points are thousandths of the render's half height. */
type Line = { c: number; points: Point[] };
type Emit = (points: Point[], color: string, alpha: number, width: number) => void;
type Capability = { ok: boolean; renderer: string };
interface Visibility { visible: boolean; running: boolean; static: boolean; reasons: string[] }
const KEYS: ModelKey[] = ['hx', 'shop', 'site'];
const SOFTWARE = /swiftshader|llvmpipe|software|basic render|microsoft basic/i;
const palettes = {
  dark: { base:'#242d38', end:'#1d2530', grid:'#9aabba', inks:['#d3dce3','#a9b8c5','#8c9dad','#c9b27c'] },
  light: { base:'#f7f4ed', end:'#ece8df', grid:'#737f86', inks:['#34424f','#55646f','#75828b','#8a6f37'] }
};
const WEIGHTS=[1,.75,.6,.6], ALPHAS=[.72,.52,.36,.42];
/** Drawing centres as a fraction of the band width, clear of the title and the caption. */
const SLOTS=[.505,.68,.82], NARROW_SLOTS=[0,.62,.78];
const { azimuth: AZIMUTH, elevation: ELEVATION } = hxLines.camera;
const DISTANCE=[hxLines,shopLines,siteLines].map(m=>m.camera.distance);
/** Long dash, gap, short dash, gap: drafting centreline, cut in model space so it needs no canvas state. */
function centreline(a: Point,b: Point): Line[]{
  const length=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]),at=(d: number)=>a.map((v,k)=>v+(b[k]-v)*Math.min(1,d/length)),out: Line[]=[];
  for(let d=0;d<length;d+=300){out.push({c:3,points:[at(d),at(d+190)]});if(d+225<length)out.push({c:3,points:[at(d+225),at(d+262)]});}
  return out;
}
function geometry(kind: ModelKey): Line[] {
  const source=({hx:hxLines,shop:shopLines,site:siteLines})[kind];
  return (source.lines as number[][]).flatMap(([c,...v])=>{
    const points: Point[]=[];for(let i=0;i<v.length;i+=3)points.push([v[i]/1000,v[i+1]/1000,v[i+2]/1000]);
    return c===3?centreline(points[0].map(n=>n*1000),points[points.length-1].map(n=>n*1000)).map(l=>({c:3,points:l.points.map(p=>p.map(n=>n/1000))})):[{c,points}];
  });
}
const MODELS=KEYS.map(geometry);
// Driver initialization can be slow on a cold GPU. Probe off the input thread.
function capability(done: (value: Capability) => void){
  let worker: Worker | undefined,url: string | undefined,timeout: ReturnType<typeof setTimeout> | undefined,finished=false;
  const finish=(value: Capability)=>{if(finished)return;finished=true;clearTimeout(timeout);worker?.terminate();if(url)URL.revokeObjectURL(url);done(value);};
  try{
    if(!globalThis.OffscreenCanvas||!globalThis.Worker)throw Error('Worker probe unavailable');
    const source=`let gl;try{const c=new OffscreenCanvas(1,1);gl=c.getContext('webgl2',{failIfMajorPerformanceCaveat:true});if(!gl)postMessage({ok:false,renderer:'WebGL2 unavailable'});else{const ext=gl.getExtension('WEBGL_debug_renderer_info');const renderer=gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER);postMessage({ok:!${SOFTWARE}.test(renderer),renderer});}}catch{postMessage({ok:false,renderer:'Worker capability probe failed'});}finally{gl?.getExtension('WEBGL_lose_context')?.loseContext();}`;
    url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));worker=new Worker(url);
    worker.onmessage=e=>finish(e.data);worker.onerror=()=>finish({ok:false,renderer:'Worker probe blocked'});
    timeout=setTimeout(()=>finish({ok:false,renderer:'Worker probe timeout'}),3000);
  }catch{queueMicrotask(()=>finish({ok:false,renderer:'Worker probe unavailable'}));}
  return ()=>{finished=true;clearTimeout(timeout);worker?.terminate();if(url)URL.revokeObjectURL(url);};
}

/** Mount into an empty, positioned region with an explicit height (recommended 132px).
 * Callback receives {visible, running, static, reasons}; pause/resume accept reason strings.
 */
export function mount(element: HTMLElement, {theme='dark',mode='auto',onVisibilityChange}: {theme?: Theme; mode?: Mode; onVisibilityChange?: (state: Visibility) => void}={}) {
  if(!(element instanceof HTMLElement))throw new TypeError('mount requires an HTMLElement');
  if(!palettes[theme]||!['auto','on','off'].includes(mode))throw new TypeError('Invalid ambient options');
  const started=performance.now(), root=document.createElement('div');
  root.setAttribute('aria-hidden','true');root.style.cssText='position:absolute;inset:0;overflow:hidden;pointer-events:none;contain:strict';element.append(root);
  const svg=document.createElementNS(NS,'svg');svg.setAttribute('preserveAspectRatio','none');svg.style.cssText='position:absolute;inset:0;width:100%;height:100%';root.append(svg);
  const canvas=document.createElement('canvas');canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:none';root.append(canvas);
  const ctx=canvas.getContext('2d',{alpha:false});
  const reduced=matchMedia('(prefers-reduced-motion: reduce)'),forced=matchMedia('(forced-colors: active)');
  let cap={ok:false,renderer:'Not probed (static preference)'},probed=false,probing=false,cancelProbe: (() => void) | null | undefined;
  let w=1,h=132,dpr=1,raf=0,timer=0,dead=false,inView=false,hover: ModelKey | null=null,from=[1,1,1],weights=[1,1,1],hoverAt=0;
  let last=0,clock=0,px=0,tier=navigator.hardwareConcurrency<=4||(navigator as Navigator & {connection?: {saveData?: boolean}}).connection?.saveData?1:2;
  let samples: number[]=[],bad=0,signature='',needsSize=true;
  const reasons=new Set<string>(), stats={frames:0,cpuMs:0,maxCpuMs:0,lastCpuMs:0,intervals:[] as number[],cpuSamples:[] as number[],probeWallMs:0,tier,renderer:cap.renderer,startupMs:0,staticPaints:0,staticMs:0};
  const motion=()=>mode!=='off'&&!reduced.matches&&!forced.matches&&cap.ok&&tier>0&&!!ctx;
  const blocked=()=>document.hidden||!inView||reasons.size>0||w<1||h<1;
  /** Same projection as the render camera; live mode only turns the model a degree or two about its axis. */
  const project=(index: number,t: number)=>{
    const amp=mode==='on'?0.045:0.016, yaw=AZIMUTH+(t?Math.sin(t/19+index)*amp:0)+(mode==='on'?px*0.018:0);
    const cy=Math.cos(yaw),sy=Math.sin(yaw),ce=Math.cos(ELEVATION),se=Math.sin(ELEVATION),d=DISTANCE[index];
    const unit=w<560?h*.36:.485*Math.min(h,w/900*132),ox=w*(w<560?.84:(w<860?NARROW_SLOTS:SLOTS)[index]),oy=h*.5;
    return ([x,y,z]: Point)=>{const f=x*sy+y*cy,k=unit*d/(d-(z*se-f*ce));return [ox+(x*cy-y*sy)*k,oy-(f*se+z*ce)*k];};
  };
  function segments(t: number,emit: Emit){
    MODELS.forEach((model,index)=>{
      if(index<(w<560?2:w<860?1:0))return; // narrower bands drop drawings rather than run them under the title
      const to=project(index,t);
      for(const {c,points} of model){
        if(tier===1&&c===2)continue;
        emit(points.map(to),palettes[theme].inks[c],Math.min(.95,ALPHAS[c]*weights[index]),WEIGHTS[c]);
      }
    });
  }
  function pattern(line: Emit){
    const p=palettes[theme];
    for(let x=Math.round(w*.37);x<w;x+=24)line([[x,0],[x,h]],p.grid,.065,.5);
    for(let y=12;y<h;y+=24)line([[w*.36,y],[w,y]],p.grid,.065,.5);
  }
  function size(){const r=element.getBoundingClientRect();w=r.width;h=r.height;needsSize=false;dpr=Math.max(.65,Math.min(devicePixelRatio||1,tier===1?1:2,Math.sqrt(700000/Math.max(1,w*h))));}
  function still(){
    const at=performance.now();if(needsSize)size();const p=palettes[theme];
    svg.setAttribute('viewBox',`0 0 ${Math.max(1,w)} ${Math.max(1,h)}`);
    // SVG uses the exact same projection, palette, and line sources as live mode.
    let body=`<rect width="${w}" height="${h}" fill="${p.base}"/>`;
    const line: Emit=(points,c,alpha,width)=>{body+=`<path d="M${points.map(q=>`${q[0].toFixed(2)} ${q[1].toFixed(2)}`).join('L')}" fill="none" stroke="${c}" opacity="${alpha.toFixed(3)}" stroke-width="${width}" stroke-linejoin="round"/>`;};
    pattern(line);segments(0,line);svg.innerHTML=body;
    stats.staticPaints++;stats.staticMs+=performance.now()-at;
  }
  function paint(t: number){
    if(!ctx)return;
    if(needsSize)size();const cw=Math.max(1,Math.round(w*dpr)),ch=Math.max(1,Math.round(h*dpr));
    if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch;}
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.globalAlpha=1;
    const p=palettes[theme],g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,p.base);g.addColorStop(1,p.end);ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
    const line: Emit=(points,c,alpha,width)=>{ctx.strokeStyle=c;ctx.globalAlpha=alpha;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(points[0][0],points[0][1]);for(let i=1;i<points.length;i++)ctx.lineTo(points[i][0],points[i][1]);ctx.stroke();};
    pattern(line);segments(t,line);
    if(theme==='dark'){ctx.globalAlpha=.12;const vignette=ctx.createLinearGradient(0,0,0,h);vignette.addColorStop(0,'#0b111b');vignette.addColorStop(.5,'transparent');vignette.addColorStop(1,'#0b111b');ctx.fillStyle=vignette;ctx.fillRect(0,0,w,h);}
    ctx.globalAlpha=1;
  }
  function stop(){clearTimeout(timer);cancelAnimationFrame(raf);timer=raf=0;last=0;samples=[];canvas.style.display='none';canvas.width=canvas.height=1;}
  function schedule(){const fps=tier===1?12:mode==='on'?30:20;timer=window.setTimeout(()=>{timer=0;raf=requestAnimationFrame(frame);},Math.max(0,1000/fps-5));}
  function frame(now: number){raf=0;if(dead||blocked()||!motion()){sync();return;}
    const at=performance.now(),dt=last?now-last:0;if(last){clock+=Math.min(dt,100)/1000;stats.intervals.push(dt);if(stats.intervals.length>600)stats.intervals.shift();}last=now;
    const k=Math.min(1,(now-hoverAt)/500),ease=k*k*(3-2*k);
    weights=from.map((v,i)=>v+((!hover?1:KEYS[i]===hover?1.3:.45)-v)*ease);
    paint(clock);canvas.style.display='block';
    const cost=performance.now()-at;stats.frames++;stats.cpuMs+=cost;stats.lastCpuMs=cost;stats.maxCpuMs=Math.max(stats.maxCpuMs,cost);stats.cpuSamples.push(cost);if(stats.cpuSamples.length>600)stats.cpuSamples.shift();
    const target=1000/(tier===1?12:mode==='on'?30:20);
    samples.push(Math.max(cost/8,dt/(target*1.8)));if(samples.length===60){samples.sort((a,b)=>a-b);bad=samples[54]>1?bad+1:0;samples=[];if(bad>=2){tier=Math.max(0,tier-1);stats.tier=tier;bad=0;needsSize=true;if(!tier){still();sync();return;}}}
    schedule();
  }
  function sync(){if(dead)return;
    if(probing&&(blocked()||mode==='off'||reduced.matches||forced.matches)){cancelProbe?.();cancelProbe=null;probing=false;probed=false;}
    if(!probed&&mode!=='off'&&!reduced.matches&&!forced.matches&&!blocked()){probed=probing=true;const at=performance.now();cancelProbe=capability(result=>{if(dead)return;probing=false;cancelProbe=null;cap=result;stats.renderer=cap.renderer;stats.probeWallMs=performance.now()-at;sync();});}
    const running=motion()&&!blocked();
    if(running){if(!raf&&!timer){last=0;raf=requestAnimationFrame(frame);}}
    else {stop();}
    const state={visible:inView&&!document.hidden,running,static:!running,reasons:[...reasons,...(document.hidden?['document-hidden']:[]),...(!inView?['outside-viewport']:[]),...(!motion()?['static-preference-or-capability']:[])]};
    const next=JSON.stringify(state);if(next!==signature){signature=next;onVisibilityChange?.(state);}
  }
  const visibility=()=>sync(),pref=()=>{still();sync();},viewer=(e: Event)=>{(e as CustomEvent<{active?: boolean}>).detail?.active?api.pause('viewer'):api.resume('viewer');};
  const pointer=(e: PointerEvent)=>{if(mode!=='on'||blocked())return;const r=element.getBoundingClientRect();px=(e.clientX-r.left)/Math.max(1,w)-.5;};
  const leave=()=>{px=0;};
  const lost=(e: Event)=>{e.preventDefault();reasons.add('context');still();sync();};
  const restored=()=>{reasons.delete('context');probed=false;sync();};
  document.addEventListener('visibilitychange',visibility);window.addEventListener('mega:viewer-active',viewer);
  reduced.addEventListener('change',pref);forced.addEventListener('change',pref);
  element.addEventListener('pointermove',pointer,{passive:true});element.addEventListener('pointerleave',leave);
  canvas.addEventListener('contextlost',lost);canvas.addEventListener('contextrestored',restored);
  canvas.addEventListener('webglcontextlost',lost);canvas.addEventListener('webglcontextrestored',restored);
  const ro=new ResizeObserver(()=>{needsSize=true;still();sync();});ro.observe(element);
  const io=new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;sync();},{threshold:0});io.observe(element);
  const api={
    setTheme(t: Theme){if(dead)return;if(!palettes[t])throw new TypeError('Unknown theme');theme=t;still();},
    setMode(m: Mode){if(dead)return;if(!['auto','on','off'].includes(m))throw new TypeError('Unknown mode');mode=m;still();sync();},
    setHover(key: ModelKey | null){if(dead)return;if(key!==null&&!KEYS.includes(key))throw new TypeError('Unknown module');from=[...weights];hover=key;hoverAt=performance.now();if(!motion()||blocked()){weights=KEYS.map(k=>!key?1:k===key?1.3:.45);still();}},
    pause(reason='manual'){if(dead)return;reasons.add(reason);still();sync();},
    resume(reason='manual'){if(dead)return;reasons.delete(reason);sync();},
    getStats(){return {...stats,cpuSamples:[...stats.cpuSamples],intervals:[...stats.intervals],running:!!(raf||timer),mode,theme,hover,backingBytes:canvas.width*canvas.height*4,reasons:[...reasons],capability:cap};},
    destroy(){if(dead)return;dead=true;cancelProbe?.();stop();ro.disconnect();io.disconnect();document.removeEventListener('visibilitychange',visibility);window.removeEventListener('mega:viewer-active',viewer);reduced.removeEventListener('change',pref);forced.removeEventListener('change',pref);element.removeEventListener('pointermove',pointer);element.removeEventListener('pointerleave',leave);canvas.removeEventListener('contextlost',lost);canvas.removeEventListener('contextrestored',restored);canvas.removeEventListener('webglcontextlost',lost);canvas.removeEventListener('webglcontextrestored',restored);root.remove();}
  };
  still();stats.startupMs=performance.now()-started;return api;
}


export function CommandCenterAmbient() {
 const host=useRef<HTMLDivElement & {ambientStats?: () => ReturnType<ReturnType<typeof mount>['getStats']>}>(null), controller=useRef<ReturnType<typeof mount> | null>(null);
 const {theme}=useTheme(); const bus=useAmbientBus();
 useEffect(()=>{if(!host.current)return;const api=mount(host.current);controller.current=api;
 // Read-only diagnostic surface for real-GPU cost measurements.
 host.current.ambientStats=()=>api.getStats();
 return ()=>{api.destroy();controller.current=null;};},[]);
 useEffect(()=>{controller.current?.setTheme(theme);},[theme]);
 useEffect(()=>{controller.current?.setMode(bus.reducedMotion||bus.contrastMore?'off':bus.motionPref);},[bus.motionPref,bus.reducedMotion,bus.contrastMore]);
 useEffect(()=>{const key=bus.highlight==='ShopTank'?'shop':bus.highlight==='SiteTank'?'site':bus.highlight?'hx':null;controller.current?.setHover(key);},[bus.highlight]);
 useEffect(()=>{const suspended=bus.reasons.some(r=>r!=='page'); suspended?controller.current?.pause('shared-viewer-or-overlay'):controller.current?.resume('shared-viewer-or-overlay');},[bus.reasons]);
 return <div ref={host} className="app-cc-ambient" aria-hidden="true"/>;
}
