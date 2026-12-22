import * as THREE from "three";
import { partOffset } from "../core/explode";
import { isVisible, type Selection, type StudioState } from "../core/store";
import type { Box, Manifest, Part, Vec3 } from "../core/types";
import type { Highlight, MaterialLibrary } from "./materials";

interface Entry {
  part: Part;
  group: THREE.Group;
  /** Meshes with the name of the material they were modelled with. */
  meshes: { mesh: THREE.Mesh | THREE.InstancedMesh; material: string; local: THREE.Matrix4 }[];
  edges: THREE.LineSegments | null;
}

const LINE = new THREE.Color("#d9cba6");
const HIDDEN_LINE = new THREE.Color("#20252c");

/** One loaded assembly: places its components, applies the display state and answers pointer queries. */
export class EquipmentModel {
  readonly root = new THREE.Group();
  readonly boxes = new Map<string, Box>();
  readonly manifest: Manifest;
  private readonly lib: MaterialLibrary;
  private entries = new Map<string, Entry>();
  private pickables: THREE.Object3D[] = [];
  private single: THREE.Group = new THREE.Group();
  private lineMaterial = new THREE.LineBasicMaterial({ color: LINE });
  private fillMaterial = new THREE.MeshBasicMaterial({ color: HIDDEN_LINE, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });
  private offset: Vec3 = [0, 0, 0];

  constructor(scene: THREE.Object3D, manifest: Manifest, lib: MaterialLibrary) {
    this.manifest = manifest;
    this.lib = lib;
    scene.updateMatrixWorld(true);
    for (const part of manifest.parts) {
      const node = scene.getObjectByName(part.id);
      if (!node) throw new Error(`Model ${manifest.key} has no component "${part.id}"`);
      const group = new THREE.Group();
      group.name = part.id;
      const entry: Entry = { part, group, meshes: [], edges: null };
      const box = new THREE.Box3();
      const found: THREE.Mesh[] = [];
      node.traverse((o) => o instanceof THREE.Mesh && found.push(o));
      for (const src of found) {
        const material = (src.material as THREE.Material).name;
        const local = src.matrixWorld.clone();
        let mesh: THREE.Mesh | THREE.InstancedMesh;
        if (part.instances) {
          const inst = new THREE.InstancedMesh(src.geometry, undefined, part.instances.length);
          part.instances.forEach((v, i) => inst.setMatrixAt(i, placement(v).multiply(local)));
          inst.computeBoundingSphere();
          inst.computeBoundingBox();
          box.union(inst.boundingBox!);
          mesh = inst;
        } else {
          mesh = new THREE.Mesh(src.geometry);
          mesh.matrixAutoUpdate = false;
          mesh.matrix.copy(local);
          src.geometry.computeBoundingBox();
          box.union(src.geometry.boundingBox!.clone().applyMatrix4(local));
        }
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.userData.part = part.id;
        (src.material as THREE.Material).dispose();
        group.add(mesh);
        this.pickables.push(mesh);
        entry.meshes.push({ mesh, material, local });
      }
      this.boxes.set(part.id, { min: box.min.toArray() as Vec3, max: box.max.toArray() as Vec3 });
      this.entries.set(part.id, entry);
      this.root.add(group);
    }
    this.root.add(this.single);
  }

  setExplode(t: number) {
    for (const { part, group } of this.entries.values()) group.position.fromArray(partOffset(part, t, this.offset));
    this.placeSingle();
  }

  /** Materials, visibility and highlights for the current state. */
  apply(s: StudioState) {
    const wire = s.shading === "wireframe";
    // Parts that cannot be seen in the closed unit are not worth drawing.
    const closed = s.explode === 0 && !s.section && !s.isolated && s.hidden.size === 0;
    for (const e of this.entries.values()) {
      e.group.visible = isVisible(s, e.part.id) && !(closed && e.part.inside);
      const whole = (x: Selection | null) => x?.id === e.part.id && x.instance === undefined;
      const hl: Highlight = whole(s.selected) ? "select" : whole(s.hovered) ? "hover" : "none";
      for (const m of e.meshes) m.mesh.material = wire ? this.fillMaterial : this.lib.get(m.material, s.finish, hl);
      if (wire && e.group.visible) this.showEdges(e);
      else if (e.edges) e.edges.visible = false;
      if (e.edges) e.edges.material = this.lineMaterial;
    }
    this.lineMaterial.clippingPlanes = this.fillMaterial.clippingPlanes = this.planes.length ? this.planes : null;
    this.fillMaterial.side = this.planes.length ? THREE.DoubleSide : THREE.FrontSide;
    this.buildSingle(s);
  }

  private planes: THREE.Plane[] = [];
  setPlanes(planes: THREE.Plane[]) {
    this.planes = planes;
  }

  /** Feature edges, built the first time a part is shown as wireframe. */
  private showEdges(e: Entry) {
    if (!e.edges) {
      const chunks: Float32Array[] = [];
      const v = new THREE.Vector3();
      const m = new THREE.Matrix4();
      for (const { mesh, local } of e.meshes) {
        // Compressed geometry splits vertices by normal; positions alone decide what is an edge.
        const bare = new THREE.BufferGeometry();
        bare.setAttribute("position", mesh.geometry.getAttribute("position"));
        bare.setIndex(mesh.geometry.getIndex());
        const eg = new THREE.EdgesGeometry(bare, 28);
        const p = eg.getAttribute("position");
        const copies = mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
        const out = new Float32Array(p.count * 3 * copies);
        for (let i = 0; i < copies; i++) {
          if (mesh instanceof THREE.InstancedMesh) mesh.getMatrixAt(i, m);
          else m.copy(local);
          for (let k = 0; k < p.count; k++) v.fromBufferAttribute(p, k).applyMatrix4(m).toArray(out, (i * p.count + k) * 3);
        }
        chunks.push(out);
        eg.dispose();
      }
      const all = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
      let at = 0;
      for (const c of chunks) {
        all.set(c, at);
        at += c.length;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(all, 3));
      e.edges = new THREE.LineSegments(g, this.lineMaterial);
      e.group.add(e.edges);
    }
    e.edges.visible = true;
  }

  /** A single tube, bolt or nut is highlighted by drawing that copy again on top. */
  private singleKey = "";
  private buildSingle(s: StudioState) {
    const want = [["select", s.selected] as const, ["hover", s.hovered] as const].filter(([, x]) => x?.instance !== undefined && isVisible(s, x.id));
    const key = want.map(([k, x]) => `${k}:${x!.id}:${x!.instance}`).join("|") + `|${s.finish}|${s.shading}|${this.planes.length}`;
    if (key === this.singleKey) return;
    this.singleKey = key;
    this.single.clear();
    for (const [kind, sel] of want) {
      const e = this.entries.get(sel!.id);
      if (!e) continue;
      const holder = new THREE.Group();
      holder.userData.id = sel!.id;
      for (const m of e.meshes) {
        if (!(m.mesh instanceof THREE.InstancedMesh)) continue;
        const copy = new THREE.Mesh(m.mesh.geometry, this.lib.get(m.material, s.finish, kind));
        copy.matrixAutoUpdate = false;
        m.mesh.getMatrixAt(sel!.instance!, copy.matrix);
        // Same surface as the instanced copy: win the depth test without visible growth.
        copy.renderOrder = 1;
        copy.onBeforeRender = (gl) => gl.getContext().depthFunc(gl.getContext().LEQUAL);
        holder.add(copy);
      }
      this.single.add(holder);
    }
    this.placeSingle();
  }

  private placeSingle() {
    for (const h of this.single.children) h.position.copy(this.entries.get(h.userData.id)!.group.position);
  }

  /** Nearest component under the ray that is neither hidden nor cut away. */
  pick(ray: THREE.Raycaster): Selection | null {
    const list = this.pickables.filter((m) => m.parent!.visible);
    for (const hit of ray.intersectObjects(list, false)) {
      if (this.planes.some((p) => p.distanceToPoint(hit.point) < 0)) continue;
      const id = hit.object.userData.part as string;
      return hit.instanceId !== undefined ? { id, instance: hit.instanceId } : { id };
    }
    return null;
  }

  dispose() {
    for (const e of this.entries.values()) {
      for (const { mesh } of e.meshes) {
        release(mesh.geometry);
        if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
      }
      if (e.edges) release(e.edges.geometry);
    }
    this.lineMaterial.dispose();
    this.fillMaterial.dispose();
    this.entries.clear();
    this.pickables = [];
    this.root.clear();
  }
}

/**
 * Frees the GPU copy and lets go of the vertex data too. The renderer's React state outlives a closed
 * canvas inside the library, and would otherwise keep several megabytes per visit alive.
 */
function release(g: THREE.BufferGeometry) {
  g.dispose();
  for (const name of Object.keys(g.attributes)) g.deleteAttribute(name);
  g.setIndex(null);
}

const P = new THREE.Vector3();
const Q = new THREE.Quaternion();
const ONE = new THREE.Vector3(1, 1, 1);
const placement = (v: number[]) => new THREE.Matrix4().compose(P.set(v[0], v[1], v[2]), Q.set(v[3], v[4], v[5], v[6]).normalize(), ONE);
