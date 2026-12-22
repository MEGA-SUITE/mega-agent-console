import type { Box, Vec3 } from "./types";

export const FOV = 22;
const rad = Math.PI / 180;

/** Directions from the target to the camera. The card artwork uses the same azimuth and elevation as `hero`. */
const angle = (azimuth: number, elevation: number): Vec3 => [
  Math.sin(azimuth * rad) * Math.cos(elevation * rad),
  Math.sin(elevation * rad),
  Math.cos(azimuth * rad) * Math.cos(elevation * rad),
];

export const VIEWS = {
  iso: angle(-36, 24),
  front: angle(-90, 2),
  rear: angle(90, 2),
  side: angle(0, 3),
  top: angle(0, 89.4),
} as const;
export type ViewName = keyof typeof VIEWS;
export const HERO: Vec3 = angle(-36, 17);

export const VIEW_LABELS: Record<ViewName, string> = { front: "Front", rear: "Rear", side: "Side", top: "Top", iso: "Isometric" };

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export const center = (b: Box): Vec3 => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];

/** Fraction of the half-frame the model may fill, leaving room for the panels and the dock. */
export interface Margins {
  x: number;
  y: number;
}

/** Smallest distance at which all eight corners of the box stay inside the frame. */
export function fitDistance(box: Box, dir: Vec3, aspect: number, margins: Margins = { x: 0.7, y: 0.74 }, fov = FOV): number {
  const f = unit(dir);
  const right = unit(cross(Math.abs(f[1]) > 0.999 ? [0, 0, -1] : [0, 1, 0], f));
  const up = cross(f, right);
  const c = center(box);
  const ty = Math.tan((fov * rad) / 2) * margins.y;
  const tx = Math.tan((fov * rad) / 2) * aspect * margins.x;
  let d = 0;
  for (let i = 0; i < 8; i++) {
    const p: Vec3 = [(i & 1 ? box.max[0] : box.min[0]) - c[0], (i & 2 ? box.max[1] : box.min[1]) - c[1], (i & 4 ? box.max[2] : box.min[2]) - c[2]];
    const z = dot(p, f);
    d = Math.max(d, z + Math.abs(dot(p, right)) / tx, z + Math.abs(dot(p, up)) / ty);
  }
  return d;
}

/** Interpolate the viewing direction on the sphere so preset changes orbit instead of cutting through the model. */
export function orbitBetween(a: Vec3, b: Vec3, t: number): Vec3 {
  const az = (v: Vec3) => Math.atan2(v[0], v[2]);
  const el = (v: Vec3) => Math.asin(Math.max(-1, Math.min(1, unit(v)[1])));
  let da = az(b) - az(a);
  if (da > Math.PI) da -= 2 * Math.PI;
  if (da < -Math.PI) da += 2 * Math.PI;
  const A = az(a) + da * t;
  const E = el(a) + (el(b) - el(a)) * t;
  return [Math.sin(A) * Math.cos(E), Math.sin(E), Math.cos(A) * Math.cos(E)];
}
