/**
 * Deterministic 20,000m x 20,000m Open-World Analytical Terrain & Biome Field
 * Coordinate Convention (Three.js Right-Handed World):
 *   -X = West, +X = East, -Z = North, +Z = South, +Y = Elevation (meters)
 *   Asymmetric Bounds: X in [-10000, +10000], Z in [-12500, +7500] (400 km^2)
 *   Geographical Center: (0, -2500)
 *   Central 10x10 km Core (Test Town, Coastal City, Airport, River/Lakes) preserved identically.
 */

export interface WorldBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const WORLD_AREA_BOUNDS: WorldBounds = {
  minX: -10000,
  maxX: 10000,
  minZ: -12500,
  maxZ: 7500,
};

export const PLAYABLE_WORLD_BOUNDS: WorldBounds = {
  minX: -9920,
  maxX: 9920,
  minZ: -12420,
  maxZ: 7420,
};

export const OCEAN_LEVEL = -0.65;

export interface BiomeWeights {
  grass: number;
  forestFloor: number;
  ruralSoil: number;
  beachSand: number;
  drySand: number;
  rockCliff: number;
  wetlandMud: number;
  alpineStone: number;
}

export interface TerrainSample {
  height: number;
  coastDist: number;
  riverDist: number;
  lakeDepth: number;
  wetlandMask: number;
  aridMask: number;
  forestMask: number;
  mountainMask: number;
  islandMask: number;
  cityPadMask: number;
  airportPadMask: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

// Fast deterministic 2D integer-lattice hash -> [0, 1]
function hash2(ix: number, iz: number): number {
  let n = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177) | 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz) * 2 - 1;
}

function fbm(x: number, z: number, octaves: number, lacunarity = 2.04, gain = 0.5): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(x * freq, z * freq);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return norm > 0 ? sum / norm : 0;
}

function ridgedFbm(x: number, z: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(valueNoise2D(x * freq, z * freq));
    sum += amp * (n * n);
    norm += amp;
    amp *= 0.48;
    freq *= 2.12;
  }
  return norm > 0 ? sum / norm : 0;
}

function rectMask(
  x: number,
  z: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  feather: number
): number {
  const dx = Math.max(minX - x, 0, x - maxX);
  const dz = Math.max(minZ - z, 0, z - maxZ);
  const dist = Math.hypot(dx, dz);
  return 1 - smootherstep(0, feather, dist);
}

function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): { dist: number; t: number } {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  const t = lenSq > 1e-6 ? clamp((wx * vx + wz * vz) / lenSq, 0, 1) : 0;
  const cx = ax + vx * t;
  const cz = az + vz * t;
  return { dist: Math.hypot(px - cx, pz - cz), t };
}

// Major river polyline flowing monotonically downhill from NW lakes -> Waterfall -> Forest Lake -> Central plains -> Wetlands Delta -> Bay
export const RIVER_POINTS: ReadonlyArray<[number, number, number]> = [
  [-2650, -3400, 42.0], // 0: Upper NW Lake outlet
  [-2500, -2800, 31.0], // 1: Waterfall escarpment approach
  [-2350, -2450, 21.0], // 2: Waterfall plunge valley
  [-2150, -1850, 18.5], // 3: Forest Lake
  [-1550, -1620, 14.0], // 4: Western foothills river
  [-850, -1450, 9.6],   // 5: Mid-west plains
  [-150, -1400, 6.2],   // 6: Central corridor north of Test Town
  [480, -1080, 3.0],    // 7: East bend
  [550, -600, 0.8],     // 8: Wetlands north entry
  [720, -220, -0.45],   // 9: Central Wetlands & Delta channel
  [840, 140, -0.65],    // 10: Central Delta Bay outlet (matches OCEAN_LEVEL)
];

export const UPPER_LAKE_DEF = {
  cx: -2650,
  cz: -3400,
  xScale: 0.85,
  zScale: 1.0,
  waterY: 42.0,
  floorY: 36.2,
  innerRadius: 190,
  outerRadius: 340,
} as const;

export const FOREST_LAKE_DEF = {
  cx: -2150,
  cz: -1850,
  xScale: 0.78,
  zScale: 1.08,
  waterY: 18.5,
  floorY: 12.2,
  innerRadius: 230,
  outerRadius: 410,
} as const;

export const WATERFALL_DEF = {
  // Segment 1 -> 2 coordinates: (-2500, -2800) -> (-2350, -2450)
  crestT: 0.36,
  baseT: 0.48,
  crestX: lerp(-2500, -2350, 0.36), // -2446
  crestZ: lerp(-2800, -2450, 0.36), // -2674
  crestWaterY: 30.2,
  plungeX: lerp(-2500, -2350, 0.54), // -2419
  plungeZ: lerp(-2800, -2450, 0.54), // -2611
  plungeWaterY: 21.2,
  plungeFloorY: 14.8,
  plungeRadius: 68,
} as const;

export interface RiverCorridorSample {
  dist: number;
  bedTargetY: number;
  riverHalfWidth: number;
  segIndex: number;
  segT: number;
  dirX: number;
  dirZ: number;
}

export function getRiverHalfWidthAtZ(z: number): number {
  return lerp(50, 114, smoothstep(-3400, 140, z));
}

function computeSegmentWaterY(segIndex: number, segT: number): number {
  const ay = RIVER_POINTS[segIndex][2];
  const by = RIVER_POINTS[segIndex + 1][2];

  // Segment 0: Keep Upper Lake water flat at 42.0 out to outlet rim, then ramp smoothly to 31.0
  if (segIndex === 0) {
    const outT = smoothstep(0.32, 1.0, segT);
    return lerp(ay, by, outT);
  }

  // Segment 1: Approach crest at 30.2, crisp waterfall drop to plunge pool at 21.2, then ease to 21.0
  if (segIndex === 1) {
    if (segT <= WATERFALL_DEF.crestT) {
      return lerp(ay, WATERFALL_DEF.crestWaterY, segT / WATERFALL_DEF.crestT);
    }
    if (segT < WATERFALL_DEF.baseT) {
      const dropT = smootherstep(WATERFALL_DEF.crestT, WATERFALL_DEF.baseT, segT);
      return lerp(WATERFALL_DEF.crestWaterY, WATERFALL_DEF.plungeWaterY, dropT);
    }
    return lerp(
      WATERFALL_DEF.plungeWaterY,
      by,
      (segT - WATERFALL_DEF.baseT) / (1 - WATERFALL_DEF.baseT)
    );
  }

  // Segment 2: Flow out of plunge valley smoothly into constant 18.5m Forest Lake level
  if (segIndex === 2) {
    const inT = smoothstep(0.0, 0.55, segT);
    return lerp(ay, by, inT);
  }

  // Segment 3: Hold constant 18.5m across Forest Lake, then ramp out at outlet
  if (segIndex === 3) {
    const outT = smoothstep(0.34, 1.0, segT);
    return lerp(ay, by, outT);
  }

  // Segment 9: Meet OCEAN_LEVEL (-0.65m) cleanly before bay mouth so zero height seam exists
  if (segIndex === 9) {
    const deltaT = smoothstep(0.0, 0.42, segT);
    return lerp(ay, by, deltaT);
  }

  return lerp(ay, by, segT);
}

export function evaluateRiverCorridor(x: number, z: number): RiverCorridorSample {
  let minDist = 1e9;
  let bestTargetY = 0;
  let bestSegIndex = 0;
  let bestSegT = 0;
  let bestDirX = 0;
  let bestDirZ = 1;

  for (let i = 0; i < RIVER_POINTS.length - 1; i++) {
    const [ax, az] = RIVER_POINTS[i];
    const [bx, bz] = RIVER_POINTS[i + 1];
    const seg = distToSegment(x, z, ax, az, bx, bz);
    if (seg.dist < minDist) {
      minDist = seg.dist;
      bestSegIndex = i;
      bestSegT = seg.t;
      bestTargetY = computeSegmentWaterY(i, seg.t);
      const len = Math.hypot(bx - ax, bz - az) || 1;
      bestDirX = (bx - ax) / len;
      bestDirZ = (bz - az) / len;
    }
  }

  return {
    dist: minDist,
    bedTargetY: bestTargetY,
    riverHalfWidth: getRiverHalfWidthAtZ(z),
    segIndex: bestSegIndex,
    segT: bestSegT,
    dirX: bestDirX,
    dirZ: bestDirZ,
  };
}

/**
 * Evaluates Southern Mainland Coastline Z position for a given X.
 * North of CoastZ is mainland; South of CoastZ transitions to Southern Bay & Ocean.
 */
function getMainlandCoastZ(x: number): number {
  // Base sweeping bay & headland curve yielding ~73-75% land / ~25-27% ocean inside [-5000..+5000] x [-7500..+2500]
  const westCoast = -880 + smoothstep(-5000, -1800, x) * 180;
  // Smooth coastal wave indentations
  const organicWave =
    Math.sin(x * 0.0014 + 0.6) * 145 +
    Math.sin(x * 0.0038 - 1.1) * 58;

  let coastZ = westCoast + organicWave;

  // Test Town Peninsula at (0, 0): pin coastline right behind South Harbor Seawall (z = +113)
  const testTownPeninsula = smoothstep(540, 160, Math.abs(x));
  coastZ = lerp(coastZ, 113.5, testTownPeninsula);

  // Central River Bay / Estuary indentation between Test Town (0,0) and New City (+1400..+4350)
  const deltaBayMask = smoothstep(760, 180, Math.abs(x - 840));
  coastZ = lerp(coastZ, -340, deltaBayMask);

  // New Large Coastal City Waterfront projection (+1400..+4350) extending South to ~+420m
  const newCityCoastMask =
    smoothstep(1050, 1650, x) * (1 - smoothstep(4250, 4850, x));
  const cityWave = Math.sin(x * 0.0022) * 55;
  coastZ = lerp(coastZ, 420 + cityWave, newCityCoastMask);

  return coastZ;
}

interface IslandDef {
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  rot: number;
  peakHeight: number;
  hasFlatDock?: boolean;
}

const ISLANDS: ReadonlyArray<IslandDef> = [
  // 1. Major Resort & Harbor Island (~1.8 km south of bay)
  { cx: -500, cz: 1850, rx: 710, rz: 420, rot: -0.18, peakHeight: 76 },
  // 2. Bridge-Connected City Waterfront Island (~350m channel off New City)
  { cx: 2600, cz: 1250, rx: 430, rz: 245, rot: 0.14, peakHeight: 26 },
  // 3. Eastern Industrial / Port Outpost Island
  { cx: 4150, cz: 1750, rx: 380, rz: 260, rot: -0.32, peakHeight: 42, hasFlatDock: true },
  // 4. Southwest Forest Sanctuary Island
  { cx: -2700, cz: 1500, rx: 350, rz: 235, rot: 0.28, peakHeight: 50 },
  // 5a. Far SW Coral Cay / Sea Stack
  { cx: -4100, cz: 2050, rx: 175, rz: 135, rot: 0.45, peakHeight: 22 },
  // 5b. South-Central Sunken Reef Islet
  { cx: 1150, cz: 2150, rx: 155, rz: 115, rot: -0.25, peakHeight: 14 },
  // 6. Outer Archipelago Expansion (20x20 km Ring)
  { cx: -1200, cz: 5100, rx: 820, rz: 480, rot: 0.22, peakHeight: 68 },
  { cx: 3900, cz: 4800, rx: 560, rz: 360, rot: -0.35, peakHeight: 46 },
  { cx: -5800, cz: 3900, rx: 640, rz: 420, rot: 0.18, peakHeight: 92 },
  { cx: -7600, cz: -2100, rx: 780, rz: 620, rot: -0.24, peakHeight: 118 },
  { cx: 7400, cz: -1400, rx: 720, rz: 540, rot: 0.31, peakHeight: 84, hasFlatDock: true },
  { cx: 6600, cz: 4600, rx: 460, rz: 310, rot: -0.15, peakHeight: 34 },
  { cx: 1200, cz: -11500, rx: 1400, rz: 580, rot: 0.08, peakHeight: 165 },
];

export function sampleTerrain(x: number, z: number): TerrainSample {
  // Domain warp for natural non-linear organic boundaries (disabled over Test Town & Airport)
  const testTownGuard = rectMask(x, z, -170, 170, -170, 170, 140);
  const airportPadMask = rectMask(x, z, 1850, 4250, -2950, -2050, 260);
  const warpGuard = 1 - Math.max(testTownGuard, airportPadMask);

  const warpX = fbm(x * 0.00045 + 11.3, z * 0.00045 - 5.1, 3) * 185 * warpGuard;
  const warpZ = fbm(x * 0.00045 - 7.7, z * 0.00045 + 19.4, 3) * 185 * warpGuard;
  const wx = x + warpX;
  const wz = z + warpZ;

  // 1. Coastline & Ocean Floor / Mainland Shelf
  const coastZ = getMainlandCoastZ(x + warpX * 0.45);
  const coastDist = coastZ - z; // > 0 inland, < 0 offshore ocean

  let mainlandMask = smoothstep(-260, 140, coastDist);
  // Preserve central mainland identically inside |x| <= 4900, then taper E/W & far N into open barrier ocean
  const eastWestMainlandMask =
    smoothstep(-6300, -4950, x) * (1 - smoothstep(4950, 6300, x));
  const northSeaFade = smoothstep(-11500, -10100, z);
  mainlandMask *= eastWestMainlandMask * northSeaFade;

  // Ocean seabed slopes down from -0.65 shore to -22m nearshore and -29m outer pelagic trenches
  const oceanDetail = fbm(x * 0.0022, z * 0.0022, 2) * 1.4;
  const coralRidge =
    (ridgedFbm(x * 0.0038 + 4.1, z * 0.0038 - 2.3, 2) - 0.35) *
    2.8 *
    smoothstep(-140, -780, coastDist);
  const outerDeepDrop =
    Math.max(
      smoothstep(-1100, -4200, coastDist),
      smoothstep(4950, 7400, Math.abs(x)),
      smoothstep(-10100, -11800, z)
    ) * 7.2;
  const seabedHeight =
    -0.65 -
    smoothstep(45, -1100, coastDist) * 20.5 -
    outerDeepDrop +
    (oceanDetail + coralRidge) * smoothstep(20, -200, coastDist);

  // 2. Mainland Base Rolling Plains (Central farmland & rural countryside)
  const plainsUndulation =
    6.5 +
    fbm(wx * 0.00055, wz * 0.00055, 4) * 14.0 +
    fbm(wx * 0.0022, wz * 0.0022, 3) * 3.2;

  // Coastal beach slope rising smoothly from -0.65m at shore up to mainland elevation
  const coastalRamp = smoothstep(-35, 220, coastDist);
  let landHeight = lerp(-0.65, Math.max(2.2, plainsUndulation), coastalRamp);

  // 3. Northern Mountain Range (extending seamlessly to Z = -10,400, up to ~440m)
  const mountainMask = smoothstep(-3950, -4750, wz);
  if (mountainMask > 0.001) {
    const foothill = ridgedFbm(wx * 0.0008 + 2.1, wz * 0.0008 - 1.3, 4) * 125;
    const alpineCoreMask = smoothstep(-4650, -6100, wz);
    const highPeaks =
      Math.pow(ridgedFbm(wx * 0.00052 - 4.4, wz * 0.00052 + 8.9, 5), 1.35) * 365;
    const rockyCrags = fbm(wx * 0.0035, wz * 0.0035, 3) * 16;

    let mountainAdd = foothill * mountainMask + highPeaks * alpineCoreMask + rockyCrags * mountainMask;

    // Carve two natural North-South mountain valley passes (future highway & tunnel corridors)
    const westPass = smoothstep(480, 90, Math.abs(x + 350 + Math.sin(z * 0.0012) * 140));
    const eastPass = smoothstep(460, 90, Math.abs(x - 1700 - Math.sin(z * 0.001) * 120));
    const passCarve = Math.max(westPass, eastPass) * smoothstep(-4300, -5200, z);
    mountainAdd *= 1 - passCarve * 0.62;

    // Preserved gentle northern ridge uplift between -6900..-7500, fading smoothly into northern sea
    const northRim = smoothstep(-6900, -7500, z) * 55 * northSeaFade;
    landHeight += mountainAdd + northRim;
  }

  // 4. Western Forest Uplands (X in [-5000, -1500], Z in [-4300, -200])
  const forestMask =
    (1 - smoothstep(-1950, -1200, wx)) *
    smoothstep(-4600, -4000, wz) *
    (1 - smoothstep(-350, 80, coastDist < 120 ? -200 : wz));
  if (forestMask > 0.001) {
    const forestHills =
      18 +
      fbm(wx * 0.0011 - 3.2, wz * 0.0011 + 6.4, 4) * 44 +
      fbm(wx * 0.0038, wz * 0.0038, 2) * 6;
    landHeight = lerp(landHeight, Math.max(landHeight, forestHills), forestMask * 0.78);
  }

  // 5. Eastern Dry & Rocky Mesas (X in [+1550, +5000], Z in [-4300, -2150])
  const aridMask =
    smoothstep(1350, 2050, wx) *
    smoothstep(-4550, -3950, wz) *
    (1 - smoothstep(-2350, -1750, wz));
  if (aridMask > 0.001) {
    const rawMesa = ridgedFbm(wx * 0.00095 + 9.2, wz * 0.00095 - 3.7, 4);
    // Terraced sandstone mesa steps
    const steppedMesa = Math.floor(rawMesa * 5) / 5 * 0.35 + rawMesa * 0.65;
    const aridElev = 24 + steppedMesa * 108 + fbm(wx * 0.0045, wz * 0.0045, 2) * 6;
    // Keep Airport Plateau clear of arid mesas
    const aridActive = aridMask * (1 - airportPadMask);
    landHeight = lerp(landHeight, Math.max(landHeight, aridElev), aridActive * 0.88);
  }

  // 6. Airport & Runway Flat Plateau (+1850..+4250, -2950..-2050 -> flat +14.0m)
  if (airportPadMask > 0.001) {
    const airportTarget = 14.0;
    const flatCore = rectMask(x, z, 1980, 4120, -2860, -2140, 220);
    landHeight = lerp(landHeight, airportTarget, Math.max(flatCore, airportPadMask * 0.85));
  }

  // 7. New Large Modern Coastal City Basin (+1400..+4350, -1950..+650)
  const cityPadMask = rectMask(x, z, 1420, 4320, -1920, 620, 320) * coastalRamp;
  if (cityPadMask > 0.001) {
    // Gentle drainage gradient from +2.5m near South waterfront up to +10.5m North inland
    const northSlopeT = smoothstep(560, -1850, z);
    const cityGrade = lerp(2.5, 10.5, northSlopeT);
    landHeight = lerp(landHeight, cityGrade, cityPadMask * 0.94);

    // Seaport Dock Apron (+1.5m) at SE corner (+3550..+4380, +60..+240)
    const seaportDock = rectMask(x, z, 3550, 4380, 60, 240, 60);
    landHeight = lerp(landHeight, 1.5, seaportDock * 0.9);
  }

  // 8. River Valley Carving, Lakes, Waterfall Plunge Pool & Wetlands Delta (Phase 01B Hydrography)
  const river = evaluateRiverCorridor(x, z);
  const riverHalfWidth = river.riverHalfWidth;
  const riverBankMask = 1 - smootherstep(riverHalfWidth * 0.45, riverHalfWidth * 1.9, river.dist);
  const riverCoreMask = 1 - smootherstep(riverHalfWidth * 0.4, riverHalfWidth * 1.15, river.dist);

  // Subtle levee containment on low inland plains so river surface never hovers above low side terrain
  if (z < -420 && river.dist > riverHalfWidth * 0.88 && river.dist < riverHalfWidth * 2.45 && coastDist > 120) {
    const rimBlend =
      smoothstep(riverHalfWidth * 0.88, riverHalfWidth * 1.22, river.dist) *
      (1 - smoothstep(riverHalfWidth * 1.7, riverHalfWidth * 2.45, river.dist));
    landHeight = Math.max(landHeight, river.bedTargetY + 1.65 * rimBlend);
  }

  if (riverBankMask > 0.001 && coastDist > -40) {
    // Waterfall escarpment ledge & plunge pool depression around seg 1 (t ~ 0.36..0.58)
    let bedFloor = river.bedTargetY - 3.2;
    if (river.segIndex === 1 && river.segT > 0.31 && river.segT < 0.65) {
      if (river.segT < 0.42) {
        const dropCliff = smootherstep(0.35, 0.41, river.segT);
        bedFloor = lerp(27.0, WATERFALL_DEF.plungeFloorY, dropCliff);
      } else {
        bedFloor = lerp(WATERFALL_DEF.plungeFloorY, river.bedTargetY - 3.2, smoothstep(0.54, 0.65, river.segT));
      }
    }
    const targetBed = z < -420 ? bedFloor : Math.min(landHeight, bedFloor);
    landHeight = lerp(landHeight, targetBed, riverBankMask);
  }

  // Sculpt Waterfall Plunge Pool basin strictly downstream of escarpment crest (~6.4m deep pool)
  const plungeDist = Math.hypot(x - WATERFALL_DEF.plungeX, z - WATERFALL_DEF.plungeZ);
  const downstreamOfCrest = smoothstep(-2656, -2626, z);
  const plungePoolMask =
    (1 - smootherstep(WATERFALL_DEF.plungeRadius * 0.45, WATERFALL_DEF.plungeRadius * 1.05, plungeDist)) *
    downstreamOfCrest;
  if (plungePoolMask > 0.001) {
    landHeight = lerp(landHeight, WATERFALL_DEF.plungeFloorY, plungePoolMask * 0.94);
  }

  // Upper NW Lake (+42m water target -> floor +36.2m) & Forest Lake (+18.5m target -> floor +12.2m)
  const upperLakeDist = Math.hypot(
    (x - UPPER_LAKE_DEF.cx) * UPPER_LAKE_DEF.xScale,
    z - UPPER_LAKE_DEF.cz
  );
  const forestLakeDist = Math.hypot(
    (x - FOREST_LAKE_DEF.cx) * FOREST_LAKE_DEF.xScale,
    (z - FOREST_LAKE_DEF.cz) * FOREST_LAKE_DEF.zScale
  );
  const upperLakeMask = 1 - smootherstep(UPPER_LAKE_DEF.innerRadius, UPPER_LAKE_DEF.outerRadius, upperLakeDist);
  const forestLakeMask = 1 - smootherstep(FOREST_LAKE_DEF.innerRadius, FOREST_LAKE_DEF.outerRadius, forestLakeDist);
  const lakeDepth = Math.max(upperLakeMask, forestLakeMask);

  // Natural shoreline rim containment around lakes (except along carved river inlet/outlet)
  const outsideRiverMouth = smoothstep(riverHalfWidth * 0.72, riverHalfWidth * 1.25, river.dist);
  if (upperLakeDist > 260 && upperLakeDist < 430) {
    const upperRim =
      smoothstep(260, 325, upperLakeDist) * (1 - smoothstep(370, 430, upperLakeDist)) * outsideRiverMouth;
    landHeight = Math.max(landHeight, UPPER_LAKE_DEF.waterY + 1.35 * upperRim);
  }
  if (forestLakeDist > 315 && forestLakeDist < 480) {
    const forestRim =
      smoothstep(315, 375, forestLakeDist) * (1 - smoothstep(420, 480, forestLakeDist)) * outsideRiverMouth;
    landHeight = Math.max(landHeight, FOREST_LAKE_DEF.waterY + 1.25 * forestRim);
  }

  if (upperLakeMask > 0.001) {
    landHeight = lerp(landHeight, UPPER_LAKE_DEF.floorY, upperLakeMask);
  }
  if (forestLakeMask > 0.001) {
    landHeight = lerp(landHeight, FOREST_LAKE_DEF.floorY, forestLakeMask);
  }

  // Central Wetlands & River Delta (+250..+1350, -550..+250) — keep main river channel carved through delta
  const wetlandMask = rectMask(x, z, 320, 1280, -480, 180, 260) * smoothstep(-80, 240, coastDist);
  if (wetlandMask > 0.001) {
    const marshMicro = fbm(x * 0.012, z * 0.012, 2) * 0.85;
    const channelKeep = riverCoreMask * 0.92;
    landHeight = lerp(landHeight, 0.15 + marshMicro, wetlandMask * 0.85 * (1 - channelKeep));
  }

  // Blend Mainland & Seabed along Coastline
  let height = lerp(seabedHeight, landHeight, mainlandMask);

  // Carve Southeast Seaport Deep-Water Harbor Cutout (-8.5m) after coastline blend so port stays deep & crisp
  const seaportDeep = rectMask(x, z, 3720, 4340, 260, 560, 70);
  if (seaportDeep > 0.001) {
    height = lerp(height, -8.5, seaportDeep);
  }

  // 9. Offshore Islands in Southern Ocean (coastDist < 0)
  let islandMask = 0;
  for (let i = 0; i < ISLANDS.length; i++) {
    const isl = ISLANDS[i];
    const dx = x - isl.cx;
    const dz = z - isl.cz;
    const cos = Math.cos(isl.rot);
    const sin = Math.sin(isl.rot);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const normDist = Math.hypot(lx / isl.rx, lz / isl.rz);
    if (normDist < 1.55) {
      const coastJitter = fbm(x * 0.0028 + i * 7.1, z * 0.0028 - i * 3.3, 3) * 0.24;
      const shapeDist = normDist + coastJitter;
      const shelf = 1 - smootherstep(0.86, 1.32, shapeDist);
      if (shelf > 0.001) {
        islandMask = Math.max(islandMask, shelf);
        const ridge = ridgedFbm(x * 0.0021 + i * 4.2, z * 0.0021, 3);
        const core = 1 - smootherstep(0.1, 0.88, shapeDist);
        let islHeight = lerp(-0.65, 2.2 + core * isl.peakHeight * (0.55 + ridge * 0.65), shelf);
        if (isl.hasFlatDock) {
          const dockPad = rectMask(x, z, isl.cx - 210, isl.cx - 30, isl.cz + 40, isl.cz + 180, 70);
          islHeight = lerp(islHeight, 2.8, dockPad * 0.92);
        }
        height = Math.max(height, islHeight);
      }
    }
  }

  // 10. Pin Existing Small Test Town Deck ([-112..+112]) Strictly Below City Asphalt (-0.08m)
  // Smoothly ramps out across 115..165m on North/West/East while Harbor Seawall (z > +112.5) drops into Bay.
  if (Math.abs(x) < 220 && Math.abs(z) < 220) {
    const harborSouthDrop = smoothstep(112.2, 114.2, z) * (1 - smoothstep(114, 155, Math.abs(x)));
    if (harborSouthDrop > 0.001) {
      const baySeabed = -2.4 - smoothstep(113, 180, z) * 9.5;
      height = lerp(height, baySeabed, harborSouthDrop);
    } else {
      const apronLock = rectMask(x, z, -114, 114, -114, 112.0, 52);
      height = lerp(height, -0.08, apronLock);
    }
  }

  return {
    height,
    coastDist,
    riverDist: river.dist,
    lakeDepth,
    wetlandMask,
    aridMask,
    forestMask,
    mountainMask,
    islandMask,
    cityPadMask,
    airportPadMask,
  };
}

export function getTerrainHeight(x: number, z: number): number {
  return sampleTerrain(x, z).height;
}

/**
 * Computes inland freshwater surface Y at (x, z) for Upper NW Lake, Forest Lake,
 * Waterfall Plunge Pool, and the downhill Inland River Corridor. Returns null outside
 * inland water corridors.
 */
export function getInlandWaterSurfaceElevation(x: number, z: number): number | null {
  if (Math.abs(x) <= 112.5 && z >= -112.5 && z <= 112.5) {
    return null;
  }

  const upperLakeDist = Math.hypot(
    (x - UPPER_LAKE_DEF.cx) * UPPER_LAKE_DEF.xScale,
    z - UPPER_LAKE_DEF.cz
  );
  if (upperLakeDist <= 315) {
    return UPPER_LAKE_DEF.waterY;
  }

  const forestLakeDist = Math.hypot(
    (x - FOREST_LAKE_DEF.cx) * FOREST_LAKE_DEF.xScale,
    (z - FOREST_LAKE_DEF.cz) * FOREST_LAKE_DEF.zScale
  );
  if (forestLakeDist <= 385) {
    return FOREST_LAKE_DEF.waterY;
  }

  const plungeDist = Math.hypot(x - WATERFALL_DEF.plungeX, z - WATERFALL_DEF.plungeZ);
  if (plungeDist <= WATERFALL_DEF.plungeRadius * 1.1) {
    return WATERFALL_DEF.plungeWaterY;
  }

  const river = evaluateRiverCorridor(x, z);
  if (river.dist <= river.riverHalfWidth * 1.22) {
    return Math.max(OCEAN_LEVEL, river.bedTargetY);
  }

  return null;
}

/**
 * Returns downstream water current vector (vx, vz) and speed (m/s) for river & waterfall physics.
 * Returns zero outside flowing inland freshwater channels.
 */
export function getWaterFlowVectorAt(
  x: number,
  z: number
): { vx: number; vz: number; speed: number } {
  if (Math.abs(x) <= 112.5 && z >= -112.5 && z <= 112.5) {
    return { vx: 0, vz: 0, speed: 0 };
  }

  const river = evaluateRiverCorridor(x, z);
  if (river.dist > river.riverHalfWidth * 1.15 || z > 100) {
    return { vx: 0, vz: 0, speed: 0 };
  }

  const upperLakeDist = Math.hypot(
    (x - UPPER_LAKE_DEF.cx) * UPPER_LAKE_DEF.xScale,
    z - UPPER_LAKE_DEF.cz
  );
  const forestLakeDist = Math.hypot(
    (x - FOREST_LAKE_DEF.cx) * FOREST_LAKE_DEF.xScale,
    (z - FOREST_LAKE_DEF.cz) * FOREST_LAKE_DEF.zScale
  );

  // Calm currents inside broad lake basins; brisker flow along river rapids & waterfall
  let baseSpeed = 1.05;
  if (upperLakeDist < 220 || forestLakeDist < 250) {
    baseSpeed = 0.22;
  } else if (river.segIndex === 1 && river.segT >= 0.28 && river.segT <= 0.62) {
    baseSpeed = 1.85;
  } else if (z > -420) {
    baseSpeed = 0.45 * smoothstep(100, -350, z);
  }

  const bankFalloff = 1 - smoothstep(river.riverHalfWidth * 0.45, river.riverHalfWidth * 1.15, river.dist);
  const speed = baseSpeed * bankFalloff;
  return {
    vx: river.dirX * speed,
    vz: river.dirZ * speed,
    speed,
  };
}

/**
 * Returns exact rendered water surface Y at (x, z) wherever Phase 01A coastal ocean / bay / seaport
 * OR Phase 01B inland river, lakes, waterfall plunge pool, or delta wetland water exists above bedY;
 * returns null on all dry land, dry riverbanks, mountains, and Test Town.
 */
export function getWaterSurfaceElevation(
  x: number,
  z: number,
  surfaceGroundY?: number
): number | null {
  // Preserved Test Town deck (up to South Harbor Seawall at z = +112.5) is dry city ground
  if (Math.abs(x) <= 112.5 && z >= -112.5 && z <= 112.5) {
    return null;
  }

  const bedY = surfaceGroundY !== undefined ? surfaceGroundY : getTerrainHeight(x, z);

  // 1. Check Phase 01B inland lakes, waterfall plunge pool & river corridor
  const inlandY = getInlandWaterSurfaceElevation(x, z);
  if (inlandY !== null && bedY < inlandY - 0.02) {
    return inlandY;
  }

  // 2. Coastal Ocean / Southern Bay / Seaport / Outer Barrier & Arctic Seas
  const inCoastalOrOuterWaterZone =
    z >= -800 || Math.abs(x) >= 4850 || z <= -10100;
  if (!inCoastalOrOuterWaterZone) {
    return null;
  }

  return bedY < OCEAN_LEVEL - 0.01 ? OCEAN_LEVEL : null;
}

/**
 * Estimates surface tangent slope magnitude (tan(angle)) using 1.5m central difference.
 */
export function getTerrainSlope(x: number, z: number): { slopeTan: number; gradX: number; gradZ: number } {
  const step = 1.5;
  const hL = getTerrainHeight(x - step, z);
  const hR = getTerrainHeight(x + step, z);
  const hD = getTerrainHeight(x, z - step);
  const hU = getTerrainHeight(x, z + step);
  const gradX = (hR - hL) / (2 * step);
  const gradZ = (hU - hD) / (2 * step);
  return {
    slopeTan: Math.hypot(gradX, gradZ),
    gradX,
    gradZ,
  };
}

/**
 * Computes normalized biome surface weights for PBR vertex/shader blending.
 */
export function getTerrainBiomeWeights(x: number, z: number, slopeTan?: number): BiomeWeights {
  const s = sampleTerrain(x, z);
  const slope = slopeTan ?? getTerrainSlope(x, z).slopeTan;
  const h = s.height;
  const micro = fbm(x * 0.008, z * 0.008, 2) * 0.5 + 0.5;

  // Steep slopes expose granite/slate rock cliffs
  const rockCliff = smoothstep(0.46, 0.88, slope) * smoothstep(-1.0, 8.0, h);
  // High alpine crest above +215m
  const alpineStone = smoothstep(205, 310, h) * (0.45 + 0.55 * smoothstep(0.28, 0.72, slope));

  // Beaches & sandy shoals near ocean water line or island shorelines
  const nearOceanBand =
    (s.coastDist > -70 && s.coastDist < 85 && s.wetlandMask < 0.35) ||
    (s.islandMask > 0.05 && h < 3.6);
  const beachSand = nearOceanBand ? smoothstep(4.2, -1.2, h) * (1 - rockCliff) : 0;

  // Wetland alluvial mud / marsh ground
  const wetlandMud = clamp(s.wetlandMask * smoothstep(3.0, -0.5, h), 0, 1);

  // Eastern dry/arid sandy-gravel surface
  const drySand = s.aridMask * (1 - rockCliff * 0.65);

  // Forest floor dark loam under forested hills & lower mountain woods
  const forestFloor =
    clamp(s.forestMask + s.mountainMask * smoothstep(185, 55, h) * 0.65, 0, 1) *
    (1 - rockCliff) *
    (1 - beachSand);

  // Rural soil patches mixed across agricultural central plains
  const inCentralPlains =
    smoothstep(-1650, -1000, x) *
    (1 - smoothstep(1100, 1650, x)) *
    smoothstep(-4300, -3700, z) *
    (1 - smoothstep(-600, 0, z));
  const ruralSoil = inCentralPlains * smoothstep(0.52, 0.78, micro) * (1 - rockCliff);

  // Base meadow/coastal grass fills the remainder
  const rawGrass = Math.max(
    0.05,
    1 - Math.max(rockCliff, alpineStone, beachSand, wetlandMud, drySand * 0.92, forestFloor * 0.72)
  );

  const sum =
    rawGrass +
    forestFloor +
    ruralSoil +
    beachSand +
    drySand +
    rockCliff +
    wetlandMud +
    alpineStone;
  const inv = sum > 1e-5 ? 1 / sum : 1;

  return {
    grass: rawGrass * inv,
    forestFloor: forestFloor * inv,
    ruralSoil: ruralSoil * inv,
    beachSand: beachSand * inv,
    drySand: drySand * inv,
    rockCliff: rockCliff * inv,
    wetlandMud: wetlandMud * inv,
    alpineStone: alpineStone * inv,
  };
}

/**
 * Returns geographical region name outside the preserved small Test Town.
 */
export function getTerrainRegionName(x: number, z: number): string {
  // Inner Islands
  if (Math.hypot((x + 500) / 760, (z - 1850) / 470) < 1.1) return 'Resort Harbor Island';
  if (Math.hypot((x - 2600) / 480, (z - 1250) / 290) < 1.1) return 'Bridge Bay Island';
  if (Math.hypot((x - 4150) / 420, (z - 1750) / 300) < 1.1) return 'Eastern Port Island';
  if (Math.hypot((x + 2700) / 400, (z - 1500) / 280) < 1.1) return 'Sanctuary Forest Island';
  // Outer 20x20 km Archipelago Islands
  if (Math.hypot((x + 1200) / 880, (z - 5100) / 540) < 1.1) return 'Southern Deep Atoll';
  if (Math.hypot((x - 3900) / 620, (z - 4800) / 410) < 1.1) return 'Southeast Lighthouse Cay';
  if (Math.hypot((x + 5800) / 700, (z - 3900) / 470) < 1.1) return 'Southwest Volcanic Isle';
  if (Math.hypot((x + 7600) / 840, (z + 2100) / 680) < 1.1) return 'Western Misty Isle';
  if (Math.hypot((x - 7400) / 780, (z + 1400) / 600) < 1.1) return 'Eastern Barrier Island';
  if (Math.hypot((x - 6600) / 520, (z - 4600) / 360) < 1.1) return 'Far East Coral Cay';
  if (Math.hypot((x - 1200) / 1480, (z + 11500) / 640) < 1.1) return 'Northern Glacial Isle';

  const s = sampleTerrain(x, z);
  if (x >= 3550 && x <= 4400 && z >= 120 && z <= 780) return 'Southeast Seaport Basin';
  if (s.wetlandMask > 0.3 && z > -550 && Math.abs(x) < 4900) return 'Central Wetlands Delta';
  if (s.height < OCEAN_LEVEL - 0.5) {
    if (z < -9800) return 'Northern Arctic Strait';
    if (x < -5100) return 'Western Barrier Sea';
    if (x > 5100) return 'Eastern Coral Sea';
    if (z > 2800) return 'Deep Southern Ocean';
    if (s.coastDist < -90) return 'Southern Ocean';
  }
  if (x >= 1850 && x <= 4250 && z >= -2950 && z <= -2050) return 'Airport Highland Plateau';
  if (x >= 1400 && x <= 4350 && z >= -1950 && z <= 650) return 'Coastal City Basin';
  if (z < -7500) return 'Outer Alpine Peaks';
  if (z < -4300 && Math.abs(x) < 5200) return 'Northern Mountain Range';
  if (x > 1550 && x < 5100 && z >= -4300 && z <= -2150) return 'Eastern Arid Badlands';
  if (x < -1500 && x > -5100 && z >= -4300 && z <= 0) return 'Western Forest Uplands';
  if (Math.abs(s.coastDist) < 160) return 'Southern Bay Coastline';
  return 'Central Agricultural Plains';
}
