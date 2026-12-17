import type { SunState } from '../types/serenity';

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function mixHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (p: number, s: number) => (p >> s) & 255;
  const c = (s: number) => Math.round(lerp(ch(pa, s), ch(pb, s), t));
  return '#' + ((1 << 24) | (c(16) << 16) | (c(8) << 8) | c(0)).toString(16).slice(1);
}

const SUNRISE = 6.0;
const SUNSET = 18.4;
const MAX_ELEVATION_DEG = 62;

/**
 * Sun model for Nadergul (lat ≈ 17.3°N). East (+X) at sunrise, due South (+Z) at solar noon,
 * West (-X) at sunset. Dusk lighting eases in from 17.5 h and is fully "on" from 18:00 (spec).
 */
export function getSunState(sunHour: number): SunState {
  const h = Math.min(20, Math.max(6, sunHour));
  const dayT = (h - SUNRISE) / (SUNSET - SUNRISE); // 0..1 over daylight, >1 after sunset
  const az = Math.PI * Math.min(Math.max(dayT, -0.05), 1.12);
  const elevationDeg = Math.sin(Math.PI * dayT) * MAX_ELEVATION_DEG + (dayT > 1 ? -(h - SUNSET) * 6 : 0);
  // Keep the light just above the horizon for shading even when the sun has set (moon/sky fill).
  const lightElev = (Math.max(elevationDeg, 4) * Math.PI) / 180;
  const direction: [number, number, number] = [
    Math.cos(az) * Math.cos(lightElev),
    Math.sin(lightElev),
    Math.sin(az) * Math.cos(lightElev) * 0.85 + 0.15 * Math.cos(lightElev),
  ];
  const len = Math.hypot(...direction);
  direction[0] /= len; direction[1] /= len; direction[2] /= len;

  const duskFactor = Math.max(smoothstep(17.2, 19.2, h), 1 - smoothstep(6.0, 6.8, h)) ;
  const night = smoothstep(18.4, 19.6, h);
  const lowSun = 1 - smoothstep(4, 28, elevationDeg); // warmth near horizon

  const dayColor = '#FFF3E2';
  const goldColor = '#FFB067';
  const duskColor = '#7F8FC8';
  let color = mixHex(dayColor, goldColor, lowSun);
  color = mixHex(color, duskColor, night);

  const intensity = lerp(3.1, 1.6, lowSun) * (1 - night * 0.82);
  const hemiIntensity = lerp(0.85, 0.55, lowSun) * (1 - night * 0.55);
  const hemiSkyColor = mixHex(mixHex('#CFE3FF', '#FFD2A8', lowSun * 0.6), '#3B4A7A', night);
  const hemiGroundColor = mixHex('#6B5A44', '#1E1B22', night);

  const lightsFactor = smoothstep(17.5, 18.3, h);
  const lightsOn = h >= 18;

  return {
    direction,
    elevationDeg,
    azimuthRad: az,
    intensity,
    color,
    hemiSkyColor,
    hemiGroundColor,
    hemiIntensity,
    skyTurbidity: lerp(6, 10, lowSun),
    skyRayleigh: lerp(1.2, 3.2, lowSun) + night * 1.5,
    skyMieCoefficient: lerp(0.004, 0.009, lowSun),
    skyMieDirectionalG: 0.82,
    duskFactor,
    lightsOn,
    lightsFactor,
    exposure: lerp(1.0, 1.12, lowSun) + night * 0.18,
    fogColor: mixHex(mixHex('#DCE6EE', '#F1C9A0', lowSun * 0.7), '#26304F', night),
  };
}
