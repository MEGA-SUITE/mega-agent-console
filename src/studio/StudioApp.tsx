import { useEffect, useMemo, useRef, useState } from "react";
import type { Group } from "three";
import { EQUIPMENT, loadManifest } from "./core/equipment";
import { stageAt } from "./core/explode";
import { VIEW_LABELS, type ViewName } from "./core/camera";
import { QUALITY, QUALITY_LABELS, presetForGpu, type QualityChoice, type QualitySettings } from "./core/quality";
import { actions, isVisible, useStudio, type Axis, type Finish, type Lighting, type Selection, type StudioStore } from "./core/store";
import type { EquipmentKey, Manifest, Part } from "./core/types";
import { gpuInfo, writeQuality } from "./preferences";
import { StudioCanvas, type SceneHandle } from "./scene/StudioCanvas";
import { fetchModel, parseModel } from "./scene/loadModel";
import { StudioIcon } from "./StudioIcon";

interface Props {
  store: StudioStore;
  reduced: boolean;
  open: boolean;
  failed: boolean;
  onExit: () => void;
  onScene: (h: SceneHandle) => void;
  onFailed: () => void;
  onProgress: (f: number) => void;
}

interface Loaded {
  equipment: EquipmentKey;
  quality: QualitySettings;
  manifest: Manifest;
  scene: Group;
}

export default function StudioApp({ store, reduced, open, onExit, onScene, onFailed, onProgress }: Props) {
  const equipment = useStudio(store, (s) => s.equipment);
  const choice = useStudio(store, (s) => s.quality);
  const gpu = useMemo(gpuInfo, []);
  const quality = QUALITY[choice === "auto" ? (gpu ? presetForGpu(gpu.renderer, gpu.maxTexture) : "performance") : choice];
  const [parsed, setLoaded] = useState<Loaded | null>(null);
  // Never mount a renderer on a model that was prepared for another one.
  const loaded = parsed?.equipment === equipment && parsed.quality === quality ? parsed : null;
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [error, setError] = useState<string | null>(gpu ? null : "This browser or graphics driver does not provide WebGL 2, which the live model needs. The component list is still available.");
  const [progress, setProgress] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [panel, setPanel] = useState(() => window.innerWidth > 900);
  const fail = useRef(onFailed);
  const report = useRef(onProgress);
  useEffect(() => {
    fail.current = onFailed;
    report.current = onProgress;
  });

  useEffect(() => {
    if (!gpu) fail.current();
  }, [gpu]);

  // A parsed model belongs to one renderer, so a new quality level parses the cached file again.
  useEffect(() => {
    const stop = new AbortController();
    let alive = true;
    setLoaded(null);
    setProgress(0);
    void (async () => {
      try {
        const m = await loadManifest(equipment);
        if (!alive) return;
        setManifest(m);
        if (!gpu) return;
        const file = await fetchModel(equipment, (f) => {
          if (!alive) return;
          setProgress(f);
          report.current(f);
        }, stop.signal);
        if (!alive) return;
        report.current(1);
        const scene = await parseModel(file);
        if (alive) {
          setError(null);
          setLoaded({ equipment, quality, manifest: m, scene });
        }
      } catch (e) {
        if (!alive) return;
        console.error(e);
        setError("The model could not be loaded. Check the connection and try again.");
        fail.current();
      }
    })();
    return () => {
      alive = false;
      stop.abort();
    };
  }, [equipment, gpu, quality, attempt]);

  return (
    <div className="studio-app">
      <div className="studio-canvas" aria-label={manifest ? `Interactive 3D model: ${manifest.title}` : "Loading model"} role="img">
        {loaded && !error && (
          <StudioCanvas
            key={`${equipment}-${choice}-${attempt}`}
            store={store} manifest={loaded.manifest} scene={loaded.scene} quality={quality} reduced={reduced} inset={panel && window.innerWidth > 900 ? 278 : 0}
            onReady={onScene}
            onLost={() => {
              setError("The graphics driver stopped responding. The model can be loaded again.");
            }}
          />
        )}
      </div>
      {error && (
        <div className="studio-fallback" role="alert">
          <StudioIcon size={44} />
          <h2>{gpu ? "Model unavailable" : "Live 3D is not available here"}</h2>
          <p>{error}</p>
          {gpu && <button type="button" className="studio-btn" onClick={() => { setError(null); setAttempt((n) => n + 1); }}>Try again</button>}
        </div>
      )}
      {!loaded && !error && open && <p className="studio-switching" role="status">Loading {EQUIPMENT.find((e) => e.key === equipment)?.title}… {Math.round(progress * 100)}%</p>}

      <div className="studio-chrome" inert={!open}>
        <Toolbar store={store} panel={panel} onPanel={() => setPanel((p) => !p)} onExit={onExit} />
        {manifest && panel && <AssemblyTree key={manifest.key} store={store} manifest={manifest} />}
        {manifest && <PartInfo store={store} manifest={manifest} />}
        {manifest && !error && <Dock store={store} manifest={manifest} />}
      </div>
      {manifest && <HoverLabel store={store} manifest={manifest} />}
    </div>
  );
}

// ---- toolbar -------------------------------------------------------------------------------------
function Toolbar({ store, panel, onPanel, onExit }: { store: StudioStore; panel: boolean; onPanel: () => void; onExit: () => void }) {
  const equipment = useStudio(store, (s) => s.equipment);
  const quality = useStudio(store, (s) => s.quality);
  const [full, setFull] = useState(Boolean(document.fullscreenElement));
  useEffect(() => {
    const on = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  return (
    <header className="studio-bar">
      <div className="studio-brand"><StudioIcon size={22} /><b>MEGA</b><span>3D Engineering Studio</span></div>
      <button type="button" className="studio-btn" aria-pressed={panel} onClick={onPanel}>Assembly</button>
      <div className="studio-seg studio-equipment" role="group" aria-label="Equipment">
        {EQUIPMENT.map((e) => (
          <button key={e.key} type="button" aria-pressed={equipment === e.key} onClick={() => equipment !== e.key && store.set(actions.equipment(e.key as EquipmentKey))}>{e.title}</button>
        ))}
      </div>
      <label className="studio-field"><span>Quality</span>
        <select value={quality} onChange={(e) => { const v = e.target.value as QualityChoice; writeQuality(v); store.set({ quality: v }); }}>
          {(Object.keys(QUALITY_LABELS) as QualityChoice[]).map((q) => <option key={q} value={q}>{QUALITY_LABELS[q]}</option>)}
        </select>
      </label>
      {document.fullscreenEnabled && (
        <button type="button" className="studio-btn" aria-pressed={full} onClick={() => void (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined)}>
          {full ? "Leave fullscreen" : "Fullscreen"}
        </button>
      )}
      <button type="button" className="studio-btn studio-exit" onClick={onExit}>Exit studio <kbd>Esc</kbd></button>
    </header>
  );
}

// ---- assembly tree -------------------------------------------------------------------------------
function AssemblyTree({ store, manifest }: { store: StudioStore; manifest: Manifest }) {
  const hidden = useStudio(store, (s) => s.hidden);
  const isolated = useStudio(store, (s) => s.isolated);
  const selected = useStudio(store, (s) => s.selected);
  const [shut, setShut] = useState<ReadonlySet<string>>(new Set());
  const list = useRef<HTMLDivElement>(null);
  const changed = hidden.size > 0 || isolated !== null;
  useEffect(() => {
    if (!selected) return;
    const group = manifest.parts.find((p) => p.id === selected.id)?.group;
    setShut((s) => (group && s.has(group) ? new Set([...s].filter((g) => g !== group)) : s));
    list.current?.querySelector(`[data-part="${selected.id}"]`)?.scrollIntoView({ block: "nearest" });
  }, [selected, manifest]);
  return (
    <aside className="studio-tree" aria-label="Assembly">
      <div className="studio-tree-head"><h2>{manifest.title}</h2><button type="button" className="studio-link" disabled={!changed} onClick={() => store.set(actions.showAll())}>Show all</button></div>
      <p>{manifest.summary}</p>
      <div className="studio-tree-list" ref={list}>
        {manifest.groups.map((g) => {
          const parts = manifest.parts.filter((p) => p.group === g.id);
          const ids = parts.map((p) => p.id);
          const off = isolated ? !ids.includes(isolated) : ids.every((id) => hidden.has(id));
          const open = !shut.has(g.id);
          return (
            <section key={g.id} data-off={off}>
              <div className="studio-row studio-row-group">
                <button type="button" aria-expanded={open} onClick={() => setShut((s) => { const n = new Set(s); if (open) n.add(g.id); else n.delete(g.id); return n; })}><Chevron open={open} />{g.label}</button>
                <Eye off={off} label={g.label} onClick={() => store.set(actions.toggleHidden(ids))} />
              </div>
              {open && <ul>{parts.map((p) => {
                const gone = !isVisible({ hidden, isolated }, p.id);
                return (
                  <li key={p.id} data-part={p.id} className="studio-row" data-off={gone} data-selected={selected?.id === p.id}>
                    <button type="button" aria-pressed={selected?.id === p.id} onClick={() => store.set({ selected: { id: p.id } })} onDoubleClick={() => store.set(actions.isolate(p.id))}
                      onPointerEnter={() => store.set({ hovered: { id: p.id } })} onPointerLeave={() => store.set({ hovered: null })}>
                      {p.label}{p.instances && <small>{p.instances.length}</small>}
                    </button>
                    <Eye off={gone} label={p.label} onClick={() => store.set(actions.toggleHidden([p.id]))} />
                  </li>
                );
              })}</ul>}
            </section>
          );
        })}
      </div>
    </aside>
  );
}

const Chevron = ({ open }: { open: boolean }) => <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" style={{ transform: open ? "rotate(90deg)" : undefined }}><path d="M3 1.5 7 5 3 8.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>;

function Eye({ off, label, onClick }: { off: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" className="studio-eye" aria-label={`${off ? "Show" : "Hide"} ${label}`} title={off ? "Show" : "Hide"} onClick={onClick}>
      <svg viewBox="0 0 20 14" width="16" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M1 7s3.5-5.5 9-5.500S19 7 19 7s-3.5 5.5-9 5.500S1 7 1 7Z" /><circle cx="10" cy="7" r="2.5" />{off && <path d="M3 13 17 1" />}</svg>
    </button>
  );
}

// ---- component information -----------------------------------------------------------------------
const JOINT: Record<Part["joint"], string> = { bolted: "Bolted joint, can be opened in service", welded: "Welded joint, separated here for illustration only", fixed: "Fixed to the assembly" };

export function nameOf(manifest: Manifest, sel: Selection): string {
  const p = manifest.parts.find((x) => x.id === sel.id);
  if (!p) return "";
  return sel.instance === undefined ? p.label : `${p.unit} ${sel.instance + 1} of ${p.instances!.length}`;
}

function PartInfo({ store, manifest }: { store: StudioStore; manifest: Manifest }) {
  const selected = useStudio(store, (s) => s.selected);
  const isolated = useStudio(store, (s) => s.isolated);
  const part = selected && manifest.parts.find((p) => p.id === selected.id);
  if (!part) return null;
  return (
    <aside className="studio-info" aria-label="Selected component" aria-live="polite">
      <button type="button" className="studio-info-close" aria-label="Clear selection" onClick={() => store.set({ selected: null })}>×</button>
      <small>{manifest.groups.find((g) => g.id === part.group)?.label}</small>
      <h2>{nameOf(manifest, selected)}</h2>
      <p>{part.text}</p>
      <dl><dt>Attachment</dt><dd>{JOINT[part.joint]}</dd>{part.instances && <><dt>In this model</dt><dd>{part.instances.length} identical</dd></>}</dl>
      <div className="studio-info-actions">
        <button type="button" className="studio-btn" aria-pressed={isolated === part.id} onClick={() => store.set(actions.isolate(part.id))}>{isolated === part.id ? "End isolation" : "Isolate"}</button>
        <button type="button" className="studio-btn" onClick={() => store.set(actions.toggleHidden([part.id]))}>Hide</button>
      </div>
      <footer>Representative model. Dimensions, materials and ratings come from the job, not from this view.</footer>
    </aside>
  );
}

function HoverLabel({ store, manifest }: { store: StudioStore; manifest: Manifest }) {
  const hovered = useStudio(store, (s) => s.hovered);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (ref.current) ref.current.style.transform = `translate(${Math.min(e.clientX + 16, innerWidth - 220)}px, ${e.clientY + 18}px)`;
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);
  return <div ref={ref} className="studio-hover" data-on={hovered !== null} aria-hidden="true">{hovered ? nameOf(manifest, hovered) : ""}</div>;
}

// ---- bottom dock ---------------------------------------------------------------------------------
function Dock({ store, manifest }: { store: StudioStore; manifest: Manifest }) {
  const [look, setLook] = useState(false);
  const shading = useStudio(store, (s) => s.shading);
  const section = useStudio(store, (s) => s.section);
  const sectionAt = useStudio(store, (s) => s.sectionAt);
  const flip = useStudio(store, (s) => s.sectionFlip);
  const rotate = useStudio(store, (s) => s.autoRotate);
  return (
    <div className="studio-dock">
      <Playback store={store} manifest={manifest} />
      <div className="studio-tools">
        <div className="studio-seg" role="group" aria-label="Camera view">
          <button type="button" onClick={() => store.set(actions.view("home"))} title="Reset camera">Reset</button>
          {(Object.keys(VIEW_LABELS) as ViewName[]).map((v) => <button key={v} type="button" onClick={() => store.set(actions.view(v))}>{VIEW_LABELS[v]}</button>)}
        </div>
        <div className="studio-seg" role="group" aria-label="Shading">
          <button type="button" aria-pressed={shading === "realistic"} onClick={() => store.set({ shading: "realistic" })}>Realistic</button>
          <button type="button" aria-pressed={shading === "wireframe"} onClick={() => store.set({ shading: "wireframe" })}>Wireframe</button>
        </div>
        <div className="studio-seg studio-section" role="group" aria-label="Section plane">
          <span>Section</span>
          {(["x", "y", "z"] as Axis[]).map((a) => (
            <button key={a} type="button" aria-pressed={section === a} aria-label={`Section ${{ x: "across the length", y: "horizontal", z: "across the width" }[a]}`} title={{ x: "Across the length", y: "Horizontal", z: "Across the width" }[a]}
              onClick={() => store.set(section === a ? { section: null } : { section: a, sectionAt: 0.5, sectionFlip: false })}>{a.toUpperCase()}</button>
          ))}
          {section && <>
            <input type="range" min={0} max={1} step={0.002} value={sectionAt} aria-label="Section position" onChange={(e) => store.set({ sectionAt: Number(e.target.value) })} />
            <button type="button" aria-pressed={flip} onClick={() => store.set({ sectionFlip: !flip })}>Flip</button>
          </>}
        </div>
        <div className="studio-seg">
          <button type="button" aria-pressed={rotate} onClick={() => store.set({ autoRotate: !rotate })}>Auto-rotate</button>
          <button type="button" aria-expanded={look} onClick={() => setLook((l) => !l)}>Appearance</button>
        </div>
      </div>
      {look && <Appearance store={store} />}
    </div>
  );
}

function Appearance({ store }: { store: StudioStore }) {
  const finish = useStudio(store, (s) => s.finish);
  const lighting = useStudio(store, (s) => s.lighting);
  const exposure = useStudio(store, (s) => s.exposure);
  const finishes: [Finish, string][] = [["fabricated", "As fabricated"], ["carbon", "Carbon steel"], ["clay", "Neutral clay"]];
  const lights: [Lighting, string][] = [["studio", "Studio"], ["daylight", "Daylight"], ["lowkey", "Low key"]];
  return (
    <div className="studio-look" role="group" aria-label="Appearance">
      <div><span>Material</span><div className="studio-seg">{finishes.map(([k, l]) => <button key={k} type="button" aria-pressed={finish === k} onClick={() => store.set({ finish: k })}>{l}</button>)}</div></div>
      <div><span>Lighting</span><div className="studio-seg">{lights.map(([k, l]) => <button key={k} type="button" aria-pressed={lighting === k} onClick={() => store.set({ lighting: k })}>{l}</button>)}</div></div>
      <label><span>Exposure</span><input type="range" min={0.5} max={1.7} step={0.01} value={exposure} onChange={(e) => store.set({ exposure: Number(e.target.value) })} /></label>
    </div>
  );
}

function Playback({ store, manifest }: { store: StudioStore; manifest: Manifest }) {
  const t = useStudio(store, (s) => s.explode);
  const playing = useStudio(store, (s) => s.playTo !== null);
  const stage = stageAt(manifest.stages, t);
  const label = playing ? "Pause" : t > 0.999 ? "Reassemble" : t > 0 ? "Continue" : "Take apart";
  return (
    <div className="studio-play">
      <button type="button" className="studio-btn studio-play-btn" onClick={() => store.set(actions.play())}>
        <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" fill="currentColor">{playing ? <path d="M2 1h3v10H2zM7 1h3v10H7z" /> : t > 0.999 ? <path d="M10 1v10L2 6z" /> : <path d="M2 1v10l8-5z" />}</svg>
        {label}
      </button>
      <button type="button" className="studio-btn" disabled={t === 0} onClick={() => store.set({ playTo: 0 })}>Reverse</button>
      <div className="studio-track">
        <input type="range" min={0} max={1} step={0.001} value={t} aria-label="Separation" aria-valuetext={`${Math.round(t * 100)}%, ${stage.label}`} onChange={(e) => store.set(actions.scrub(Number(e.target.value)))} style={{ "--fill": t } as React.CSSProperties} />
        {manifest.stages.filter((s) => s.at > 0 && s.at < 1).map((s) => <i key={s.at} style={{ "--at": s.at } as React.CSSProperties} />)}
      </div>
      <p><b>{stage.label}</b> <span>{stage.text}</span></p>
    </div>
  );
}
