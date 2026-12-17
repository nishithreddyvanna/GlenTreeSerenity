import type { Vec2 } from '../types/serenity';

/**
 * The numbered red circles printed on the master plan image (plan_overlay.webp), in Base-world x/z.
 * The 2D plan shows these numbers as printed and paints each legend name beside its circle, so
 * every amenity is numbered once. Some legend numbers are printed in more than one park.
 * Found by locating the red discs in the image (centre and radius in metres) and reading each number.
 */
export interface PlanAmenityMark {
  /** legend code '01' to '23' */
  code: string;
  at: Vec2;
  /** printed circle radius (m) */
  r: number;
}

export const PLAN_AMENITY_MARKS: PlanAmenityMark[] = [
  { code: '05', at: [228.78, -119.23], r: 1.68 },
  { code: '11', at: [235.84, -114.35], r: 1.54 },
  { code: '10', at: [230.97, -111.86], r: 1.54 },
  { code: '09', at: [237.96, -108.16], r: 1.76 },
  { code: '08', at: [249.74, -104.90], r: 1.76 },
  { code: '23', at: [-74.35, -104.70], r: 1.68 },
  { code: '04', at: [-63.52, -104.75], r: 1.54 },
  { code: '08', at: [-143.37, -100.80], r: 1.54 },
  { code: '07', at: [226.82, -99.79], r: 1.68 },
  { code: '06', at: [241.25, -99.17], r: 1.68 },
  { code: '05', at: [261.36, -98.54], r: 1.76 },
  { code: '18', at: [-92.93, -94.95], r: 1.61 },
  { code: '02', at: [238.14, -89.45], r: 1.83 },
  { code: '22', at: [-123.06, -89.93], r: 1.83 },
  { code: '04', at: [272.24, -89.01], r: 1.76 },
  { code: '03', at: [266.49, -87.77], r: 1.90 },
  { code: '21', at: [-163.73, -84.93], r: 1.83 },
  { code: '01', at: [282.96, -40.08], r: 1.76 },
  { code: '10', at: [24.03, -24.50], r: 2.12 },
  { code: '13', at: [0.44, -12.84], r: 1.90 },
  { code: '20', at: [-286.24, -6.75], r: 2.49 },
  { code: '06', at: [13.15, 1.33], r: 1.98 },
  { code: '09', at: [0.33, 2.99], r: 1.83 },
  { code: '15', at: [22.42, 4.44], r: 1.83 },
  { code: '14', at: [11.13, 15.61], r: 2.05 },
  { code: '05', at: [-67.40, 24.35], r: 1.83 },
  { code: '16', at: [-70.44, 32.01], r: 1.68 },
  { code: '17', at: [-85.63, 38.46], r: 1.54 },
  { code: '18', at: [-83.91, 63.87], r: 1.61 },
  { code: '19', at: [-67.79, 68.55], r: 1.68 },
];
