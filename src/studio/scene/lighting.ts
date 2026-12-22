import * as THREE from "three";
import type { Lighting } from "../core/store";

interface Panel {
  /** Direction from the subject, size as seen from it, and radiance. */
  at: [number, number, number];
  size: [number, number];
  power: number;
  color?: string;
}

interface Rig {
  walls: [string, string, string];
  panels: Panel[];
  key: { from: [number, number, number]; color: string; intensity: number };
  env: number;
  backdrop: [string, string];
  floor: string;
}

/** Soft boxes around the subject, as in product photography of metal: large, few and off-axis. */
export const RIGS: Record<Lighting, Rig> = {
  studio: {
    walls: ["#5a626c", "#2b3037", "#15181c"],
    panels: [
      { at: [-2, 9, 3], size: [13, 5], power: 7.5, color: "#fffaf2" },
      { at: [-10, 3.5, 5], size: [2.6, 9], power: 9, color: "#ffffff" },
      { at: [9, 3, 7], size: [2, 8], power: 4.5, color: "#ffe9c9" },
      { at: [5, 4, -9], size: [9, 3], power: 5, color: "#dfe9f7" },
      // What a flat end cover mirrors towards the camera: without it the cover reads as black.
      { at: [-8, -2.5, -9], size: [11, 9], power: 1.7, color: "#eef2f6" },
      { at: [-5, -3, 8], size: [12, 5], power: 0.8, color: "#eef2f6" },
      { at: [-11, 0.5, -1.5], size: [7, 7], power: 0.6, color: "#eef2f6" },
      { at: [11, 1, -2], size: [9, 8], power: 1.3, color: "#e6edf5" },
    ],
    key: { from: [-5, 9, 6], color: "#fff4e4", intensity: 2.1 },
    env: 0.95,
    backdrop: ["#3a414a", "#171a1f"],
    floor: "#2a2f36",
  },
  daylight: {
    walls: ["#c5d3e2", "#a9b2ba", "#6b675f"],
    panels: [
      { at: [0, 10, 0], size: [16, 12], power: 2.6, color: "#e9f2ff" },
      { at: [-9, 5, 6], size: [6, 5], power: 6, color: "#fff3df" },
    ],
    key: { from: [-6, 9, 7], color: "#fff1d8", intensity: 3.4 },
    env: 0.8,
    backdrop: ["#7d8791", "#3c434b"],
    floor: "#5b6167",
  },
  lowkey: {
    walls: ["#1c2025", "#0f1215", "#08090b"],
    panels: [
      { at: [-9, 5, 2], size: [1.6, 10], power: 15, color: "#fff6ea" },
      { at: [6, 4, -9], size: [10, 1.6], power: 12, color: "#dbe6f5" },
      { at: [-8, -2.5, -9], size: [10, 8], power: 0.6, color: "#dbe6f5" },
      { at: [2, 10, 1], size: [9, 1.4], power: 7, color: "#ffffff" },
    ],
    key: { from: [-7, 7, 2], color: "#fff0dc", intensity: 1.5 },
    env: 0.85,
    backdrop: ["#20252b", "#0c0e11"],
    floor: "#171a1e",
  },
};

/** Soft falloff towards the panel edges, so reflections on cylinders do not end in a hard line. */
function softbox(): THREE.DataTexture {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  const edge = (v: number) => THREE.MathUtils.smoothstep(1 - Math.abs(v), 0, 0.45);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const f = 255 * edge((x / (n - 1)) * 2 - 1) * edge((y / (n - 1)) * 2 - 1);
      data.set([f, f, f, 255], (y * n + x) * 4);
    }
  const t = new THREE.DataTexture(data, n, n);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Prefiltered environment for one rig. The caller disposes the returned target. */
export function buildEnvironment(gl: THREE.WebGLRenderer, kind: Lighting): THREE.WebGLRenderTarget {
  const rig = RIGS[kind];
  const scene = new THREE.Scene();
  const [top, mid, bottom] = rig.walls.map((c) => new THREE.Color(c));
  const room = new THREE.SphereGeometry(20, 48, 32);
  const pos = room.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i) / 20;
    c.copy(mid).lerp(h > 0 ? top : bottom, THREE.MathUtils.smoothstep(Math.abs(h), 0.02, 0.75));
    c.toArray(colors, i * 3);
  }
  room.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const wall = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
  scene.add(new THREE.Mesh(room, wall));
  const map = softbox();
  const plane = new THREE.PlaneGeometry(1, 1);
  const mats: THREE.Material[] = [wall];
  for (const p of rig.panels) {
    const m = new THREE.MeshBasicMaterial({ map, color: new THREE.Color(p.color ?? "#fff").multiplyScalar(p.power), side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    const mesh = new THREE.Mesh(plane, m);
    mesh.position.set(...p.at);
    mesh.scale.set(p.size[0], p.size[1], 1);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
    mats.push(m);
  }
  const pmrem = new THREE.PMREMGenerator(gl);
  const target = pmrem.fromScene(scene, 0.015, 0.1, 100);
  pmrem.dispose();
  room.dispose();
  plane.dispose();
  map.dispose();
  mats.forEach((m) => m.dispose());
  return target;
}

export function backdropTexture(kind: Lighting): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext("2d")!;
  const [light, dark] = RIGS[kind].backdrop;
  const r = g.createRadialGradient(256, 235, 20, 256, 256, 400);
  r.addColorStop(0, light);
  r.addColorStop(1, dark);
  g.fillStyle = r;
  g.fillRect(0, 0, 512, 512);
  // A little noise keeps the dark gradient from banding.
  const im = g.getImageData(0, 0, 512, 512);
  for (let i = 0; i < im.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 4;
    im.data[i] += n;
    im.data[i + 1] += n;
    im.data[i + 2] += n;
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
