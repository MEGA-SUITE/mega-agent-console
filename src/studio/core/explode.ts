import type { Box, Manifest, Part, Stage, Vec3 } from "./types";

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const smooth = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};

/**
 * Offset of a part for one slider value. A pure function of `t`, so every assembly
 * animation can be reversed, interrupted or scrubbed without any stored state.
 */
export function partOffset(part: Part, t: number, out: Vec3 = [0, 0, 0]): Vec3 {
  out[0] = out[1] = out[2] = 0;
  for (const m of part.moves) {
    const d = m.dist * smooth((t - m.from) / (m.to - m.from));
    out[0] += m.dir[0] * d;
    out[1] += m.dir[1] * d;
    out[2] += m.dir[2] * d;
  }
  return out;
}

/** The stage the slider is in: the first one whose end has not been reached yet. */
export function stageAt(stages: Stage[], t: number): Stage {
  return stages.find((s) => t <= s.at + 1e-3) ?? stages[stages.length - 1];
}

/** Bounds of the visible parts at slider value t. */
export function boundsAt(manifest: Manifest, boxes: ReadonlyMap<string, Box>, t: number, visible: (id: string) => boolean): Box | null {
  let out: Box | null = null;
  const o: Vec3 = [0, 0, 0];
  for (const part of manifest.parts) {
    const b = boxes.get(part.id);
    if (!b || !visible(part.id)) continue;
    partOffset(part, t, o);
    out ??= { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (let i = 0; i < 3; i++) {
      out.min[i] = Math.min(out.min[i], b.min[i] + o[i]);
      out.max[i] = Math.max(out.max[i], b.max[i] + o[i]);
    }
  }
  return out;
}
