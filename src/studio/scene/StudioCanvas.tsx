import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as Controls } from "three-stdlib";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { FOV, HERO, VIEWS, center, fitDistance, orbitBetween } from "../core/camera";
import { boundsAt, clamp01, smooth } from "../core/explode";
import { nextScale, type QualitySettings } from "../core/quality";
import { isVisible, type Axis, type StudioStore } from "../core/store";
import type { Box, Manifest, Vec3 } from "../core/types";
import { EquipmentModel } from "./EquipmentModel";
import { ContactShadow } from "./contactShadow";
import { RIGS, backdropTexture, buildEnvironment } from "./lighting";
import { MaterialLibrary } from "./materials";

/** What the overlay can ask of a running scene. */
export interface SceneHandle {
  /** Camera move and lights-up; resolves when it finishes or is skipped. */
  enter: (animated: boolean) => Promise<void>;
  skip: () => void;
  /** Reassemble and return to the angle of the card artwork. */
  leave: (animated: boolean) => Promise<void>;
  stats: () => { triangles: number; calls: number; geometries: number; textures: number; scale: number; frames: number };
}

interface Props {
  store: StudioStore;
  manifest: Manifest;
  scene: THREE.Group;
  quality: QualitySettings;
  /** Camera tweens become cuts and playback becomes a jump. */
  reduced: boolean;
  /** Pixels covered by the assembly panel on the left. */
  inset: number;
  onReady: (h: SceneHandle) => void;
  onLost: () => void;
}

/** Seconds for the whole separation, one way. */
const PLAY_SECONDS = 8;
const HERO_MARGINS = { x: 0.6, y: 0.6 };
/** The dock is taller than the toolbar, so the model settles this fraction of the height above centre. */
const LIFT = 0.045;
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export function StudioCanvas(props: Props) {
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, props.quality.dpr]}
      camera={{ fov: FOV, near: 0.05, far: 400, position: [-8, 5, 11] }}
      gl={{ antialias: false, powerPreference: "high-performance", stencil: false, alpha: false }}
      onCreated={({ gl }) => {
        gl.localClippingEnabled = true;
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.shadowMap.enabled = true;
        gl.shadowMap.type = THREE.PCFShadowMap;
        gl.shadowMap.autoUpdate = false;
        // Leaving or rebuilding releases the context on purpose, after the canvas has left the page.
        gl.domElement.addEventListener("webglcontextlost", () => gl.domElement.isConnected && props.onLost());
      }}
    >
      <Stage {...props} />
    </Canvas>
  );
}

function Stage({ store, manifest, scene: source, quality, reduced, inset, onReady }: Props) {
  const { gl, scene, camera, size, invalidate, raycaster } = useThree();
  const controls = useRef<Controls>(null);
  const reducedRef = useRef(reduced);
  const readyRef = useRef(onReady);
  const insetRef = useRef(inset);
  useEffect(() => {
    reducedRef.current = reduced;
    readyRef.current = onReady;
    if (insetRef.current !== inset) {
      insetRef.current = inset;
      invalidate();
    }
  });

  // Everything that owns GPU memory is created here and released together.
  const kit = useMemo(() => {
    const lib = new MaterialLibrary(quality, () => invalidate());
    const model = new EquipmentModel(source, manifest, lib);
    const key = new THREE.DirectionalLight();
    key.castShadow = true;
    key.shadow.mapSize.setScalar(quality.shadowMap);
    key.shadow.radius = 5;
    key.shadow.bias = -0.0002;
    const fade = floorFade();
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 96), new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0, alphaMap: fade, transparent: true, envMapIntensity: 0.55 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    const contact = quality.contactShadow ? new ContactShadow() : null;
    const plane = new THREE.Plane();
    return { lib, model, key, floor, fade, contact, plane, planes: [plane] };
  }, [source, manifest, quality, invalidate]);

  const composer = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: quality.msaa });
    const c = new EffectComposer(gl, target);
    c.addPass(new RenderPass(scene, camera));
    let ao: GTAOPass | null = null;
    if (quality.ambientOcclusion) {
      ao = new GTAOPass(scene, camera, 4, 4);
      ao.blendIntensity = 0.9;
      c.addPass(ao);
    }
    c.addPass(new OutputPass());
    return { c, ao };
  }, [gl, scene, camera, quality]);

  // Mutable animation state; never drives React renders.
  const run = useRef({
    dirty: true,
    /** 0..1 through the entrance; lights follow it. */
    light: 0,
    tween: null as null | { from: Vec3; to: Vec3; zoom0: number; zoom1: number; pan: Vec3; t: number; dur: number; lift?: number; done?: () => void },
    bounds: null as Box | null,
    radius: 1,
    scale: 1,
    lift: 0,
    side: inset / 2,
    offsetSet: "",
    times: [] as number[],
    settle: 0 as ReturnType<typeof setTimeout> | 0,
    still: true,
    frames: 0,
    leaving: false,
  });

  useEffect(() => {
    scene.add(kit.model.root, kit.key, kit.key.target, kit.floor);
    if (kit.contact) scene.add(kit.contact.mesh);
    return () => {
      scene.remove(kit.model.root, kit.key, kit.key.target, kit.floor);
      if (kit.contact) scene.remove(kit.contact.mesh);
      kit.model.dispose();
      kit.lib.dispose();
      kit.key.dispose();
      kit.floor.geometry.dispose();
      kit.floor.material.dispose();
      kit.fade.dispose();
      kit.contact?.dispose();
    };
  }, [kit, scene]);

  useEffect(() => () => {
    composer.c.passes.forEach((p) => p.dispose());
    composer.c.dispose();
  }, [composer]);

  const lighting = useRef<string>("");
  const env = useRef<THREE.WebGLRenderTarget | null>(null);
  const backdrop = useRef<THREE.Texture | null>(null);
  useEffect(() => () => {
    env.current?.dispose();
    backdrop.current?.dispose();
    scene.environment = null;
    scene.background = null;
    lighting.current = "";
  }, [scene]);

  // ---- state -> scene ------------------------------------------------------------------------
  useEffect(() => {
    const r = run.current;
    const cam = camera as THREE.PerspectiveCamera;
    let last = store.get();
    const visible = (id: string) => isVisible(store.get(), id);
    const aspect = () => gl.domElement.clientWidth / Math.max(1, gl.domElement.clientHeight);
    const dirNow = (): Vec3 => cam.position.clone().sub(controls.current?.target ?? new THREE.Vector3()).normalize().toArray() as Vec3;

    const relight = () => {
      const s = store.get();
      if (lighting.current === s.lighting) return;
      lighting.current = s.lighting;
      env.current?.dispose();
      backdrop.current?.dispose();
      env.current = buildEnvironment(gl, s.lighting);
      backdrop.current = backdropTexture(s.lighting);
      scene.environment = env.current.texture;
      scene.background = backdrop.current;
      const rig = RIGS[s.lighting];
      kit.key.color.set(rig.key.color);
      kit.floor.material.color.set(rig.floor);
      r.dirty = true;
    };

    const section = () => {
      const s = store.get();
      const b = r.bounds;
      if (!s.section || !b) return;
      const i = ({ x: 0, y: 1, z: 2 } as Record<Axis, number>)[s.section];
      const sign = s.sectionFlip ? 1 : -1;
      const pad = (b.max[i] - b.min[i]) * 0.002;
      const at = b.min[i] - pad + (b.max[i] - b.min[i] + 2 * pad) * s.sectionAt;
      kit.plane.normal.set(i === 0 ? sign : 0, i === 1 ? sign : 0, i === 2 ? sign : 0);
      kit.plane.constant = -sign * at;
    };

    const place = () => {
      const s = store.get();
      kit.model.setExplode(s.explode);
      const next = boundsAt(manifest, kit.model.boxes, s.explode, visible) ?? boundsAt(manifest, kit.model.boxes, s.explode, () => true)!;
      r.bounds = next;
      section();
      r.dirty = true;
    };

    /** Keep the user's angle and relative zoom while the assembly grows or shrinks. */
    const follow = (before: Box) => {
      const c = controls.current;
      if (!c || r.tween || !r.bounds || store.get().isolated) return;
      const d = dirNow();
      const k = fitDistance(r.bounds, d, aspect()) / fitDistance(before, d, aspect());
      const a = center(before), b = center(r.bounds);
      const arm = cam.position.clone().sub(c.target).multiplyScalar(k);
      c.target.add(new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
      cam.position.copy(c.target).add(arm);
      c.update();
    };

    const move = (to: Vec3, seconds: number, opts: Partial<NonNullable<typeof r.tween>> = {}) => {
      const c = controls.current;
      if (!c || !r.bounds) return;
      r.tween?.done?.();
      const from = dirNow();
      const fit = fitDistance(r.bounds, from, aspect());
      const mid = center(r.bounds);
      r.tween = {
        from, to, t: reducedRef.current ? 1 : 0, dur: seconds,
        zoom0: cam.position.distanceTo(c.target) / fit, zoom1: 1,
        pan: [c.target.x - mid[0], c.target.y - mid[1], c.target.z - mid[2]],
        ...opts,
      };
      invalidate();
    };

    const sync = () => {
      const s = store.get();
      if (s.lighting !== last.lighting) relight();
      const planes = s.section ? kit.planes : [];
      if (Boolean(s.section) !== Boolean(last.section)) {
        kit.lib.setPlanes(planes);
        kit.model.setPlanes(planes);
        if (composer.ao) {
          const n = (composer.ao as unknown as { normalMaterial: THREE.Material }).normalMaterial;
          n.clippingPlanes = planes.length ? planes : null;
          n.side = planes.length ? THREE.DoubleSide : THREE.FrontSide;
          n.needsUpdate = true;
        }
      }
      const moved = s.explode !== last.explode;
      const shown = s.hidden !== last.hidden || s.isolated !== last.isolated;
      const before = r.bounds;
      kit.model.apply(s);
      if (moved || shown) place();
      if (moved && before) follow(before);
      if (s.section !== last.section || s.sectionAt !== last.sectionAt || s.sectionFlip !== last.sectionFlip) {
        section();
        r.dirty = true;
      }
      const view = s.view;
      if (view.serial !== last.view.serial) {
        if (view.name === "focus") move(dirNow(), 0.7);
        else move(view.name === "home" ? VIEWS.iso : VIEWS[view.name], 0.9);
      }
      if (s.autoRotate !== last.autoRotate && controls.current) controls.current.autoRotate = s.autoRotate;
      last = s;
      invalidate();
    };

    kit.lib.setPlanes([]);
    relight();
    kit.model.apply(store.get());
    place();
    const s0 = store.get();
    if (s0.section) {
      kit.lib.setPlanes(kit.planes);
      kit.model.setPlanes(kit.planes);
      kit.model.apply(s0);
    }
    const unsubscribe = store.subscribe(sync);

    const hero = () => {
      const c = controls.current!;
      const mid = center(r.bounds!);
      const d = fitDistance(r.bounds!, HERO, aspect(), HERO_MARGINS);
      c.target.set(...mid);
      r.lift = 0;
      cam.position.set(mid[0] + HERO[0] * d, mid[1] + HERO[1] * d, mid[2] + HERO[2] * d);
      c.update();
    };
    if (r.light === 0) hero();

    const handle: SceneHandle = {
      enter: (animated) => new Promise((done) => {
        hero();
        if (!animated || reducedRef.current) {
          r.light = 1;
          move(VIEWS.iso, 0.01, { done });
          return;
        }
        r.light = 0.001;
        move(VIEWS.iso, 2.8, { done });
      }),
      skip: () => {
        r.light = 1;
        if (r.tween) r.tween.t = 1;
        invalidate();
      },
      leave: (animated) => new Promise((done) => {
        r.leaving = true;
        store.set({ section: null, playTo: null, autoRotate: false, selected: null, hovered: null, isolated: null, hidden: new Set(), shading: "realistic" });
        if (!animated || reducedRef.current) return done();
        const start = store.get().explode;
        const fit = fitDistance(r.bounds!, HERO, aspect());
        const end = fitDistance(r.bounds!, HERO, aspect(), HERO_MARGINS) / fit;
        move(HERO, start > 0 ? 1.1 : 0.75, { zoom1: end, lift: 0, done });
        if (start > 0) store.set({ playTo: 0 });
      }),
      stats: () => ({ triangles: gl.info.render.triangles, calls: gl.info.render.calls, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures, scale: r.scale, frames: r.frames }),
    };
    if (import.meta.env.DEV) Object.assign(window, { __studio: { store, handle, run: r, scene, camera: cam, gl, controls } });
    readyRef.current(handle);
    invalidate();
    return () => {
      unsubscribe();
      clearTimeout(r.settle || undefined);
      const pending = r.tween?.done;
      r.tween = null;
      pending?.();
    };
  }, [store, kit, manifest, gl, scene, camera, composer, invalidate]);

  // ---- pointer --------------------------------------------------------------------------------
  useEffect(() => {
    const el = gl.domElement;
    const ndc = new THREE.Vector2();
    let down: [number, number] | null = null;
    let queued = 0;
    const at = (e: PointerEvent | MouseEvent) => {
      const b = el.getBoundingClientRect();
      ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      return kit.model.pick(raycaster);
    };
    const hover = (e: PointerEvent) => {
      if (down || queued || e.pointerType === "touch") return;
      queued = window.setTimeout(() => {
        queued = 0;
        if (down) return;
        const hit = at(e);
        const old = store.get().hovered;
        if (hit?.id !== old?.id || hit?.instance !== old?.instance) store.set({ hovered: hit });
        el.style.cursor = hit ? "pointer" : "grab";
      }, 45);
    };
    const press = (e: PointerEvent) => {
      down = [e.clientX, e.clientY];
      if (store.get().hovered) store.set({ hovered: null });
    };
    const release = (e: PointerEvent) => {
      const still = down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5;
      down = null;
      if (still && e.button === 0) store.set({ selected: at(e) });
    };
    const leave = () => store.get().hovered && store.set({ hovered: null });
    el.addEventListener("pointermove", hover);
    el.addEventListener("pointerdown", press);
    window.addEventListener("pointerup", release);
    el.addEventListener("pointerleave", leave);
    return () => {
      clearTimeout(queued);
      el.removeEventListener("pointermove", hover);
      el.removeEventListener("pointerdown", press);
      window.removeEventListener("pointerup", release);
      el.removeEventListener("pointerleave", leave);
    };
  }, [gl, camera, raycaster, kit, store]);

  useEffect(() => {
    composer.c.setSize(size.width, size.height);
    invalidate();
  }, [size, composer, invalidate]);

  // ---- per frame ------------------------------------------------------------------------------
  useFrame((_, rawDelta) => {
    const r = run.current;
    const dt = Math.min(rawDelta, 0.05);
    const s = store.get();
    const cam = camera as THREE.PerspectiveCamera;
    let busy = false;

    if (s.playTo !== null) {
      const step = (dt / (r.leaving ? 1 : PLAY_SECONDS)) * Math.sign(s.playTo - s.explode);
      const next = reducedRef.current ? s.playTo : clamp01(s.explode + step);
      const done = step === 0 || (step > 0 ? next >= s.playTo : next <= s.playTo);
      store.set({ explode: done ? s.playTo : next, ...(done ? { playTo: null } : {}) });
      busy = !done;
    }
    if (r.light > 0 && r.light < 1) {
      r.light = Math.min(1, r.light + dt / 2.6);
      busy = true;
    }
    if (r.tween && r.bounds && controls.current) {
      const w = r.tween;
      w.t = Math.min(1, w.t + dt / w.dur);
      const k = ease(w.t);
      const dir = orbitBetween(w.from, w.to, k);
      const c = center(r.bounds);
      const d = fitDistance(r.bounds, dir, size.width / size.height) * (w.zoom0 + (w.zoom1 - w.zoom0) * k);
      controls.current.target.set(c[0] + w.pan[0] * (1 - k), c[1] + w.pan[1] * (1 - k), c[2] + w.pan[2] * (1 - k));
      cam.position.copy(controls.current.target).add(new THREE.Vector3(...dir).multiplyScalar(d));
      controls.current.update();
      r.lift += ((w.lift ?? LIFT) - r.lift) * (w.t >= 1 ? 1 : k * k);
      if (w.t >= 1) {
        r.tween = null;
        w.done?.();
      } else busy = true;
    }
    const gap = insetRef.current / 2 - r.side;
    if (gap) {
      r.side = Math.abs(gap) < 1 || reducedRef.current ? insetRef.current / 2 : r.side + gap * Math.min(1, dt * 9);
      busy = true;
    }
    if (busy || s.autoRotate) invalidate();
  });

  useFrame((_, rawDelta) => {
    const r = run.current;
    if (!r.bounds) return;
    const s = store.get();
    const rig = RIGS[s.lighting];
    const box = new THREE.Box3(new THREE.Vector3(...r.bounds.min), new THREE.Vector3(...r.bounds.max));
    const span = box.getSize(new THREE.Vector3()).length();
    if (r.dirty) {
      r.dirty = false;
      const mid = box.getCenter(new THREE.Vector3());
      const reach = span * 0.62;
      kit.key.target.position.copy(mid);
      kit.key.position.copy(mid).add(new THREE.Vector3(...rig.key.from).normalize().multiplyScalar(span * 1.4));
      Object.assign(kit.key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: span * 0.3, far: span * 2.6 });
      kit.key.shadow.camera.updateProjectionMatrix();
      kit.key.shadow.normalBias = span * 0.0012;
      kit.key.updateMatrixWorld();
      kit.key.target.updateMatrixWorld();
      kit.floor.position.set(mid.x, -0.002, mid.z);
      kit.floor.scale.setScalar(span * 2.4);
      kit.contact?.update(gl, kit.model.root, box, span * 0.085, s.section ? kit.planes : []);
      gl.shadowMap.needsUpdate = true;
      composer.ao?.updateGtaoMaterial({ radius: span * 0.028, distanceExponent: 1.4, thickness: span * 0.03, distanceFallOff: 1, scale: 1.15, samples: quality.aoSamples, screenSpaceRadius: false });
    }
    // Key light first, reflections a beat later.
    const lit = smooth(r.light / 0.7);
    const reflect = smooth((r.light - 0.12) / 0.88);
    kit.key.intensity = rig.key.intensity * lit;
    scene.environmentIntensity = rig.env * (0.12 + 0.88 * reflect);
    scene.backgroundIntensity = 0.55 + 0.45 * reflect;
    gl.toneMappingExposure = s.exposure;
    const cam = camera as THREE.PerspectiveCamera;
    const dist = cam.position.distanceTo(box.getCenter(new THREE.Vector3()));
    const near = Math.max(0.01, (dist - span) * 0.5), far = dist + span * 6;
    if (Math.abs(near - cam.near) > near * 0.2 || Math.abs(far - cam.far) > far * 0.2) {
      cam.near = near;
      cam.far = far;
      cam.updateProjectionMatrix();
    }
    // Centre the model in the area the panels leave free, except while it lines up with the card art.
    const left = -Math.round((r.lift / LIFT) * r.side), up = Math.round(r.lift * size.height);
    const offset = `${left},${up},${size.width},${size.height}`;
    if (offset !== r.offsetSet) {
      r.offsetSet = offset;
      cam.setViewOffset(size.width, size.height, left, up, size.width, size.height);
    }
    if (composer.ao) {
      // The pass only reads the projection on resize; clip planes and offset change in between.
      for (const u of [composer.ao.gtaoMaterial.uniforms, composer.ao.pdMaterial.uniforms]) {
        u.cameraProjectionMatrix?.value.copy(cam.projectionMatrix);
        u.cameraProjectionMatrixInverse?.value.copy(cam.projectionMatrixInverse);
      }
    }

    // While things move the resolution may drop; a still frame is always drawn in full.
    r.frames++;
    const moving = !r.still;
    if (moving && rawDelta < 0.25) {
      r.times.push(rawDelta * 1000);
      if (r.times.length >= 14) {
        const median = [...r.times].sort((a, b) => a - b)[7];
        r.times.length = 0;
        r.scale = nextScale(r.scale, median);
      }
    }
    const ratio = gl.getPixelRatio() * (moving ? r.scale : 1);
    if (Math.abs((composer.c as unknown as { _pixelRatio: number })._pixelRatio - ratio) > 0.01) composer.c.setPixelRatio(ratio);
    if (composer.ao) composer.ao.enabled = s.shading === "realistic" && !(moving && r.scale < 0.7);
    gl.info.autoReset = false;
    gl.info.reset();
    composer.c.render();
    clearTimeout(r.settle || undefined);
    if (moving) {
      r.settle = setTimeout(() => {
        r.still = true;
        r.times.length = 0;
        invalidate();
      }, 160);
    } else {
      // The next frame, if any, belongs to a new movement.
      r.still = false;
      r.settle = setTimeout(() => { r.still = true; }, 160);
    }
  }, 1);

  return (
    <OrbitControls
      ref={controls as never}
      enableDamping
      dampingFactor={0.09}
      rotateSpeed={0.75}
      zoomSpeed={0.9}
      panSpeed={0.8}
      autoRotateSpeed={0.9}
      minDistance={0.25}
      maxDistance={90}
      maxPolarAngle={Math.PI * 0.62}
      zoomToCursor
      onStart={() => {
        const w = run.current.tween;
        if (!w || run.current.leaving) return;
        // The user takes over: stop where the camera is.
        run.current.tween = null;
        run.current.light = Math.max(run.current.light, 0.001);
        w.done?.();
      }}
    />
  );
}

function floorFade(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  r.addColorStop(0, "#fff");
  r.addColorStop(0.35, "#bbb");
  r.addColorStop(1, "#000");
  g.fillStyle = r;
  g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
