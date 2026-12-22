import { QUALITY_LABELS, type QualityChoice } from "./core/quality";

const KEY = "mega:studio-quality";

export function readQuality(): QualityChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v && v in QUALITY_LABELS ? (v as QualityChoice) : "auto";
  } catch {
    return "auto";
  }
}

export function writeQuality(v: QualityChoice) {
  try {
    localStorage.setItem(KEY, v);
  } catch { /* Private mode: the choice lasts for this visit. */ }
}

/** Asks the driver once which GPU will be used, then releases the probe context. */
let probe: { renderer: string; maxTexture: number } | null | undefined;
export function gpuInfo(): { renderer: string; maxTexture: number } | null {
  if (probe !== undefined) return probe;
  probe = null;
  try {
    const gl = document.createElement("canvas").getContext("webgl2", { powerPreference: "high-performance" });
    if (gl) {
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      probe = { renderer: String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)), maxTexture: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) };
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch { /* No WebGL: the studio shows its fallback. */ }
  return probe;
}
