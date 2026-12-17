# /public/models — optional GLB overrides

The tour renders fully procedural architecture out of the box. Drop a `.glb` (Draco-compressed is fine)
here with one of these exact names and it replaces the procedural version on the next reload:

| File name                      | Replaces                                   | Notes |
| ------------------------------ | ------------------------------------------ | ----- |
| `villa_200.glb`                | 200 Sq. Yds. villa archetype (instanced)   | Origin at plot centre, front (road side) facing **+Z**, 1 unit = 1 m, plot 10.5 m × 16.0 m |
| `villa_267.glb`                | 267 Sq. Yds. villa archetype (instanced)   | plot 12.2 m × 18.3 m |
| `villa_300.glb`                | 300 Sq. Yds. villa archetype (instanced)   | plot 13.7 m × 18.3 m |
| `club_serene.glb`              | Club Serene clubhouse                      | Main facade facing **+Z** |
| `veranda_pavilion.glb`         | Veranda Pavilion                           | Main facade facing **+Z** |
| `entrance_feature_wall.glb`    | Waterfall feature wall                     | Signage face toward **+Z** |

Draco decoders are served locally from `/public/draco/`, Basis/KTX2 transcoders from `/public/basis/`.
Villa GLBs are instanced across all 184 plots, so keep them lean (≤ 8 materials, ≤ 60k triangles).
