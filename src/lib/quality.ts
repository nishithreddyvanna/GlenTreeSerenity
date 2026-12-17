import type { GraphicsSettings, LayerVisibility, QualityPreset } from '../types/serenity';

type PresetValues = Pick<GraphicsSettings, 'dprMax' | 'shadowsEnabled' | 'shadowMapSize' | 'postProcessing' | 'bloomEnabled' | 'smaaEnabled'>;

export const QUALITY_PRESETS: Record<QualityPreset, PresetValues> = {
  low: { dprMax: 1, shadowsEnabled: false, shadowMapSize: 1024, postProcessing: false, bloomEnabled: false, smaaEnabled: false },
  medium: { dprMax: 1, shadowsEnabled: true, shadowMapSize: 1024, postProcessing: true, bloomEnabled: true, smaaEnabled: false },
  high: { dprMax: 1.5, shadowsEnabled: true, shadowMapSize: 2048, postProcessing: true, bloomEnabled: true, smaaEnabled: true },
  ultra: { dprMax: 2, shadowsEnabled: true, shadowMapSize: 2048, postProcessing: true, bloomEnabled: true, smaaEnabled: true },
};

export const QUALITY_LABELS: Record<QualityPreset, { label: string; hint: string }> = {
  low: { label: 'Low', hint: '1× DPR · no shadows · no post-processing' },
  medium: { label: 'Medium', hint: '1× DPR · 1024 shadows · bloom' },
  high: { label: 'High', hint: '1.5× DPR · 2048 soft shadows · SMAA + bloom' },
  ultra: { label: 'Ultra', hint: '2× DPR · 2048 soft shadows · SMAA + bloom' },
};

export const DEFAULT_GRAPHICS: GraphicsSettings = {
  qualityPreset: 'high',
  ...QUALITY_PRESETS.high,
  sunHour: 16.5,
  autoRotate: false,
  showFps: false,
};

export const DEFAULT_LAYERS: LayerVisibility = {
  villas3D: true,
  plotBoundaries: false,
  statusOverlay: false,
  villaNumbers: true,
  parkLabels: true,
  amenityPins: true,
  roadLabels: true,
  cyclingTrack: true,
  trees: true,
  futureDevelopment: true,
};

export const SUN_PRESETS: { id: string; label: string; hour: number }[] = [
  { id: 'morning', label: 'Morning', hour: 8 },
  { id: 'noon', label: 'Noon', hour: 12.5 },
  { id: 'golden', label: 'Golden Hour', hour: 17.2 },
  { id: 'dusk', label: 'Twilight Dusk', hour: 18.8 },
];

export function formatHour(h: number): string {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  const m = mm === 60 ? 0 : mm;
  const H = mm === 60 ? hh + 1 : hh;
  const suffix = H >= 12 ? 'PM' : 'AM';
  const h12 = ((H + 11) % 12) + 1;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}
