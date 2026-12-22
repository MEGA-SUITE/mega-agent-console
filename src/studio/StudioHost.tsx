import { Component, Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useAmbientBus, useAmbientSuspend } from "../components/ambient/useAmbientBus";
import { createStudioStore, initialState, useStudio } from "./core/store";
import type { SceneHandle } from "./scene/StudioCanvas";
import { studioBus, type StudioRequest } from "./studioBus";
import { animate, artFor, heroTransform, insetOf } from "./transition";
import { readQuality } from "./preferences";
import "./studio.css";

const StudioApp = lazy(() => import("./StudioApp"));

/** Mounted once for signed-in users; renders nothing until the studio is asked for. */
export function StudioHost() {
  const request = useSyncExternalStore(studioBus.subscribe, studioBus.get, studioBus.get);
  // Signing out unmounts the host; a request must not outlive the session.
  useEffect(() => () => studioBus.close(), []);
  if (!request) return null;
  return createPortal(<Overlay key={request.serial} request={request} />, document.body);
}

type Phase = "opening" | "open" | "closing";

function Overlay({ request }: { request: StudioRequest }) {
  const store = useMemo(() => createStudioStore(initialState(request.equipment, readQuality())), [request.equipment]);
  const { motionPref, reducedMotion } = useAmbientBus();
  const reduced = motionPref === "off" || (reducedMotion && motionPref !== "on");
  const [phase, setPhase] = useState<Phase>("opening");
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);
  const equipment = useStudio(store, (s) => s.equipment);
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLDivElement>(null);
  const live = useRef<HTMLDivElement>(null);
  const handle = useRef<SceneHandle | null>(null);
  const running = useRef(new Set<Animation>());
  const phaseRef = useRef<Phase>("opening");
  const sceneReady = useRef<{ promise: Promise<boolean>; resolve: (shown: boolean) => void }>(null);
  sceneReady.current ??= deferred<boolean>();
  useAmbientSuspend("twin3d", true);

  const go = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  }, []);

  /** Copy of the card artwork, placed exactly over the original. */
  const mountArt = useCallback((key: string) => {
    const source = artFor(key);
    const holder = art.current;
    if (!source || !holder) return null;
    const r = source.getBoundingClientRect();
    if (!r.width) return null;
    const copy = source.cloneNode(true) as HTMLElement;
    copy.querySelector("figcaption")?.remove();
    copy.removeAttribute("id");
    copy.style.cssText = "position:absolute;inset:0;width:100%;height:100%;margin:0;overflow:visible";
    holder.replaceChildren(copy);
    Object.assign(holder.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    return r;
  }, []);

  // ---- entrance ---------------------------------------------------------------------------------
  useLayoutEffect(() => {
    let alive = true;
    const vw = innerWidth, vh = innerHeight;
    const rect = mountArt(request.equipment);
    const from = rect ?? request.trigger?.getBoundingClientRect() ?? { left: vw * 0.3, top: vh * 0.3, width: vw * 0.4, height: vh * 0.4 };
    const time = reduced ? 0 : 950;
    const all = running.current;
    void (async () => {
      const expand = Promise.all([
        animate(stage.current, { clipPath: "inset(0px 0px 0px 0px round 0px)" }, { from: { clipPath: insetOf(from, vw, vh) }, duration: time, running: all }),
        rect ? animate(art.current, { transform: heroTransform(rect, vw, vh) }, { from: { transform: "none" }, duration: time, running: all }) : null,
      ]);
      const [shown] = await Promise.all([sceneReady.current!.promise, expand]);
      if (!alive || phaseRef.current !== "opening") return;
      if (stage.current) stage.current.style.clipPath = "none";
      const entering = shown ? handle.current?.enter(!reduced) : undefined;
      void animate(art.current, { opacity: "0" }, { from: { opacity: "1" }, duration: reduced ? 0 : 750, easing: "ease-in-out", running: all });
      void animate(live.current, { opacity: "1" }, { from: { opacity: "0" }, duration: reduced ? 0 : 750, easing: "ease-in-out", running: all });
      // The controls arrive once the equipment has the stage, not after the last camera frame.
      await Promise.race([entering, new Promise((r) => setTimeout(r, reduced || !shown ? 0 : 1900))]);
      if (alive && phaseRef.current === "opening") go("open");
    })();
    return () => {
      alive = false;
    };
    // One entrance per request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- exit -------------------------------------------------------------------------------------
  const close = useCallback(async () => {
    if (phaseRef.current === "closing") return;
    const early = phaseRef.current === "opening";
    go("closing");
    running.current.forEach((a) => a.finish());
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
    if (!early) await handle.current?.leave(!reduced);
    document.documentElement.classList.remove("studio-lock");
    const vw = innerWidth, vh = innerHeight;
    const rect = mountArt(store.get().equipment);
    const ms = (v: number) => (reduced ? 0 : v);
    if (rect) {
      art.current!.style.transform = heroTransform(rect, vw, vh);
      await Promise.all([
        animate(art.current, { opacity: "1" }, { from: { opacity: early ? "1" : "0" }, duration: ms(early ? 0 : 320), easing: "ease-in-out" }),
        animate(live.current, { opacity: "0" }, { duration: ms(early ? 0 : 320), easing: "ease-in-out" }),
      ]);
      await Promise.all([
        animate(stage.current, { clipPath: insetOf(rect, vw, vh) }, { from: { clipPath: "inset(0px 0px 0px 0px round 0px)" }, duration: ms(760) }),
        animate(art.current, { transform: "translate(0px, 0px) scale(1)" }, { from: { transform: heroTransform(rect, vw, vh) }, duration: ms(760) }),
      ]);
    } else {
      await animate(stage.current, { opacity: "0" }, { from: { opacity: "1" }, duration: ms(360), easing: "ease-in" });
    }
    studioBus.close();
  }, [go, mountArt, reduced, store]);

  // ---- page underneath: inert, not scrolled, not unmounted ---------------------------------------
  useLayoutEffect(() => {
    const app = document.getElementById("root");
    const html = document.documentElement;
    const y = scrollY;
    app?.setAttribute("inert", "");
    html.classList.add("studio-lock");
    root.current?.focus({ preventScroll: true });
    const trigger = request.trigger;
    return () => {
      app?.removeAttribute("inert");
      html.classList.remove("studio-lock");
      if (Math.abs(scrollY - y) > 1) scrollTo({ top: y, behavior: "instant" });
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [request]);

  // The browser's Back button leaves the studio instead of the application.
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  }, [close]);
  useEffect(() => {
    const id = request.serial;
    clearTimeout(leavingEntry);
    enterHistory(id);
    const back = () => void closeRef.current();
    window.addEventListener("popstate", back);
    return () => {
      window.removeEventListener("popstate", back);
      // Deferred so an immediate remount keeps the entry instead of navigating.
      leavingEntry = setTimeout(() => {
        if (history.state?.studio === id) stepBack();
      }, 0);
    };
  }, [request.serial]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        void close();
        return;
      }
      // Global shortcuts such as the command palette belong to the page underneath.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") e.stopPropagation();
      if (phaseRef.current === "opening") skip();
      if (e.key === "Tab") trap(e, root.current);
    };
    const skip = () => {
      if (phaseRef.current !== "opening") return;
      running.current.forEach((a) => a.finish());
      handle.current?.skip();
    };
    const el = root.current;
    window.addEventListener("keydown", key, true);
    el?.addEventListener("pointerdown", skip);
    return () => {
      window.removeEventListener("keydown", key, true);
      el?.removeEventListener("pointerdown", skip);
    };
  }, [close]);

  const onScene = useCallback((h: SceneHandle) => {
    handle.current = h;
    if (phaseRef.current === "open") void h.enter(!reduced);
    sceneReady.current!.resolve(true);
  }, [reduced]);
  const onFailed = useCallback(() => {
    setFailed(true);
    sceneReady.current!.resolve(false);
  }, []);

  return (
    <div ref={root} className="mega-app studio" data-theme="dark" data-phase={phase} data-motion={reduced ? "off" : "on"} role="dialog" aria-modal="true" aria-label="3D Engineering Studio" tabIndex={-1}>
      <div ref={stage} className="studio-stage">
        <div ref={live} className="studio-live" style={{ opacity: 0 }}>
          <Boundary onError={onFailed}>
            <Suspense fallback={null}>
              <StudioApp store={store} reduced={reduced} open={phase === "open"} failed={failed} onExit={close} onScene={onScene} onFailed={onFailed} onProgress={setProgress} />
            </Suspense>
          </Boundary>
        </div>
        <div ref={art} className="studio-art" aria-hidden="true" />
        {phase === "opening" && !failed && (
          <div className="studio-loading" role="progressbar" aria-label={`Loading ${equipment} model`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <i style={{ transform: `scaleX(${progress})` }} />
          </div>
        )}
        {phase !== "open" && (
          <button type="button" className="studio-early-exit" onClick={() => void close()}>Exit studio</button>
        )}
      </div>
    </div>
  );
}

let leavingEntry: ReturnType<typeof setTimeout> | undefined;

/** One history entry stands for the open studio, however often it is reopened. */
function enterHistory(id: number) {
  const now = history.state?.studio;
  if (now === id) return;
  if (now === undefined) history.pushState({ ...history.state, studio: id }, "");
  else history.replaceState({ ...history.state, studio: id }, "");
}

/** Our own step back arrives later as a popstate; it must not close a studio opened in the meantime. */
function stepBack() {
  window.addEventListener("popstate", (e) => {
    e.stopImmediatePropagation();
    const open = studioBus.get();
    if (open) enterHistory(open.serial);
  }, { once: true });
  history.back();
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

function trap(e: KeyboardEvent, root: HTMLElement | null) {
  if (!root) return;
  const list = [...root.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex='0']")].filter((el) => el.offsetParent !== null || el === document.activeElement);
  if (!list.length) return;
  const first = list[0], last = list[list.length - 1], now = document.activeElement;
  if (e.shiftKey ? now === first || now === root : now === last) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  }
}

class Boundary extends Component<{ onError: () => void; children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  componentDidCatch(error: unknown) {
    console.error("3D Engineering Studio could not start", error);
    this.props.onError();
  }
  render() {
    return this.state.broken ? (
      <div className="studio-fallback"><h2>The studio could not start</h2><p>Your work on the page underneath is untouched. Exit and try again.</p></div>
    ) : this.props.children;
  }
}
