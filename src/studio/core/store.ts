import { useSyncExternalStore } from "react";
import type { ViewName } from "./camera";
import type { QualityChoice } from "./quality";
import type { EquipmentKey } from "./types";

export type Axis = "x" | "y" | "z";
export type Finish = "fabricated" | "carbon" | "clay";
export type Lighting = "studio" | "daylight" | "lowkey";
export interface Selection {
  id: string;
  /** Copy number for repeated parts such as tubes and nuts. */
  instance?: number;
}

export interface StudioState {
  equipment: EquipmentKey;
  /** 0 = assembled, 1 = fully separated. */
  explode: number;
  /** Where the running animation is heading, or null when it is paused. */
  playTo: number | null;
  hidden: ReadonlySet<string>;
  isolated: string | null;
  selected: Selection | null;
  hovered: Selection | null;
  shading: "realistic" | "wireframe";
  section: Axis | null;
  /** 0..1 across the bounds on the section axis. */
  sectionAt: number;
  sectionFlip: boolean;
  autoRotate: boolean;
  finish: Finish;
  lighting: Lighting;
  exposure: number;
  quality: QualityChoice;
  /** Camera requests carry a serial so the same view can be asked for twice. */
  view: { name: ViewName | "home" | "focus"; serial: number };
}

export const initialState = (equipment: EquipmentKey, quality: QualityChoice = "auto"): StudioState => ({
  equipment,
  explode: 0,
  playTo: null,
  hidden: new Set(),
  isolated: null,
  selected: null,
  hovered: null,
  shading: "realistic",
  section: null,
  sectionAt: 0.5,
  sectionFlip: false,
  autoRotate: false,
  finish: "fabricated",
  lighting: "studio",
  exposure: 1,
  quality,
  view: { name: "home", serial: 0 },
});

export interface StudioStore {
  get: () => StudioState;
  set: (patch: Partial<StudioState> | ((s: StudioState) => Partial<StudioState>)) => void;
  subscribe: (fn: () => void) => () => void;
}

export function createStudioStore(initial: StudioState): StudioStore {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(patch) {
      const next = typeof patch === "function" ? patch(state) : patch;
      if ((Object.keys(next) as (keyof StudioState)[]).every((k) => Object.is(next[k], state[k]))) return;
      state = { ...state, ...next };
      listeners.forEach((fn) => fn());
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/** Selector must return a primitive or a value held in the state. */
export function useStudio<T>(store: StudioStore, select: (s: StudioState) => T): T {
  return useSyncExternalStore(store.subscribe, () => select(store.get()));
}

export const isVisible = (s: Pick<StudioState, "hidden" | "isolated">, id: string) => (s.isolated ? s.isolated === id : !s.hidden.has(id));

export const actions = {
  /** Switching equipment keeps display preferences but not anything that refers to parts. */
  equipment: (equipment: EquipmentKey) => (s: StudioState): Partial<StudioState> => ({
    equipment, explode: 0, playTo: null, hidden: new Set(), isolated: null, selected: null, hovered: null, section: null, view: { name: "home", serial: s.view.serial + 1 },
  }),
  toggleHidden: (ids: string[]) => (s: StudioState): Partial<StudioState> => {
    const hidden = new Set(s.hidden);
    const allHidden = ids.every((id) => hidden.has(id));
    ids.forEach((id) => (allHidden ? hidden.delete(id) : hidden.add(id)));
    const gone = s.selected && hidden.has(s.selected.id);
    return { hidden, isolated: null, ...(gone ? { selected: null } : {}) };
  },
  isolate: (id: string | null) => (s: StudioState): Partial<StudioState> => {
    const isolated = s.isolated === id ? null : id;
    const hidden = isolated && s.hidden.has(isolated) ? new Set([...s.hidden].filter((h) => h !== isolated)) : s.hidden;
    return { isolated, hidden, view: { name: "focus", serial: s.view.serial + 1 } };
  },
  showAll: () => (s: StudioState): Partial<StudioState> => ({ hidden: new Set(), isolated: null, view: { name: "focus", serial: s.view.serial + 1 } }),
  view: (name: StudioState["view"]["name"]) => (s: StudioState): Partial<StudioState> => ({ view: { name, serial: s.view.serial + 1 }, autoRotate: false }),
  /** Play towards the far end, reverse when already there, pause when running. */
  play: () => (s: StudioState): Partial<StudioState> => ({ playTo: s.playTo !== null ? null : s.explode > 0.999 ? 0 : 1 }),
  scrub: (explode: number) => (): Partial<StudioState> => ({ explode, playTo: null }),
};
