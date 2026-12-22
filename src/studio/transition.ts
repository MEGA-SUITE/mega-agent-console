export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Part of the frame the equipment covers when the artwork hands over to the live model. */
const HERO_FILL = 0.62;

export const insetOf = (r: Rect, vw: number, vh: number, radius = 5) =>
  `inset(${px(r.top)} ${px(vw - r.left - r.width)} ${px(vh - r.top - r.height)} ${px(r.left)} round ${radius}px)`;
const px = (v: number) => `${Math.max(0, Math.round(v * 10) / 10)}px`;

/** Transform that takes the artwork from its place on the card to the middle of the screen. */
export function heroTransform(r: Rect, vw: number, vh: number): string {
  const k = Math.min((vw * HERO_FILL) / r.width, (vh * HERO_FILL) / r.height);
  const dx = vw / 2 - (r.left + r.width / 2);
  const dy = vh / 2 - (r.top + r.height / 2);
  return `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${k.toFixed(3)})`;
}

export const artFor = (equipment: string) => document.querySelector<HTMLElement>(`[data-studio-card="${equipment}"] .app-reference-art`);

/** Runs one animation and leaves the element in its final state; instant where animation is unavailable. */
export async function animate(el: HTMLElement | null, to: Keyframe, options: { from?: Keyframe; duration: number; easing?: string; running?: Set<Animation> }): Promise<void> {
  if (!el) return;
  if (el.animate && options.duration > 0) {
    const a = el.animate(options.from ? [options.from, to] : [to], { duration: options.duration, easing: options.easing ?? "cubic-bezier(.62,.02,.14,1)", fill: "both" });
    options.running?.add(a);
    await a.finished.catch(() => undefined);
    options.running?.delete(a);
    Object.assign(el.style, to);
    a.cancel();
    return;
  }
  Object.assign(el.style, to);
}
