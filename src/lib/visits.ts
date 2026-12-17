import { useTourStore } from '../store/useTourStore';
import { mapView } from './mapView';
import { bearingDir } from './mapGeo';
import type { AmenityRecord, ClubhouseRecord, PanoramaHotspot, Vec2, VillaRecord } from '../types/serenity';

/**
 * Eye-level visits to places in the 3D model — these replace the former 360° panoramas: the
 * visitor is flown down to 1.6 m and stands at the place, looking at the actual 3D structure.
 */

function inRect(x: number, z: number, c: Vec2, rot: number, size: Vec2, grow = 0) {
  const dx = x - c[0];
  const dz = z - c[1];
  const lx = dx * Math.cos(rot) - dz * Math.sin(rot);
  const lz = dx * Math.sin(rot) + dz * Math.cos(rot);
  return Math.abs(lx) <= size[0] / 2 + grow && Math.abs(lz) <= size[1] / 2 + grow;
}

/** Camera's horizontal heading on the map, as a world direction. */
function viewDir(): Vec2 {
  const m = mapView.map;
  return bearingDir(m ? m.getBearing() : 0);
}

/** Stand on the forecourt in front of a clubhouse's entrance, facing it. */
export function visitClub(club: ClubhouseRecord) {
  const r = club.rotationY;
  const front: Vec2 = [Math.sin(r), Math.cos(r)];
  const back = club.footprintXZ[1] / 2 + 16;
  const eye: Vec2 = [club.positionXZ[0] + front[0] * back, club.positionXZ[1] + front[1] * back];
  useTourStore.getState().eyeAt(eye, [-front[0], -front[1]]);
}

/** Stand a few metres from an amenity, facing it along the current view direction. */
export function visitAmenity(a: AmenityRecord) {
  const [dx, dz] = viewDir();
  const eye: Vec2 = [a.positionXZ[0] - dx * 9, a.positionXZ[1] - dz * 9];
  useTourStore.getState().eyeAt(eye, [dx, dz]);
}

/** Former 360° hotspot → eye-level visit (club entrance, villa ground floor or the spot itself). */
export function visitSpot(p: PanoramaHotspot, clubs: ClubhouseRecord[], villas: VillaRecord[]) {
  const [x, z] = p.positionXZ;
  const club = clubs.find((c) => c.panoramaId === p.id || inRect(x, z, c.positionXZ, c.rotationY, c.footprintXZ, 2));
  if (club) return visitClub(club);
  const villa = villas.find((v) => inRect(x, z, v.positionXZ, v.rotationY, v.footprintXZ));
  const st = useTourStore.getState();
  if (villa) {
    st.selectVilla(villa.villaNumber, { fly: false });
    st.enterVilla(villa.villaNumber, 'g');
    return;
  }
  const h = ((p.initialYawDeg ?? 0) * Math.PI) / 180; // 0 = North (−Z), clockwise
  st.eyeAt([x, z], [Math.sin(h), -Math.cos(h)]);
}
