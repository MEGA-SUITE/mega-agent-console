import * as THREE from "three";
import type { Finish } from "../core/store";
import type { QualitySettings } from "../core/quality";

/** Texture sets and the size of one repeat in metres; model UVs are in metres. */
const SETS = {
  brushed: { tile: 0.55, n: 0.35, color: false },
  plate: { tile: 0.7, n: 0.4, color: false },
  machined: { tile: 0.3, n: 0.3, color: false },
  weld: { tile: 0.075, n: 0.9, color: false },
  paint: { tile: 0.8, n: 0.35, color: true },
  galv: { tile: 0.45, n: 0, color: true },
  concrete: { tile: 1.8, n: 0.8, color: true },
} as const;
type SetName = keyof typeof SETS;

interface Look {
  color: string;
  metalness: number;
  roughness: number;
  set?: SetName;
  /** Multiplies the size of one texture repeat, for parts far larger or smaller than usual. */
  scale?: number;
  /** Strength of the brushed highlight; the grain runs along U. */
  brushed?: number;
  clearcoat?: number;
  env?: number;
}

const LOOKS: Record<string, Look> = {
  ss_shell: { color: "#c6c9ca", metalness: 1, roughness: 0.4, set: "brushed", brushed: 0.55 },
  ss_plate: { color: "#bfc2c3", metalness: 1, roughness: 0.47, set: "plate" },
  ss_machined: { color: "#cdcfcf", metalness: 1, roughness: 0.3, set: "machined" },
  ss_pipe: { color: "#c3c6c7", metalness: 1, roughness: 0.38, set: "brushed", brushed: 0.35 },
  ss_tube: { color: "#cfd1d0", metalness: 1, roughness: 0.27, set: "machined" },
  fastener: { color: "#a9abaa", metalness: 1, roughness: 0.36, set: "machined" },
  weld: { color: "#b3aca0", metalness: 1, roughness: 0.46, set: "weld" },
  gasket: { color: "#2b2d2f", metalness: 0.15, roughness: 0.78, set: "machined" },
  cs_paint: { color: "#4a525b", metalness: 0, roughness: 0.56, set: "paint", clearcoat: 0.15 },
  tank_paint: { color: "#d4d5d0", metalness: 0, roughness: 0.5, set: "paint", scale: 3, clearcoat: 0.12 },
  tank_weld: { color: "#cfd0cb", metalness: 0, roughness: 0.52, set: "weld", scale: 3 },
  tank_primer: { color: "#7c6259", metalness: 0, roughness: 0.74, set: "paint", scale: 3 },
  galv: { color: "#c3c7c9", metalness: 0.7, roughness: 0.52, set: "galv" },
  concrete: { color: "#a7a49d", metalness: 0, roughness: 0.95, set: "concrete" },
  bitumen: { color: "#26272a", metalness: 0, roughness: 0.93, set: "concrete" },
  nameplate: { color: "#c9b98f", metalness: 1, roughness: 0.36, set: "machined" },
  nameplate_ink: { color: "#22252a", metalness: 0.2, roughness: 0.6 },
};

const CARBON: Partial<Look> = { color: "#8b8a88", roughness: 0.56, brushed: 0, set: "plate" };
const STAINLESS = /^ss_(shell|plate|pipe)$/;

export const CUT_COLOR = new THREE.Color("#b98f4e");
export type Highlight = "none" | "hover" | "select";

/** Owns every texture and material of one studio visit, and frees them together. */
export class MaterialLibrary {
  private textures = new Map<string, THREE.Texture>();
  private materials = new Map<string, THREE.MeshPhysicalMaterial>();
  private loader = new THREE.TextureLoader();
  private planes: THREE.Plane[] = [];
  private disposed = false;
  private readonly quality: QualitySettings;
  private readonly onLoad: () => void;

  constructor(quality: QualitySettings, onLoad: () => void) {
    this.quality = quality;
    this.onLoad = onLoad;
  }

  private texture(set: SetName, kind: "n" | "r" | "c", scale: number): THREE.Texture {
    const key = `${set}_${kind}@${scale}`;
    let tex = this.textures.get(key);
    if (!tex) {
      tex = this.loader.load(`/studio/textures/${set}_${kind}.webp`, () => !this.disposed && this.onLoad());
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      const tile = SETS[set].tile * scale;
      // The weld map is one bead wide, so it only repeats along the bead.
      tex.repeat.set(1 / tile, set === "weld" ? 18 / scale : 1 / tile);
      tex.colorSpace = kind === "c" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.anisotropy = this.quality.textureAnisotropy;
      this.textures.set(key, tex);
    }
    return tex;
  }

  get(name: string, finish: Finish, highlight: Highlight): THREE.MeshPhysicalMaterial {
    const key = `${name}|${finish}|${highlight}`;
    const hit = this.materials.get(key);
    if (hit) return hit;
    const base = LOOKS[name] ?? LOOKS.ss_plate;
    const look: Look = finish === "carbon" && STAINLESS.test(name) ? { ...base, ...CARBON } : base;
    const clay = finish === "clay";
    const m = new THREE.MeshPhysicalMaterial({
      name,
      color: clay ? (name === "gasket" || name === "nameplate_ink" ? "#6d6b66" : "#b9b5ac") : look.color,
      metalness: clay ? 0 : look.metalness,
      roughness: clay ? 0.72 : look.roughness,
      envMapIntensity: look.env ?? 1,
    });
    if (look.set && !clay) {
      const set = SETS[look.set];
      const scale = look.scale ?? 1;
      // Maps hold a value around 0.8, so the authored roughness is reached at the mean.
      m.roughness = Math.min(1, look.roughness / 0.8);
      m.roughnessMap = this.texture(look.set, "r", scale);
      if (set.n) {
        m.normalMap = this.texture(look.set, "n", scale);
        m.normalScale.setScalar(set.n);
      }
      if (set.color) m.map = this.texture(look.set, "c", scale);
      if (look.brushed && this.quality.anisotropic) {
        m.anisotropy = look.brushed;
        // Highlights stretch across the grain.
        m.anisotropyRotation = Math.PI / 2;
      }
      if (look.clearcoat && this.quality.anisotropic) {
        m.clearcoat = look.clearcoat;
        m.clearcoatRoughness = 0.35;
      }
    }
    if (highlight !== "none") {
      m.emissive.set("#d4a54a");
      m.emissiveIntensity = highlight === "select" ? 0.2 : 0.08;
    }
    // Section view: solids are closed, so a visible back face is the inside of cut metal. Paint it flat.
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uCut = { value: CUT_COLOR };
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform vec3 uCut;")
        .replace("#include <opaque_fragment>", "#ifdef DOUBLE_SIDED\n if (!gl_FrontFacing) outgoingLight = uCut * 0.62;\n#endif\n#include <opaque_fragment>");
    };
    m.customProgramCacheKey = () => "studio-cut";
    this.applyPlanes(m);
    this.materials.set(key, m);
    return m;
  }

  private applyPlanes(m: THREE.Material) {
    const cutting = this.planes.length > 0;
    m.clippingPlanes = cutting ? this.planes : null;
    m.clipShadows = cutting;
    m.side = cutting ? THREE.DoubleSide : THREE.FrontSide;
    m.shadowSide = THREE.FrontSide;
    m.needsUpdate = true;
  }

  /** The same plane objects are mutated while sliding; only switching on or off touches the materials. */
  setPlanes(planes: THREE.Plane[]) {
    this.planes = planes;
    this.materials.forEach((m) => this.applyPlanes(m));
  }

  get size() {
    return { materials: this.materials.size, textures: this.textures.size };
  }

  dispose() {
    this.disposed = true;
    this.materials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
    this.materials.clear();
    this.textures.clear();
  }
}
