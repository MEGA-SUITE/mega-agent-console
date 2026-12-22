import type { Group } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { modelUrl } from "../core/equipment";
import type { EquipmentKey } from "../core/types";

/** Compressed files stay in memory for the session, so coming back to a model does not download it again. */
const files = new Map<EquipmentKey, ArrayBuffer>();

export async function fetchModel(key: EquipmentKey, onProgress: (f: number) => void, signal?: AbortSignal): Promise<ArrayBuffer> {
  const hit = files.get(key);
  if (hit) return hit;
  const res = await fetch(modelUrl(key), { signal });
  // Static hosts may answer an unknown path with the app's HTML.
  if (!res.ok || res.headers.get("content-type")?.includes("text/html")) throw new Error(`The ${key} model could not be downloaded (${res.status}).`);
  const total = Number(res.headers.get("content-length")) || 0;
  if (!res.body || !total) {
    const whole = await res.arrayBuffer();
    files.set(key, whole);
    return whole;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onProgress(Math.min(1, got / total));
  }
  const out = new Uint8Array(got);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  files.set(key, out.buffer);
  return out.buffer;
}

export async function parseModel(file: ArrayBuffer): Promise<Group> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  return (await loader.parseAsync(file, "")).scene;
}
