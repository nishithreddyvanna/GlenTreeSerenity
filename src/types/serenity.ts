/**
 * Glentree Serenity — shared data & state contracts.
 *
 * WORLD COORDINATES (all scene + data code must follow these):
 *   1 unit = 1 meter · +X = East · -Z = North · +Y = Up · ground plane at y = 0.
 *   Origin ≈ the Sahavas central park. Site extent ≈ x ∈ [-330, 345], z ∈ [-190, 140].
 *
 * VILLA LOCAL SPACE (for archetype geometry):
 *   Plot centered at origin; frontage (plot width) along local X, plot depth along local Z;
 *   the FRONT of the villa (road side, car porch, entrance) faces local +Z.
 *   World transform = translate(positionXZ) · rotateY(rotationY).
 *   East-facing → rotationY = +π/2, West-facing → -π/2, North-facing → π.
 */

export type Vec2 = [number, number];

/** world XZ half-plane nx·x + nz·z + c ≥ 0 (unit normal) */
export interface HalfPlane {
  nx: number;
  nz: number;
  c: number;
}
export type Vec3 = [number, number, number];

// ---------------------------------------------------------------------------------------------
// Villas
// ---------------------------------------------------------------------------------------------
export type TypologyId = 'V200E' | 'V200W' | 'V267E' | 'V267W' | 'V300E' | 'V300W' | 'V_CORNER';
/** Plot archetype used for geometry & the "Plot Size" filter (corner plots are bucketed). */
export type SizeClass = 200 | 267 | 300;
export type Facing = 'East' | 'West' | 'North';
export type VillaStatus = 'available' | 'hold' | 'sold';
export type BhkCount = 3 | 4;
export type FloorKey = 'gf' | 'ff' | 'sf';

export interface FloorBreakdown {
  gf: number;
  ff: number;
  sf: number;
}

export interface VillaRecord {
  villaNumber: number;
  typologyId: TypologyId;
  sizeClass: SizeClass;
  plotSqYds: number;
  dimensionsFt: string;
  facing: Facing;
  bhk: BhkCount;
  bhkConfig: string;
  builtUpSft: number;
  floorBreakdown: FloorBreakdown;
  roadWidthFt: number;
  status: VillaStatus;
  /** plot center, meters */
  positionXZ: Vec2;
  /** radians; rotates villa-local +Z (front) to the facing direction */
  rotationY: number;
  /** [frontage along local X, depth along local Z], meters */
  footprintXZ: Vec2;
  blockId: string;
  isCorner: boolean;
  hasMaidRoom: boolean;
  /** set at load for a plot the compound wall cuts: the wall edges, keeping the site side (lib/plots.ts) */
  plotClip?: HalfPlane[];
}

export interface TypologyRecord {
  id: TypologyId;
  label: string;
  plotSqYds: number;
  sizeClass: SizeClass;
  dimensionsFt: string;
  facing: Facing;
  bhk: BhkCount;
  bhkConfig: string;
  floorBreakdown: FloorBreakdown;
  builtUpSft: number;
  unitCount: number;
  villaNumbers: number[];
  brochurePage: number | null;
}

export interface VillasFile {
  source: string;
  count: number;
  typologies: TypologyRecord[];
  villas: VillaRecord[];
}

// ---------------------------------------------------------------------------------------------
// Parks, amenities, clubhouses
// ---------------------------------------------------------------------------------------------
export type ParkId = 'sahavas' | 'veer-garden' | 'aranya' | 'ekaanth' | 'ananda-vana';

export interface ParkZone {
  id: ParkId;
  name: string;
  subtitle: string;
  centerXZ: Vec2;
  polygonXZ: Vec2[];
  amenityCodes: string[];
  description: string;
  areaSqFt: number;
  /** hex accent used for labels / list chips */
  accent: string;
}

export type AmenityCategory = 'entrance' | 'landscape' | 'social' | 'sports' | 'kids' | 'wellness' | 'water';

export interface AmenityRecord {
  /** master plan legend code '01'…'23' */
  code: string;
  name: string;
  parkId: ParkId | null;
  zoneLabel: string;
  category: AmenityCategory;
  positionXZ: Vec2;
  panoramaId?: string;
  panoramaUrl?: string;
}

export type ClubhouseId = 'club-serene' | 'veranda-pavilion';

export interface ClubhouseRecord {
  id: ClubhouseId;
  name: string;
  tagline: string;
  areaSft: number;
  floors: string;
  heightM: number;
  positionXZ: Vec2;
  /** local +Z = main facade / entrance */
  rotationY: number;
  /** [width along local X, depth along local Z] */
  footprintXZ: Vec2;
  pool?: { positionXZ: Vec2; sizeXZ: Vec2 };
  offerings: string[];
  panoramaId: string;
  panoramaUrl: string;
}

// ---------------------------------------------------------------------------------------------
// Roads & site context
// ---------------------------------------------------------------------------------------------
export type RoadKind = 'masterplan' | 'primary' | 'secondary';

export interface RoadRecord {
  id: string;
  name: string;
  label: string;
  widthFt: number;
  widthM: number;
  kind: RoadKind;
  /** centerline polyline, meters */
  points: Vec2[];
  medianWidthM?: number;
  /** public master-plan road (outside the gated community) */
  external?: boolean;
  labelAtXZ: Vec2;
  labelRotationY: number;
}

export interface CyclingTrackRecord {
  id: string;
  name: string;
  widthM: number;
  closed: boolean;
  points: Vec2[];
}

export interface RoadNetwork {
  roads: RoadRecord[];
  cyclingTrack: CyclingTrackRecord;
}

export interface FutureParcel {
  id: string;
  label: string;
  polygonXZ: Vec2[];
}

export interface SiteContext {
  description: string;
  originPlanPt: Vec2;
  metersPerPlanPoint: number;
  northAxis: '-Z';
  areaAcres: number;
  /** compound wall polygon (closed implicitly) */
  boundaryXZ: Vec2[];
  /** openings in the compound wall where roads cross it */
  wallGaps: { id: string; centerXZ: Vec2; widthM: number }[];
  futureDevelopment: FutureParcel[];
  lake: { name: string; centerXZ: Vec2; radiusXZ: Vec2; rotationY: number };
  entrance: {
    gateXZ: Vec2;
    gateRotationY: number;
    archXZ: Vec2;
    featureWallXZ: Vec2;
    /** local +Z of the wall = its signage face */
    featureWallRotationY: number;
    poolXZ: Vec2;
  };
  extentXZ: { min: Vec2; max: Vec2 };
}

// ---------------------------------------------------------------------------------------------
// Info content
// ---------------------------------------------------------------------------------------------
export type ConnectivityCategory =
  | 'Major Connectivity'
  | 'Employment & Growth Hubs'
  | 'Educational Institutions'
  | 'Hospitals & Healthcare'
  | 'Entertainment & Lifestyle'
  | 'Hotels & Hospitality';

export interface ConnectivityItem {
  name: string;
  category: ConnectivityCategory;
  driveMins: number;
}

export interface SpecificationItem {
  label?: string;
  text: string;
}

export interface SpecificationSection {
  id: string;
  title: string;
  items: SpecificationItem[];
}

export interface ProjectInfo {
  developer: string;
  llp: string;
  tagline: string;
  project: string;
  subtitle: string;
  location: string;
  acres: number;
  villas: number;
  greenSpacesSqFt: string;
  parks: number;
  clubhouseSqFt: string;
  amenities: string;
  certification: string;
  reraNo: string;
  hmdaPermitNo: string;
  architect: string;
  corporateAddress: string;
  siteAddress: string;
  email: string;
  phone: string;
  reraWebsite: string;
}

export interface SpecificationsData {
  project: ProjectInfo;
  highlights: string[];
  sections: SpecificationSection[];
}

export interface CameraPreset {
  id: string;
  name: string;
  description?: string;
  position: Vec3;
  target: Vec3;
}

export interface PanoramaHotspot {
  id: string;
  name: string;
  subtitle: string;
  positionXZ: Vec2;
  elevationM: number;
  /** expected local file, e.g. /panoramas/waterfall-entrance.jpg (.webp/.png also detected) */
  panoramaUrl: string;
  initialYawDeg?: number;
}

export interface RoomSpec {
  name: string;
  size: string;
}

export interface FloorPlanLibrary {
  note: string;
  /** keyed by SizeClass as string: '200' | '267' | '300' */
  plans: Record<string, Record<FloorKey, RoomSpec[]>>;
}

/** Everything loaded from /public/data at boot. */
export interface SerenityData {
  villas: VillaRecord[];
  typologies: TypologyRecord[];
  parks: ParkZone[];
  amenities: AmenityRecord[];
  clubhouses: ClubhouseRecord[];
  roads: RoadNetwork;
  site: SiteContext;
  connectivity: ConnectivityItem[];
  specifications: SpecificationsData;
  cameraPresets: CameraPreset[];
  panoramas: PanoramaHotspot[];
  floorplans: FloorPlanLibrary;
  /** villaNumber → record */
  villaByNumber: Map<number, VillaRecord>;
}

// ---------------------------------------------------------------------------------------------
// Settings & UI state
// ---------------------------------------------------------------------------------------------
export type QualityPreset = 'low' | 'medium' | 'high' | 'ultra';

export interface GraphicsSettings {
  qualityPreset: QualityPreset;
  /** device-pixel-ratio cap: 1 | 1.5 | 2 */
  dprMax: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  postProcessing: boolean;
  bloomEnabled: boolean;
  smaaEnabled: boolean;
  /** 6 … 20 (decimal hours) */
  sunHour: number;
  autoRotate: boolean;
  showFps: boolean;
}

export interface LayerVisibility {
  villas3D: boolean;
  plotBoundaries: boolean;
  statusOverlay: boolean;
  villaNumbers: boolean;
  parkLabels: boolean;
  amenityPins: boolean;
  roadLabels: boolean;
  cyclingTrack: boolean;
  trees: boolean;
  futureDevelopment: boolean;
}

export type ViewMode = 'aerial' | 'streetWalk';
export type MapViewMode = '2d' | '3d';
export type SidebarTab = 'villas' | 'places' | 'layers';
export type ModalId = 'connectivity' | 'specifications' | 'settings' | 'about';

/** Empty arrays mean "no constraint". */
export interface VillaFilters {
  sizeClasses: SizeClass[];
  bhk: BhkCount[];
  facing: Facing[];
  status: VillaStatus[];
  /** free text: villa number(s), e.g. "15" or "120-130" */
  search: string;
}

/** Where to stand when visiting a villa at eye level. */
export type VillaSpot = 'street' | 'g' | 'f1' | 'f2' | 'balcony' | 'terrace' | 'roof';

/** A camera move for CameraRig (watch `nonce`). Aerial moves are executed by the satellite map. */
export type CameraRequest = { nonce: number } & (
  | {
      kind: 'shot';
      position: Vec3;
      target: Vec3;
      /** seconds; 0 = jump */
      duration: number;
    }
  /** three-quarter view of the villa front (`front`) or a pan that keeps it in view (`keep`) */
  | { kind: 'villa'; villaNumber: number; how: 'front' | 'keep' }
  /** framing a point of interest from `distance` metres */
  | { kind: 'point'; xz: Vec2; distance: number }
  /** the whole project (Recenter) */
  | { kind: 'home' }
  /** eye level at / inside a villa */
  | { kind: 'enter'; villaNumber: number; spot: VillaSpot }
  /** eye level at a ground point, looking along `dir` */
  | { kind: 'eye'; xz: Vec2; dir: Vec2 }
);

export interface PerfStats {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
}

export interface SunState {
  /** unit vector pointing from the scene toward the sun */
  direction: Vec3;
  elevationDeg: number;
  azimuthRad: number;
  /** directional light intensity */
  intensity: number;
  /** hex color of sunlight */
  color: string;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  skyTurbidity: number;
  skyRayleigh: number;
  skyMieCoefficient: number;
  skyMieDirectionalG: number;
  /** 0 = full day … 1 = full dusk/night (smooth) */
  duskFactor: number;
  /** architectural lighting on (sunHour >= 18 per spec, eased in from 17.5) */
  lightsOn: boolean;
  /** 0…1 intensity multiplier for emissive architectural lights */
  lightsFactor: number;
  exposure: number;
  fogColor: string;
}
