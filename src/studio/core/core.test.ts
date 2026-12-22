import { describe, expect, it } from "vitest";
import { EQUIPMENT, loadManifest } from "./equipment";
import { boundsAt, partOffset, stageAt } from "./explode";
import { FOV, HERO, VIEWS, center, fitDistance, orbitBetween } from "./camera";
import { nextScale, presetForGpu } from "./quality";
import { actions, createStudioStore, initialState, isVisible } from "./store";
import type { Box, Manifest, Part, Vec3 } from "./types";

const steps = Array.from({ length: 101 }, (_, i) => i / 100);
const part = (moves: Part["moves"]): Part => ({ id: "p", label: "", group: "", text: "", joint: "fixed", moves });

describe.each(EQUIPMENT.map((e) => e.key))("manifest %s", (key) => {
  const load = () => loadManifest(key) as Promise<Manifest>;

  it("describes the equipment it is named after", async () => {
    const m = await load();
    expect(m.key).toBe(key);
    expect(new Set(m.parts.map((p) => p.id)).size).toBe(m.parts.length);
    for (const p of m.parts) {
      expect(m.groups.some((g) => g.id === p.group), p.id).toBe(true);
      expect(p.label && p.text, p.id).toBeTruthy();
      if (p.instances) expect(p.unit, p.id).toBeTruthy();
    }
  });

  it("starts assembled, moves without jumps and only along its own direction", async () => {
    const m = await load();
    for (const p of m.parts) {
      expect(partOffset(p, 0).map(Math.abs)).toEqual([0, 0, 0]);
      let last = partOffset(p, 0);
      const reach = Math.hypot(...partOffset(p, 1));
      for (const t of steps) {
        const now = partOffset(p, t);
        const total = p.moves.reduce((n, mv) => n + mv.dist, 0);
        expect(Math.hypot(now[0] - last[0], now[1] - last[1], now[2] - last[2])).toBeLessThanOrEqual(total * 0.25 + 1e-9);
        last = now;
      }
      expect(Number.isFinite(reach)).toBe(true);
      for (const mv of p.moves) {
        expect(Math.hypot(...mv.dir)).toBeCloseTo(1, 3);
        expect(mv.to).toBeGreaterThan(mv.from);
        expect(mv.from).toBeGreaterThanOrEqual(0);
        expect(mv.to).toBeLessThanOrEqual(1);
      }
    }
  });

  it("states no ratings, dimensions or grades", async () => {
    const m = await load();
    const text = [m.summary, ...m.stages.map((s) => s.text), ...m.parts.map((p) => `${p.label} ${p.text}`)].join(" ");
    expect(text).not.toMatch(/\d+(\.\d+)?\s?(mm|bar|psi|kPa|MPa|°C|kg|m3|litres?)\b/i);
    expect(text).not.toMatch(/\b(SA-?\d+|SS ?3\d\d|A\d{3})\b/);
  });
});

describe("separation", () => {
  it("gives the same position for a slider value however it is reached", () => {
    const p = part([{ dir: [1, 0, 0], dist: 2, from: 0.2, to: 0.6 }, { dir: [0, 1, 0], dist: 1, from: 0.5, to: 1 }]);
    const forward = steps.map((t) => [...partOffset(p, t)]);
    const back = [...steps].reverse().map((t) => [...partOffset(p, t)]).reverse();
    expect(back).toEqual(forward);
    expect(partOffset(p, 1)).toEqual([2, 1, 0]);
  });

  it("names the stage being worked on", () => {
    const stages = [{ at: 0, label: "a", text: "" }, { at: 0.5, label: "b", text: "" }, { at: 1, label: "c", text: "" }];
    expect([0, 0.2, 0.5, 0.51, 1].map((t) => stageAt(stages, t).label)).toEqual(["a", "b", "b", "c", "c"]);
  });

  it("measures only visible parts", () => {
    const parts = [{ ...part([{ dir: [1, 0, 0], dist: 4, from: 0, to: 1 }]), id: "a" }, { ...part([]), id: "b" }];
    const unit: Box = { min: [0, 0, 0], max: [1, 1, 1] };
    const boxes = new Map([["a", unit], ["b", unit]]);
    const m = { parts } as Manifest;
    expect(boundsAt(m, boxes, 1, () => true)).toEqual({ min: [0, 0, 0], max: [5, 1, 1] });
    expect(boundsAt(m, boxes, 1, (id) => id === "b")).toEqual(unit);
    expect(boundsAt(m, boxes, 1, () => false)).toBeNull();
  });
});

describe("camera", () => {
  const box: Box = { min: [-3, 0, -0.5], max: [3, 1.5, 0.5] };
  it("keeps every corner in frame from each preset and window shape", () => {
    for (const dir of [HERO, ...Object.values(VIEWS)]) for (const aspect of [0.5, 1, 1.78, 2.4]) {
      const d = fitDistance(box, dir, aspect);
      const c = center(box);
      const f = dir, right: Vec3 = [f[2], 0, -f[0]];
      const n = Math.hypot(...right);
      for (let i = 0; i < 8; i++) {
        const p = [0, 1, 2].map((k) => ((i >> k) & 1 ? box.max[k] : box.min[k]) - c[k]);
        const depth = d - (p[0] * f[0] + p[1] * f[1] + p[2] * f[2]);
        const x = Math.abs((p[0] * right[0] + p[2] * right[2]) / n);
        expect(x / depth).toBeLessThanOrEqual(Math.tan((FOV * Math.PI) / 360) * aspect + 1e-6);
      }
    }
  });
  it("orbits at unit distance and ends on the preset", () => {
    for (const t of steps) expect(Math.hypot(...orbitBetween(VIEWS.front, VIEWS.rear, t))).toBeCloseTo(1, 6);
    orbitBetween(HERO, VIEWS.side, 1).forEach((v, i) => expect(v).toBeCloseTo(VIEWS.side[i], 6));
  });
});

describe("quality", () => {
  it("picks a preset the reported GPU can carry", () => {
    expect(presetForGpu("ANGLE (NVIDIA, NVIDIA GeForce RTX 4050 Laptop GPU)", 16384)).toBe("ultra");
    expect(presetForGpu("ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)", 16384)).toBe("balanced");
    expect(presetForGpu("Google SwiftShader", 8192)).toBe("performance");
    expect(presetForGpu("anything", 4096)).toBe("performance");
  });
  it("lowers resolution under load, recovers, and stays within limits", () => {
    let s = 1;
    for (let i = 0; i < 20; i++) s = nextScale(s, 60);
    expect(s).toBe(0.5);
    for (let i = 0; i < 20; i++) s = nextScale(s, 8);
    expect(s).toBe(1);
    expect(nextScale(0.8, 20)).toBe(0.8);
  });
});

describe("state", () => {
  const make = () => createStudioStore(initialState("hx"));
  it("plays, pauses, reverses and hands over to the slider", () => {
    const s = make();
    s.set(actions.play());
    expect(s.get().playTo).toBe(1);
    s.set(actions.play());
    expect(s.get().playTo).toBeNull();
    s.set({ explode: 1 });
    s.set(actions.play());
    expect(s.get().playTo).toBe(0);
    s.set(actions.scrub(0.4));
    expect(s.get()).toMatchObject({ explode: 0.4, playTo: null });
  });
  it("hides, isolates and restores parts", () => {
    const s = make();
    s.set({ selected: { id: "a" } });
    s.set(actions.toggleHidden(["a", "b"]));
    expect(s.get().selected).toBeNull();
    s.set(actions.isolate("a"));
    expect(isVisible(s.get(), "a")).toBe(true);
    expect(isVisible(s.get(), "c")).toBe(false);
    s.set(actions.isolate("a"));
    expect(isVisible(s.get(), "b")).toBe(false);
    s.set(actions.showAll());
    expect(isVisible(s.get(), "b")).toBe(true);
  });
  it("drops part references but keeps display choices when equipment changes", () => {
    const s = make();
    s.set({ explode: 0.7, selected: { id: "shell" }, section: "x", finish: "carbon", lighting: "daylight" });
    s.set(actions.equipment("site"));
    expect(s.get()).toMatchObject({ equipment: "site", explode: 0, selected: null, section: null, finish: "carbon", lighting: "daylight" });
  });
  it("does not notify when nothing changed", () => {
    const s = make();
    let n = 0;
    s.subscribe(() => n++);
    s.set({ explode: 0 });
    expect(n).toBe(0);
  });
});
