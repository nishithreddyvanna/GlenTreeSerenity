import type { SerenityData, Vec2 } from '../../types/serenity';
import { headingFromForward } from '../../lib/camera';

/** Eye height for the street-walk camera (meters). */
export const WALK_EYE_HEIGHT = 1.7;

export type WalkPointId = 'entrance-boulevard' | 'waterfall-entrance' | 'club-serene-plaza' | 'avenue-300' | 'sahavas-park';

export interface WalkPoint {
  id: WalkPointId;
  name: string;
  /** walker position on the ground, meters */
  position: Vec2;
  /** compass heading in degrees (0 = North / -Z, 90 = East / +X) */
  headingDeg: number;
}

const headingTowards = (from: Vec2, to: Vec2) => headingFromForward(to[0] - from[0], to[1] - from[1]);

/** Named street-walk start points, derived from the master plan data. */
export function resolveWalkPoints(data: SerenityData): WalkPoint[] {
  const { site, clubhouses, parks, amenities, roads } = data;
  const gate = site.entrance.gateXZ;
  const spine = roads.roads.find((r) => r.id === 'spine-east');
  const spineZ = spine ? spine.points[0][1] + (spine.points[1][1] - spine.points[0][1]) * 0.03 : gate[1];

  const wall = site.entrance.featureWallXZ;
  const wr = site.entrance.featureWallRotationY;
  const wallNormal: Vec2 = [Math.sin(wr), Math.cos(wr)];
  const wallView: Vec2 = [wall[0] + wallNormal[0] * 11, wall[1] + wallNormal[1] * 11];

  const club = clubhouses.find((c) => c.id === 'club-serene') ?? clubhouses[0];
  const clubFront: Vec2 = [Math.sin(club.rotationY), Math.cos(club.rotationY)];
  const clubDepth = club.footprintXZ[1];
  const plaza: Vec2 = [
    club.positionXZ[0] + clubFront[0] * (clubDepth / 2 + 6) - 12,
    club.positionXZ[1] + clubFront[1] * (clubDepth / 2 + 6),
  ];

  const avenue = roads.roads.find((r) => r.id === 'c-30-b');
  const avenueX = avenue ? avenue.points[0][0] : -12;
  const avenueEnd = avenue ? Math.max(avenue.points[0][1], avenue.points[1][1]) : 100;

  const sahavas = parks.find((p) => p.id === 'sahavas');
  const amph = amenities.find((a) => a.code === '13');
  const sahavasCenter: Vec2 = sahavas?.centerXZ ?? [13, -5];
  const sahavasStand: Vec2 = [sahavasCenter[0] + 4, sahavasCenter[1] + 14];

  return [
    {
      id: 'entrance-boulevard',
      name: 'Entrance Boulevard',
      position: [gate[0] - 14, spineZ + 2.2],
      headingDeg: 270,
    },
    {
      id: 'waterfall-entrance',
      name: 'Waterfall Entrance',
      position: wallView,
      headingDeg: headingTowards(wallView, wall),
    },
    {
      id: 'club-serene-plaza',
      name: 'Club Serene Plaza',
      position: plaza,
      headingDeg: headingTowards(plaza, club.positionXZ),
    },
    {
      id: 'avenue-300',
      name: '300 Sq.Yd. Avenue',
      position: [avenueX + 1.4, avenueEnd - 8],
      headingDeg: 0,
    },
    {
      id: 'sahavas-park',
      name: 'Sahavas Park',
      position: sahavasStand,
      headingDeg: headingTowards(sahavasStand, amph?.positionXZ ?? sahavasCenter),
    },
  ];
}

// ---------------------------------------------------------------------------------------------
// Tiny module-level event bus: WalkModeHud → CameraRig teleports (keeps the shared store untouched)
// ---------------------------------------------------------------------------------------------
type TeleportListener = (id: WalkPointId) => void;
const teleportListeners = new Set<TeleportListener>();

export const walkEvents = {
  teleport(id: WalkPointId) {
    teleportListeners.forEach((fn) => fn(id));
  },
  onTeleport(fn: TeleportListener): () => void {
    teleportListeners.add(fn);
    return () => {
      teleportListeners.delete(fn);
    };
  },
};
