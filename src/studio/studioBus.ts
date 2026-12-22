import type { EquipmentKey } from "./core/types";

export interface StudioRequest {
  equipment: EquipmentKey;
  /** The control that opened the studio; focus returns to it. */
  trigger: HTMLElement | null;
  serial: number;
}

let request: StudioRequest | null = null;
let serial = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

/** Kept free of three.js so cards and the sidebar can import it at no cost. */
export const studioBus = {
  open(equipment: EquipmentKey, trigger: HTMLElement | null = null) {
    if (request) return;
    request = { equipment, trigger, serial: ++serial };
    emit();
  },
  close() {
    if (!request) return;
    request = null;
    emit();
  },
  get: () => request,
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
