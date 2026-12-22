import '../../styles/app/module-art.css';
import hx640 from '../../assets/equipment/hx-640.webp';
import hx1280 from '../../assets/equipment/hx-1280.webp';
import shop640 from '../../assets/equipment/shop-640.webp';
import shop1280 from '../../assets/equipment/shop-1280.webp';
import site640 from '../../assets/equipment/site-640.webp';
import site1280 from '../../assets/equipment/site-1280.webp';

export type EquipmentKind = 'hx' | 'shop' | 'site';
const RENDERS: Record<EquipmentKind, readonly [string, string]> = { hx: [hx640, hx1280], shop: [shop640, shop1280], site: [site640, site1280] };

/** Catalogue render of the module's equipment. Reference proportions only, never job geometry.
 * Source models and render settings: scripts/equipment-art. */
export function ReferenceArt({ kind }: { kind: EquipmentKind }) {
  const [small, large] = RENDERS[kind];
  return <figure className="app-reference-art">
    <img className="equipment-art" src={large} srcSet={`${small} 640w, ${large} 1280w`} sizes="(max-width: 720px) 92vw, (min-width: 1500px) 480px, 30vw" width={1280} height={720} alt="" decoding="async" draggable={false}/>
    <figcaption>Reference illustration</figcaption>
  </figure>;
}
