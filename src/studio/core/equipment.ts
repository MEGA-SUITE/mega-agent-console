import type { ModuleKind } from "../../types/engineering";
import { moduleGroup } from "../../utils/moduleGroup";
import type { EquipmentKey, Manifest } from "./types";

export const EQUIPMENT: { key: EquipmentKey; title: string }[] = [
  { key: "hx", title: "Heat Exchanger" },
  { key: "shop", title: "Shop Tank" },
  { key: "site", title: "Site Tank" },
];

/** Every exchanger drawing module shows the exchanger. */
export function equipmentForModule(kind: ModuleKind): EquipmentKey {
  const group = moduleGroup(kind);
  return group === "ShopTank" ? "shop" : group === "SiteTank" ? "site" : "hx";
}

const loaders: Record<EquipmentKey, () => Promise<{ default: unknown }>> = {
  hx: () => import("../manifests/hx.json"),
  shop: () => import("../manifests/shop.json"),
  site: () => import("../manifests/site.json"),
};

export async function loadManifest(key: EquipmentKey): Promise<Manifest> {
  return (await loaders[key]()).default as Manifest;
}

export const modelUrl = (key: EquipmentKey) => `/studio/models/${key}.glb`;
