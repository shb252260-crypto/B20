import * as THREE from 'three';
import { CityMaterialLibrary } from './materials';
import { getSynchronizedTerrainHeight } from './physics';
import {
  evaluateRiverCorridor,
  getTerrainHeight,
  RIVER_POINTS,
} from './terrainField';

export interface OrientedBarrier {
  cx: number;
  cz: number;
  yaw: number;
  halfW: number;
  halfL: number;
  minY: number;
  maxY: number;
  blocksCamera?: boolean;
  label?: string;
}

export interface BridgeSpec {
  id: string;
  name: string;
  cx: number;
  cz: number;
  yaw: number; // local +Z axis direction along bridge span
  roadHalfWidth: number;
  sidewalkWidth: number;
  halfSpan: number;
  rampLength: number;
  halfTotalLen: number;
  startBankY: number;
  endBankY: number;
  waterY: number;
  crownY: number;
  centerBaseY: number;
  archRise: number;
  pierOffsetsZ: number[];
}

export interface BridgeSystem {
  group: THREE.Group;
  bridges: BridgeSpec[];
  barriers: OrientedBarrier[];
  getDeckElevationAt: (x: number, z: number, refY?: number) => number | null;
  dispose: () => void;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Evaluates C^2-smooth bridge deck Y at longitudinal coordinate lz in [-halfTotalLen, +halfTotalLen].
 */
export function evaluateBridgeDeckY(spec: BridgeSpec, lz: number): number {
  const t = clamp((lz + spec.halfTotalLen) / (2 * spec.halfTotalLen), 0, 1);
  const baseY = lerp(spec.startBankY, spec.endBankY, t);
  const u = clamp(Math.abs(lz) / spec.halfTotalLen, 0, 1);
  const archShape = 1 - smootherstep(0, 1, u);
  return baseY + spec.archRise * archShape;
}

function localToWorld(
  cx: number,
  cz: number,
  yaw: number,
  lx: number,
  lz: number
): { x: number; z: number } {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return {
    x: cx + lx * cos + lz * sin,
    z: cz - lx * sin + lz * cos,
  };
}

function worldToLocal(
  cx: number,
  cz: number,
  yaw: number,
  wx: number,
  wz: number
): { lx: number; lz: number } {
  const dx = wx - cx;
  const dz = wz - cz;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return {
    lx: dx * cos - dz * sin,
    lz: dx * sin + dz * cos,
  };
}

function createBridgeSpecFromSegment(
  id: string,
  name: string,
  segIdx: number,
  segT: number,
  halfSpan: number,
  rampLength: number,
  flipDirection = false
): BridgeSpec {
  const [ax, az] = RIVER_POINTS[segIdx];
  const [bx, bz] = RIVER_POINTS[segIdx + 1];
  const cx = lerp(ax, bx, segT);
  const cz = lerp(az, bz, segT);

  const rx = bx - ax;
  const rz = bz - az;
  const rLen = Math.hypot(rx, rz) || 1;
  // Perpendicular to downstream river vector
  let dirX = -rz / rLen;
  let dirZ = rx / rLen;
  if (flipDirection) {
    dirX = -dirX;
    dirZ = -dirZ;
  }
  const yaw = Math.atan2(dirX, dirZ);

  const roadHalfWidth = 5.6;
  const sidewalkWidth = 1.8;
  const deckHalfW = roadHalfWidth + sidewalkWidth;
  const halfTotalLen = halfSpan + rampLength;

  const sampleBankCenter = (lzEnd: number) => {
    const pCenter = localToWorld(cx, cz, yaw, 0, lzEnd);
    const pLeft = localToWorld(cx, cz, yaw, -deckHalfW * 0.6, lzEnd);
    const pRight = localToWorld(cx, cz, yaw, deckHalfW * 0.6, lzEnd);
    return (
      (getTerrainHeight(pCenter.x, pCenter.z) * 2 +
        getTerrainHeight(pLeft.x, pLeft.z) +
        getTerrainHeight(pRight.x, pRight.z)) /
      4
    );
  };

  const startBankY = sampleBankCenter(-halfTotalLen);
  const endBankY = sampleBankCenter(halfTotalLen);
  const waterY = evaluateRiverCorridor(cx, cz).bedTargetY;
  const centerBaseY = 0.5 * (startBankY + endBankY);
  let crownY = Math.max(centerBaseY + 2.8, waterY + 5.75, Math.max(startBankY, endBankY) + 1.15);

  // Ensure intermediate span clears any local bank crest cleanly
  const prelimSpec: BridgeSpec = {
    id,
    name,
    cx,
    cz,
    yaw,
    roadHalfWidth,
    sidewalkWidth,
    halfSpan,
    rampLength,
    halfTotalLen,
    startBankY,
    endBankY,
    waterY,
    crownY,
    centerBaseY,
    archRise: crownY - centerBaseY,
    pierOffsetsZ: [-halfSpan * 0.72, -halfSpan * 0.34, halfSpan * 0.34, halfSpan * 0.72],
  };

  for (let lz = -halfTotalLen + 10; lz <= halfTotalLen - 10; lz += 12) {
    const p = localToWorld(cx, cz, yaw, 0, lz);
    const groundY = getTerrainHeight(p.x, p.z);
    const currentY = evaluateBridgeDeckY(prelimSpec, lz);
    if (groundY + 0.25 > currentY) {
      const u = clamp(Math.abs(lz) / halfTotalLen, 0, 1);
      const archShape = Math.max(0.15, 1 - smootherstep(0, 1, u));
      const neededCrown = centerBaseY + (groundY + 0.3 - lerp(startBankY, endBankY, (lz + halfTotalLen) / (2 * halfTotalLen))) / archShape;
      crownY = Math.max(crownY, neededCrown);
    }
  }

  prelimSpec.crownY = crownY;
  prelimSpec.archRise = crownY - centerBaseY;
  return prelimSpec;
}

/**
 * Builds a cambered rectangular strip mesh along the bridge local Z axis following evaluateBridgeDeckY.
 */
function buildBridgeStripGeometry(
  spec: BridgeSpec,
  minX: number,
  maxX: number,
  topOffsetY: number,
  bottomOffsetY: number,
  slices: number,
  uvRepeatX: number,
  uvRepeatZPerMeter: number,
  zMin?: number,
  zMax?: number
): THREE.BufferGeometry {
  const z0 = zMin ?? -spec.halfTotalLen;
  const z1 = zMax ?? spec.halfTotalLen;
  const ringVerts = 4; // top-left, top-right, bot-right, bot-left (flat box profile per slice for crisp normals)
  // Build clean separate top surface + underside + two side walls so normals are crisp without smoothing wash
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const addQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    u0: number,
    v0: number,
    u1: number,
    v1: number
  ) => {
    const base = positions.length / 3;
    positions.push(...p0, ...p1, ...p2, ...p3);
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
    indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  };

  void ringVerts;
  for (let i = 0; i < slices; i++) {
    const za = lerp(z0, z1, i / slices);
    const zb = lerp(z0, z1, (i + 1) / slices);
    const ya = evaluateBridgeDeckY(spec, za);
    const yb = evaluateBridgeDeckY(spec, zb);

    // Taper abutment tip downward slightly into riverbank for seamless ground anchor
    const tipFadeA = Math.min(
      clamp((za - -spec.halfTotalLen) / 3.5, 0, 1),
      clamp((spec.halfTotalLen - za) / 3.5, 0, 1)
    );
    const tipFadeB = Math.min(
      clamp((zb - -spec.halfTotalLen) / 3.5, 0, 1),
      clamp((spec.halfTotalLen - zb) / 3.5, 0, 1)
    );

    const topA = ya + topOffsetY;
    const topB = yb + topOffsetY;
    const botA = ya + lerp(bottomOffsetY - 0.65, bottomOffsetY, tipFadeA);
    const botB = yb + lerp(bottomOffsetY - 0.65, bottomOffsetY, tipFadeB);

    const va = za * uvRepeatZPerMeter;
    const vb = zb * uvRepeatZPerMeter;

    // Top deck face (+Y)
    addQuad([minX, topA, za], [maxX, topA, za], [maxX, topB, zb], [minX, topB, zb], 0, va, uvRepeatX, vb);
    // Bottom soffit face (-Y)
    addQuad([maxX, botA, za], [minX, botA, za], [minX, botB, zb], [maxX, botB, zb], 0, va, uvRepeatX, vb);
    // Left wall (-X)
    addQuad([minX, botA, za], [minX, topA, za], [minX, topB, zb], [minX, botB, zb], 0, va, 1, vb);
    // Right wall (+X)
    addQuad([maxX, topA, za], [maxX, botA, za], [maxX, botB, zb], [maxX, topB, zb], 0, va, 1, vb);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function buildSingleBridgeGroup(
  spec: BridgeSpec,
  mats: CityMaterialLibrary,
  isSoftwareGl: boolean,
  geometriesToDispose: THREE.BufferGeometry[],
  barriersOut: OrientedBarrier[]
): THREE.Group {
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(spec.cx, 0, spec.cz);
  bridgeGroup.rotation.y = spec.yaw;

  const trackGeo = (g: THREE.BufferGeometry) => {
    geometriesToDispose.push(g);
    return g;
  };

  const slices = 36;
  const totalHalfW = spec.roadHalfWidth + spec.sidewalkWidth;

  // 1. Structural Concrete Box Girder & Roadway Deck Base
  const girderGeo = trackGeo(
    buildBridgeStripGeometry(
      spec,
      -spec.roadHalfWidth - 0.8,
      spec.roadHalfWidth + 0.8,
      -0.02,
      -1.35,
      slices,
      1,
      0.04
    )
  );
  const girderMesh = new THREE.Mesh(girderGeo, mats.concreteDark);
  girderMesh.castShadow = !isSoftwareGl;
  girderMesh.receiveShadow = true;
  bridgeGroup.add(girderMesh);

  // 2. Driveable Asphalt Roadway Surface
  const asphaltGeo = trackGeo(
    buildBridgeStripGeometry(
      spec,
      -spec.roadHalfWidth,
      spec.roadHalfWidth,
      0.0,
      -0.18,
      slices,
      1,
      0.08
    )
  );
  const asphaltMesh = new THREE.Mesh(asphaltGeo, mats.asphalt);
  asphaltMesh.receiveShadow = true;
  bridgeGroup.add(asphaltMesh);

  // 3. Raised Pedestrian Sidewalks & Curbs (Left & Right)
  for (const side of [-1, 1]) {
    const xA = side < 0 ? -totalHalfW : spec.roadHalfWidth;
    const xB = side < 0 ? -spec.roadHalfWidth : totalHalfW;
    const walkGeo = trackGeo(
      buildBridgeStripGeometry(spec, xA, xB, 0.14, -0.35, slices, 1, 0.25)
    );
    const walkMesh = new THREE.Mesh(walkGeo, mats.sidewalk);
    walkMesh.receiveShadow = true;
    bridgeGroup.add(walkMesh);

    // Outer raised concrete safety parapet curb
    const parapetX0 = side < 0 ? -totalHalfW - 0.32 : totalHalfW - 0.14;
    const parapetX1 = side < 0 ? -totalHalfW + 0.14 : totalHalfW + 0.32;
    const parapetGeo = trackGeo(
      buildBridgeStripGeometry(
        spec,
        parapetX0,
        parapetX1,
        0.58,
        -0.42,
        slices,
        1,
        0.08,
        -spec.halfSpan - spec.rampLength * 0.55,
        spec.halfSpan + spec.rampLength * 0.55
      )
    );
    const parapetMesh = new THREE.Mesh(parapetGeo, mats.curb);
    parapetMesh.castShadow = !isSoftwareGl;
    parapetMesh.receiveShadow = true;
    bridgeGroup.add(parapetMesh);

    // Upper steel double-bar guardrail along bridge parapet
    const railX = side * (totalHalfW - 0.08);
    const upperRailGeo = trackGeo(
      buildBridgeStripGeometry(
        spec,
        railX - 0.06,
        railX + 0.06,
        1.14,
        1.04,
        slices,
        1,
        0.05,
        -spec.halfSpan - spec.rampLength * 0.52,
        spec.halfSpan + spec.rampLength * 0.52
      )
    );
    const upperRail = new THREE.Mesh(upperRailGeo, mats.poleMetal);
    bridgeGroup.add(upperRail);

    const midRailGeo = trackGeo(
      buildBridgeStripGeometry(
        spec,
        railX - 0.05,
        railX + 0.05,
        0.84,
        0.76,
        slices,
        1,
        0.05,
        -spec.halfSpan - spec.rampLength * 0.52,
        spec.halfSpan + spec.rampLength * 0.52
      )
    );
    const midRail = new THREE.Mesh(midRailGeo, mats.poleMetal);
    bridgeGroup.add(midRail);

    // Side guardrail physical barriers (elevated with bridge deck so swimmers underneath pass freely)
    const railHalfL = spec.halfSpan + spec.rampLength * 0.52;
    const worldSideCenter = localToWorld(spec.cx, spec.cz, spec.yaw, railX, 0);
    barriersOut.push({
      cx: worldSideCenter.x,
      cz: worldSideCenter.z,
      yaw: spec.yaw,
      halfW: 0.42,
      halfL: railHalfL,
      minY: Math.min(spec.startBankY, spec.endBankY) - 0.35,
      maxY: spec.crownY + 2.6,
      blocksCamera: false,
      label: `${spec.name} Guardrail`,
    });
  }

  // 4. Road Center Yellow Striping & White Edge Lines (lifted +0.028m with polygonOffset)
  for (const offset of [-0.14, 0.14]) {
    const centerGeo = trackGeo(
      buildBridgeStripGeometry(spec, offset - 0.06, offset + 0.06, 0.028, 0.004, slices, 1, 0.1)
    );
    const centerLine = new THREE.Mesh(centerGeo, mats.roadMarkingYellow);
    bridgeGroup.add(centerLine);
  }
  for (const edgeX of [-spec.roadHalfWidth + 0.35, spec.roadHalfWidth - 0.35]) {
    const edgeGeo = trackGeo(
      buildBridgeStripGeometry(spec, edgeX - 0.08, edgeX + 0.08, 0.028, 0.004, slices, 1, 0.1)
    );
    const edgeLine = new THREE.Mesh(edgeGeo, mats.roadMarkingWhite);
    bridgeGroup.add(edgeLine);
  }

  // 5. Steel Guardrail Stanchion Posts & Bridge Streetlamps (Instanced/shared geometries)
  const postGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.68, 0.14));
  const lampPoleGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.11, 5.4, 8));
  const lampHeadGeo = trackGeo(new THREE.BoxGeometry(0.55, 0.16, 0.28));

  const postSpanLimit = spec.halfSpan + spec.rampLength * 0.5;
  for (let lz = -postSpanLimit; lz <= postSpanLimit; lz += 7.5) {
    const y = evaluateBridgeDeckY(spec, lz);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, mats.poleMetal);
      post.position.set(side * (totalHalfW - 0.08), y + 0.84, lz);
      bridgeGroup.add(post);
    }
  }

  for (let lz = -spec.halfSpan * 0.85; lz <= spec.halfSpan * 0.85; lz += 34) {
    const y = evaluateBridgeDeckY(spec, lz);
    for (const side of [-1, 1]) {
      const pole = new THREE.Mesh(lampPoleGeo, mats.poleMetal);
      pole.position.set(side * (totalHalfW - 0.45), y + 2.85, lz);
      bridgeGroup.add(pole);

      const head = new THREE.Mesh(lampHeadGeo, mats.lampGlow);
      head.position.set(side * (totalHalfW - 0.72), y + 5.5, lz);
      bridgeGroup.add(head);
    }
  }

  // 6. Tapered Concrete Bridge Piers anchored deep into riverbed + solid pier colliders
  for (const pierZ of spec.pierOffsetsZ) {
    const deckY = evaluateBridgeDeckY(spec, pierZ);
    const pCenter = localToWorld(spec.cx, spec.cz, spec.yaw, 0, pierZ);
    const bedY = getTerrainHeight(pCenter.x, pCenter.z);
    const pierBottomY = Math.min(bedY, spec.waterY) - 6.0;
    const pierTopY = deckY - 1.15;
    const pierH = Math.max(2.5, pierTopY - pierBottomY);

    // Dual concrete columns + crosshead cap beam per pier bent
    const colGeo = trackGeo(new THREE.CylinderGeometry(0.95, 1.25, pierH, 10));
    for (const pierX of [-4.2, 4.2]) {
      const col = new THREE.Mesh(colGeo, mats.curb);
      col.position.set(pierX, pierBottomY + pierH * 0.5, pierZ);
      col.castShadow = !isSoftwareGl;
      col.receiveShadow = true;
      bridgeGroup.add(col);

      const colWorld = localToWorld(spec.cx, spec.cz, spec.yaw, pierX, pierZ);
      barriersOut.push({
        cx: colWorld.x,
        cz: colWorld.z,
        yaw: spec.yaw,
        halfW: 1.25,
        halfL: 1.25,
        minY: pierBottomY,
        maxY: deckY - 0.5,
        blocksCamera: false,
        label: `${spec.name} Pier`,
      });
    }

    const capGeo = trackGeo(new THREE.BoxGeometry(11.6, 1.25, 2.3));
    const cap = new THREE.Mesh(capGeo, mats.concreteDark);
    cap.position.set(0, pierTopY + 0.25, pierZ);
    cap.receiveShadow = true;
    bridgeGroup.add(cap);
  }

  return bridgeGroup;
}

export function createBridgesSystem(
  mats: CityMaterialLibrary,
  isSoftwareGl: boolean
): BridgeSystem {
  const group = new THREE.Group();
  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const barriers: OrientedBarrier[] = [];

  // 1. Central North Highway Bridge: directly North of Test Town across Seg 6 -> 7 (~x = 0, z = -1324)
  const centralBridge = createBridgeSpecFromSegment(
    'bridge_central_north',
    'Central River Crossing',
    6,
    150 / 630, // crosses near x = 0.0, z = -1323.8
    118,
    36,
    false
  );

  // 2. Western Forest Crossing: between Forest Lake & Plains across Seg 4 -> 5 (~x = -1200, z = -1535)
  const forestBridge = createBridgeSpecFromSegment(
    'bridge_western_forest',
    'Forest Valley Bridge',
    4,
    0.5,
    112,
    34,
    false
  );

  // 3. Eastern Plains-to-Coastal-City Viaduct: across Seg 7 -> 8 (~x = 515, z = -840)
  const eastCityBridge = createBridgeSpecFromSegment(
    'bridge_east_artery',
    'Eastern Delta Viaduct',
    7,
    0.5,
    126,
    36,
    true
  );

  const bridges = [centralBridge, forestBridge, eastCityBridge];

  for (const spec of bridges) {
    group.add(
      buildSingleBridgeGroup(spec, mats, isSoftwareGl, geometriesToDispose, barriers)
    );
  }

  const getDeckElevationAt = (x: number, z: number, refY?: number): number | null => {
    let bestY: number | null = null;
    for (let i = 0; i < bridges.length; i++) {
      const b = bridges[i];
      // Broad phase reject
      const dx = x - b.cx;
      const dz = z - b.cz;
      const maxR = b.halfTotalLen + 12;
      if (dx * dx + dz * dz > maxR * maxR) continue;

      const local = worldToLocal(b.cx, b.cz, b.yaw, x, z);
      const deckHalfW = b.roadHalfWidth + b.sidewalkWidth;
      if (Math.abs(local.lx) <= deckHalfW && Math.abs(local.lz) <= b.halfTotalLen) {
        const deckSurfaceOffset = Math.abs(local.lx) > b.roadHalfWidth ? 0.14 : 0.0;
        let deckY = evaluateBridgeDeckY(b, local.lz) + deckSurfaceOffset;

        // Smoothly feather the outermost 8m approach apron directly into rendered terrain triangles
        // so wheels experience 0.00m step transition regardless of chunk LOD or bank cross-slope.
        const distFromEnd = b.halfTotalLen - Math.abs(local.lz);
        if (distFromEnd < 8.0) {
          const groundY = getSynchronizedTerrainHeight(x, z);
          const apronBlend = 1 - smootherstep(0, 8.0, distFromEnd);
          deckY = lerp(deckY, groundY, apronBlend);
        }

        // If refY indicates actor/camera is clearly underneath the bridge (swimming / submerged car),
        // do NOT snap them onto the overhead bridge deck!
        if (refY !== undefined && refY < deckY - 1.35) {
          continue;
        }
        if (bestY === null || deckY > bestY) {
          bestY = deckY;
        }
      }
    }
    return bestY;
  };

  const dispose = () => {
    geometriesToDispose.forEach((g) => g.dispose());
  };

  return {
    group,
    bridges,
    barriers,
    getDeckElevationAt,
    dispose,
  };
}
