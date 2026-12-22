export type EquipmentKey = "hx" | "shop" | "site";

export interface Move {
  /** Unit direction in scene space (Y up). */
  dir: [number, number, number];
  /** Metres at the end of the window. */
  dist: number;
  /** Window on the 0..1 separation slider. */
  from: number;
  to: number;
}

export interface Part {
  id: string;
  label: string;
  group: string;
  text: string;
  /** How the part is attached in the real equipment. */
  joint: "fixed" | "bolted" | "welded";
  moves: Move[];
  /** Repeated parts: [x, y, z, qx, qy, qz, qw] per copy. */
  instances?: number[][];
  unit?: string;
  /** Not visible while the unit is closed, so it can be skipped. */
  inside?: boolean;
}

export interface Stage {
  at: number;
  label: string;
  text: string;
}

export interface Manifest {
  key: EquipmentKey;
  title: string;
  summary: string;
  groups: { id: string; label: string }[];
  stages: Stage[];
  parts: Part[];
}

export type Vec3 = [number, number, number];
export interface Box {
  min: Vec3;
  max: Vec3;
}
