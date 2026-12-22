export type QualityPreset = "performance" | "balanced" | "ultra";
export type QualityChoice = QualityPreset | "auto";

export interface QualitySettings {
  /** Upper limit for the device pixel ratio. */
  dpr: number;
  msaa: number;
  ambientOcclusion: boolean;
  aoSamples: number;
  shadowMap: number;
  contactShadow: boolean;
  /** Direction-dependent highlights of brushed steel. */
  anisotropic: boolean;
  textureAnisotropy: number;
}

export const QUALITY: Record<QualityPreset, QualitySettings> = {
  performance: { dpr: 1, msaa: 2, ambientOcclusion: false, aoSamples: 0, shadowMap: 1024, contactShadow: false, anisotropic: false, textureAnisotropy: 2 },
  balanced: { dpr: 1.5, msaa: 4, ambientOcclusion: true, aoSamples: 12, shadowMap: 2048, contactShadow: true, anisotropic: true, textureAnisotropy: 8 },
  ultra: { dpr: 2, msaa: 4, ambientOcclusion: true, aoSamples: 24, shadowMap: 4096, contactShadow: true, anisotropic: true, textureAnisotropy: 16 },
};

export const QUALITY_LABELS: Record<QualityChoice, string> = { auto: "Auto", performance: "Performance", balanced: "Balanced", ultra: "Ultra" };

/** First guess from the reported GPU; measured frame times take over from there. */
export function presetForGpu(renderer: string, maxTexture: number): QualityPreset {
  const r = renderer.toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(r) || maxTexture < 8192) return "performance";
  if (/rtx|radeon rx|radeon pro|quadro|apple m\d|arc\(tm\) [ab]\d|geforce gtx 1[6-9]/.test(r)) return "ultra";
  if (/intel|uhd|iris|mali|adreno|powervr/.test(r)) return /iris|arc/.test(r) ? "balanced" : "performance";
  return "balanced";
}

/**
 * Resolution governor for frames drawn while something moves. Works on the median frame time, steps
 * down quickly and up slowly, and never touches still frames, which are always drawn at full quality.
 */
export function nextScale(scale: number, medianMs: number): number {
  if (medianMs > 34) return Math.max(0.5, +(scale - 0.15).toFixed(2));
  if (medianMs < 15 && scale < 1) return Math.min(1, +(scale + 0.05).toFixed(2));
  return scale;
}
