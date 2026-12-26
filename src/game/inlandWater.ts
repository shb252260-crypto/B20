import * as THREE from 'three';
import {
  FOREST_LAKE_DEF,
  getRiverHalfWidthAtZ,
  getTerrainHeight,
  OCEAN_LEVEL,
  RIVER_POINTS,
  UPPER_LAKE_DEF,
  WATERFALL_DEF,
} from './terrainField';

export interface InlandWaterSystem {
  group: THREE.Group;
  update: (dt: number) => void;
  dispose: () => void;
}

interface RibbonSlice {
  x: number;
  z: number;
  y: number;
  halfW: number;
  tx: number;
  tz: number;
  flowDist: number;
  turbulence: number;
  edgeFade: number;
}

// Module-scope reusable scratch objects (zero per-frame allocations)
const _mistMatrix = new THREE.Matrix4();
const _mistPos = new THREE.Vector3();
const _mistQuat = new THREE.Quaternion();
const _mistScale = new THREE.Vector3();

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

function segmentWaterY(segIndex: number, segT: number): number {
  const ay = RIVER_POINTS[segIndex][2];
  const by = RIVER_POINTS[segIndex + 1][2];

  if (segIndex === 0) {
    return lerp(ay, by, smoothstep(0.32, 1.0, segT));
  }
  if (segIndex === 1) {
    if (segT <= WATERFALL_DEF.crestT) {
      return lerp(ay, WATERFALL_DEF.crestWaterY, segT / WATERFALL_DEF.crestT);
    }
    if (segT < WATERFALL_DEF.baseT) {
      return lerp(
        WATERFALL_DEF.crestWaterY,
        WATERFALL_DEF.plungeWaterY,
        smootherstep(WATERFALL_DEF.crestT, WATERFALL_DEF.baseT, segT)
      );
    }
    return lerp(
      WATERFALL_DEF.plungeWaterY,
      by,
      (segT - WATERFALL_DEF.baseT) / (1 - WATERFALL_DEF.baseT)
    );
  }
  if (segIndex === 2) {
    return lerp(ay, by, smoothstep(0.0, 0.55, segT));
  }
  if (segIndex === 3) {
    return lerp(ay, by, smoothstep(0.34, 1.0, segT));
  }
  if (segIndex === 9) {
    return lerp(ay, by, smoothstep(0.0, 0.42, segT));
  }
  return lerp(ay, by, segT);
}

function sampleRiverRange(
  startSeg: number,
  startT: number,
  endSeg: number,
  endT: number,
  stepMeters: number
): RibbonSlice[] {
  const rawPts: Array<{ x: number; z: number; y: number; turb: number; fade: number }> = [];

  for (let s = startSeg; s <= endSeg; s++) {
    const [ax, az] = RIVER_POINTS[s];
    const [bx, bz] = RIVER_POINTS[s + 1];
    const segLen = Math.hypot(bx - ax, bz - az);
    const t0 = s === startSeg ? startT : 0;
    const t1 = s === endSeg ? endT : 1;
    const steps = Math.max(2, Math.ceil((segLen * (t1 - t0)) / stepMeters));

    for (let k = 0; k <= steps; k++) {
      if (s > startSeg && k === 0) continue;
      const frac = k / steps;
      const t = lerp(t0, t1, frac);
      const x = lerp(ax, bx, t);
      const z = lerp(az, bz, t);
      const y = Math.max(OCEAN_LEVEL, segmentWaterY(s, t));

      const upperD = Math.hypot((x - UPPER_LAKE_DEF.cx) * UPPER_LAKE_DEF.xScale, z - UPPER_LAKE_DEF.cz);
      const forestD = Math.hypot(
        (x - FOREST_LAKE_DEF.cx) * FOREST_LAKE_DEF.xScale,
        (z - FOREST_LAKE_DEF.cz) * FOREST_LAKE_DEF.zScale
      );
      const plungeD = Math.hypot(x - WATERFALL_DEF.plungeX, z - WATERFALL_DEF.plungeZ);

      // Fade river ribbon smoothly where radial lake / plunge pool meshes cover the basin
      let fade = 1.0;
      fade *= smoothstep(180, 275, upperD);
      fade *= smoothstep(235, 330, forestD);
      fade *= smoothstep(68, 102, plungeD);
      if (s === 9) {
        fade *= 1 - smoothstep(0.18, 0.44, t);
      }

      // Higher whitewater turbulence near waterfall crest & plunge outflow
      let turb = 0.16;
      if (s === 1) {
        turb = t < 0.38 ? lerp(0.28, 0.92, smoothstep(0.15, 0.36, t)) : lerp(0.95, 0.35, smoothstep(0.48, 0.95, t));
      } else if (s === 9 || s === 8) {
        turb = 0.08;
      }

      rawPts.push({ x, z, y, turb, fade });
    }
  }

  const slices: RibbonSlice[] = [];
  let accumDist = 0;

  for (let i = 0; i < rawPts.length; i++) {
    const p = rawPts[i];
    if (i > 0) {
      accumDist += Math.hypot(p.x - rawPts[i - 1].x, p.z - rawPts[i - 1].z);
    }
    const prev = rawPts[Math.max(0, i - 1)];
    const next = rawPts[Math.min(rawPts.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    slices.push({
      x: p.x,
      z: p.z,
      y: p.y,
      halfW: getRiverHalfWidthAtZ(p.z),
      tx: dx / len,
      tz: dz / len,
      flowDist: accumDist,
      turbulence: p.turb,
      edgeFade: p.fade,
    });
  }

  return slices;
}

function buildRiverRibbonGeometry(slices: RibbonSlice[]): THREE.BufferGeometry {
  const crossStops = [-1.18, -0.78, -0.38, 0.0, 0.38, 0.78, 1.18];
  const cols = crossStops.length;
  const rows = slices.length;
  const vertCount = rows * cols;

  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const depths = new Float32Array(vertCount);
  const flowDists = new Float32Array(vertCount);
  const crossCoords = new Float32Array(vertCount);
  const turbulences = new Float32Array(vertCount);
  const edgeFades = new Float32Array(vertCount);

  for (let r = 0; r < rows; r++) {
    const sl = slices[r];
    // Right perpendicular vector in XZ plane
    const rx = -sl.tz;
    const rz = sl.tx;

    for (let c = 0; c < cols; c++) {
      const k = crossStops[c];
      const vx = sl.x + rx * sl.halfW * k;
      const vz = sl.z + rz * sl.halfW * k;
      const bedY = getTerrainHeight(vx, vz);
      const waterDepth = Math.max(0, sl.y - bedY);

      const idx = r * cols + c;
      const p3 = idx * 3;
      positions[p3] = vx;
      positions[p3 + 1] = sl.y;
      positions[p3 + 2] = vz;

      normals[p3] = 0;
      normals[p3 + 1] = 1;
      normals[p3 + 2] = 0;

      depths[idx] = waterDepth;
      flowDists[idx] = sl.flowDist;
      crossCoords[idx] = k;
      turbulences[idx] = sl.turbulence;
      edgeFades[idx] = sl.edgeFade * (1 - smoothstep(0.92, 1.18, Math.abs(k)));
    }
  }

  const indices = new Uint32Array((rows - 1) * (cols - 1) * 6);
  let ptr = 0;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d0 = a + cols;
      const d1 = d0 + 1;
      indices[ptr++] = a;
      indices[ptr++] = b;
      indices[ptr++] = d0;
      indices[ptr++] = b;
      indices[ptr++] = d1;
      indices[ptr++] = d0;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('aWaterDepth', new THREE.BufferAttribute(depths, 1));
  geo.setAttribute('aFlowDist', new THREE.BufferAttribute(flowDists, 1));
  geo.setAttribute('aCrossCoord', new THREE.BufferAttribute(crossCoords, 1));
  geo.setAttribute('aTurbulence', new THREE.BufferAttribute(turbulences, 1));
  geo.setAttribute('aEdgeFade', new THREE.BufferAttribute(edgeFades, 1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function buildLakeDiskGeometry(
  cx: number,
  cz: number,
  waterY: number,
  rx: number,
  rz: number,
  rings: number,
  sectors: number,
  baseTurbulence: number,
  isPlungePool = false
): THREE.BufferGeometry {
  const vertCount = 1 + rings * sectors;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const depths = new Float32Array(vertCount);
  const flowDists = new Float32Array(vertCount);
  const crossCoords = new Float32Array(vertCount);
  const turbulences = new Float32Array(vertCount);
  const edgeFades = new Float32Array(vertCount);

  const centerBed = getTerrainHeight(cx, cz);
  positions[0] = cx;
  positions[1] = waterY;
  positions[2] = cz;
  normals[1] = 1;
  depths[0] = Math.max(0, waterY - centerBed);
  flowDists[0] = 0;
  crossCoords[0] = 0;
  turbulences[0] = isPlungePool ? 1.0 : baseTurbulence;
  edgeFades[0] = 1.0;

  let vi = 1;
  for (let r = 1; r <= rings; r++) {
    const rt = r / rings;
    for (let s = 0; s < sectors; s++) {
      const ang = (s / sectors) * Math.PI * 2;
      const vx = cx + Math.cos(ang) * rx * rt;
      const vz = cz + Math.sin(ang) * rz * rt;
      const bedY = getTerrainHeight(vx, vz);
      const waterDepth = Math.max(0, waterY - bedY);

      const p3 = vi * 3;
      positions[p3] = vx;
      positions[p3 + 1] = waterY;
      positions[p3 + 2] = vz;
      normals[p3] = 0;
      normals[p3 + 1] = 1;
      normals[p3 + 2] = 0;

      depths[vi] = waterDepth;
      flowDists[vi] = isPlungePool ? -rt * 95 : rt * 18;
      crossCoords[vi] = Math.cos(ang) * 0.4;
      turbulences[vi] = isPlungePool ? lerp(1.0, 0.25, rt) : baseTurbulence;
      edgeFades[vi] = 1 - smoothstep(0.84, 1.0, rt);
      vi++;
    }
  }

  const indices = new Uint32Array(sectors * 3 + (rings - 1) * sectors * 6);
  let ptr = 0;
  for (let s = 0; s < sectors; s++) {
    const nextS = (s + 1) % sectors;
    indices[ptr++] = 0;
    indices[ptr++] = 1 + nextS;
    indices[ptr++] = 1 + s;
  }
  for (let r = 1; r < rings; r++) {
    const ringStart = 1 + (r - 1) * sectors;
    const nextRingStart = 1 + r * sectors;
    for (let s = 0; s < sectors; s++) {
      const nextS = (s + 1) % sectors;
      const a = ringStart + s;
      const b = ringStart + nextS;
      const c = nextRingStart + s;
      const d = nextRingStart + nextS;
      indices[ptr++] = a;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = d;
      indices[ptr++] = c;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('aWaterDepth', new THREE.BufferAttribute(depths, 1));
  geo.setAttribute('aFlowDist', new THREE.BufferAttribute(flowDists, 1));
  geo.setAttribute('aCrossCoord', new THREE.BufferAttribute(crossCoords, 1));
  geo.setAttribute('aTurbulence', new THREE.BufferAttribute(turbulences, 1));
  geo.setAttribute('aEdgeFade', new THREE.BufferAttribute(edgeFades, 1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function createFreshwaterMaterial(
  timeUniform: { value: number },
  isSoftwareGl: boolean
): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x166d85,
    roughness: 0.12,
    metalness: 0.08,
    clearcoat: isSoftwareGl ? 0.35 : 0.92,
    clearcoatRoughness: 0.09,
    transparent: true,
    opacity: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTime = timeUniform;

    shader.vertexShader =
      `attribute float aWaterDepth;
      attribute float aFlowDist;
      attribute float aCrossCoord;
      attribute float aTurbulence;
      attribute float aEdgeFade;
      uniform float uWaterTime;
      varying float vWaterDepth;
      varying float vFlowDist;
      varying float vCrossCoord;
      varying float vTurbulence;
      varying float vEdgeFade;
      varying vec3 vWaterWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vWaterDepth = aWaterDepth;
        vFlowDist = aFlowDist;
        vCrossCoord = aCrossCoord;
        vTurbulence = aTurbulence;
        vEdgeFade = aEdgeFade;
        vec3 wPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        float rippleAmp = clamp(aWaterDepth * 0.35, 0.0, 1.0) * (0.03 + 0.06 * aTurbulence);
        transformed.y += sin(aFlowDist * 0.16 - uWaterTime * 2.8 + aCrossCoord * 3.1) * rippleAmp;
        vWaterWorldPos = wPos;`
      );

    shader.fragmentShader =
      `uniform float uWaterTime;
      varying float vWaterDepth;
      varying float vFlowDist;
      varying float vCrossCoord;
      varying float vTurbulence;
      varying float vEdgeFade;
      varying vec3 vWaterWorldPos;\n` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 shallowAlpine = vec3(0.18, 0.58, 0.61);
        vec3 midRiver = vec3(0.08, 0.40, 0.50);
        vec3 deepLake = vec3(0.04, 0.21, 0.34);

        float midT = smoothstep(0.15, 2.2, vWaterDepth);
        float deepT = smoothstep(2.0, 6.2, vWaterDepth);
        vec3 col = mix(shallowAlpine, midRiver, midT);
        col = mix(col, deepLake, deepT);

        // Downstream current streaks & bank whitewater foam
        float streamWave1 = sin(vFlowDist * 0.28 - uWaterTime * 3.4 + vCrossCoord * 5.2);
        float streamWave2 = cos(vWaterWorldPos.x * 0.19 + vWaterWorldPos.z * 0.21 - uWaterTime * 2.3);
        float streaks = smoothstep(0.42, 0.94, streamWave1 * 0.55 + streamWave2 * 0.45);
        float bankFoam = (1.0 - smoothstep(0.03, 0.58, vWaterDepth)) * step(0.015, vWaterDepth);
        float rapidFoam = streaks * vTurbulence * 0.65;
        float totalFoam = clamp(bankFoam * 0.52 + rapidFoam, 0.0, 0.92);

        col = mix(col, vec3(0.89, 0.96, 0.98), totalFoam);
        col += vec3(0.025, 0.045, 0.05) * streamWave2;

        float depthAlpha = smoothstep(0.01, 0.45, vWaterDepth);
        diffuseColor.rgb = col;
        diffuseColor.a = mix(0.62, 0.94, smoothstep(0.0, 2.4, vWaterDepth)) * depthAlpha * vEdgeFade;`
      );
  };
  mat.customProgramCacheKey = () => 'inland_freshwater_v1';
  return mat;
}

function buildWaterfallCascadeMesh(
  timeUniform: { value: number },
  isSoftwareGl: boolean
): { mesh: THREE.Mesh; geometry: THREE.BufferGeometry; material: THREE.MeshPhysicalMaterial } {
  const crestX = WATERFALL_DEF.crestX;
  const crestZ = WATERFALL_DEF.crestZ;
  const crestY = WATERFALL_DEF.crestWaterY + 0.08;
  const plungeX = WATERFALL_DEF.plungeX - 4;
  const plungeZ = WATERFALL_DEF.plungeZ - 10;
  const plungeY = WATERFALL_DEF.plungeWaterY - 0.35;

  const dx = plungeX - crestX;
  const dz = plungeZ - crestZ;
  const horizLen = Math.hypot(dx, dz) || 1;
  const fwdX = dx / horizLen;
  const fwdZ = dz / horizLen;
  // Perpendicular width across the cascade
  const rightX = -fwdZ;
  const rightZ = fwdX;

  const halfWidth = 24.0;
  const cols = 18;
  const rows = 20;
  const vertCount = (cols + 1) * (rows + 1);

  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  for (let r = 0; r <= rows; r++) {
    const v = r / rows; // 0 at crest, 1 at plunge
    // Parabolic free-fall arc over rocky lip
    const archReach = horizLen * (0.28 * v + 0.72 * Math.sqrt(v));
    const fallDrop = (crestY - plungeY) * (0.25 * v + 0.75 * v * v);
    const centerY = crestY - fallDrop;

    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const lateral = (u * 2 - 1) * halfWidth * (1 + 0.14 * v);
      const curveBack = (u * 2 - 1) * (u * 2 - 1) * 3.5;

      const wx = crestX + fwdX * (archReach - curveBack) + rightX * lateral;
      const wz = crestZ + fwdZ * (archReach - curveBack) + rightZ * lateral;
      const idx = r * (cols + 1) + c;
      positions[idx * 3] = wx;
      positions[idx * 3 + 1] = centerY;
      positions[idx * 3 + 2] = wz;

      normals[idx * 3] = fwdX;
      normals[idx * 3 + 1] = 0.45 * (1 - v);
      normals[idx * 3 + 2] = fwdZ;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  const indices = new Uint16Array(cols * rows * 6);
  let ptr = 0;
  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d0 = a + stride;
      const d1 = d0 + 1;
      indices[ptr++] = a;
      indices[ptr++] = d0;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = d0;
      indices[ptr++] = d1;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xdff5fa,
    roughness: 0.22,
    metalness: 0.05,
    clearcoat: isSoftwareGl ? 0.2 : 0.75,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTime = timeUniform;
    shader.vertexShader =
      `varying vec2 vCascadeUv;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vCascadeUv = uv;`
      );
    shader.fragmentShader =
      `uniform float uWaterTime;
      varying vec2 vCascadeUv;\n` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float fastScroll = vCascadeUv.y * 9.0 - uWaterTime * 4.4;
        float rib1 = sin(vCascadeUv.x * 46.0 + sin(fastScroll) * 1.4) * 0.5 + 0.5;
        float rib2 = sin(fastScroll * 2.3 + vCascadeUv.x * 22.0) * 0.5 + 0.5;
        float aeration = smoothstep(0.12, 0.95, vCascadeUv.y) * 0.55 + (rib1 * 0.5 + rib2 * 0.5) * 0.45;
        vec3 blueCore = vec3(0.32, 0.68, 0.78);
        vec3 whiteFoam = vec3(0.93, 0.98, 1.0);
        diffuseColor.rgb = mix(blueCore, whiteFoam, clamp(aeration, 0.0, 1.0));
        float sideFeather = 1.0 - smoothstep(0.72, 1.0, abs(vCascadeUv.x * 2.0 - 1.0));
        diffuseColor.a = (0.72 + 0.26 * aeration) * sideFeather;`
      );
  };
  mat.customProgramCacheKey = () => 'waterfall_cascade_v1';

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  return { mesh, geometry: geo, material: mat };
}

function createDisplacedBasaltRock(
  radius: number,
  seed: number,
  scaleX: number,
  scaleY: number,
  scaleZ: number
): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(radius, 2);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n =
      Math.sin(vx * 0.21 + seed) * 0.14 +
      Math.cos(vy * 0.34 - seed * 1.7) * 0.12 +
      Math.sin(vz * 0.27 + seed * 2.3) * 0.14;
    const f = 1 + n;
    pos.setXYZ(i, vx * f * scaleX, vy * f * scaleY, vz * f * scaleZ);
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function createInlandWaterSystem(isSoftwareGl: boolean): InlandWaterSystem {
  const group = new THREE.Group();
  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const materialsToDispose: THREE.Material[] = [];

  const waterTime = { value: 0 };
  const freshwaterMat = createFreshwaterMaterial(waterTime, isSoftwareGl);
  materialsToDispose.push(freshwaterMat);

  // 1. Upper NW Lake Surface (y = 42.0m)
  const upperLakeGeo = buildLakeDiskGeometry(
    UPPER_LAKE_DEF.cx,
    UPPER_LAKE_DEF.cz,
    UPPER_LAKE_DEF.waterY,
    370,
    320,
    14,
    48,
    0.05
  );
  geometriesToDispose.push(upperLakeGeo);
  const upperLakeMesh = new THREE.Mesh(upperLakeGeo, freshwaterMat);
  upperLakeMesh.receiveShadow = true;
  group.add(upperLakeMesh);

  // 2. Forest Lake Surface (y = 18.5m)
  const forestLakeGeo = buildLakeDiskGeometry(
    FOREST_LAKE_DEF.cx,
    FOREST_LAKE_DEF.cz,
    FOREST_LAKE_DEF.waterY,
    495,
    365,
    16,
    52,
    0.06
  );
  geometriesToDispose.push(forestLakeGeo);
  const forestLakeMesh = new THREE.Mesh(forestLakeGeo, freshwaterMat);
  forestLakeMesh.receiveShadow = true;
  group.add(forestLakeMesh);

  // 3. Waterfall Plunge Pool Surface (y = 21.2m)
  const plungePoolGeo = buildLakeDiskGeometry(
    WATERFALL_DEF.plungeX,
    WATERFALL_DEF.plungeZ,
    WATERFALL_DEF.plungeWaterY,
    108,
    108,
    12,
    40,
    0.85,
    true
  );
  geometriesToDispose.push(plungePoolGeo);
  const plungePoolMesh = new THREE.Mesh(plungePoolGeo, freshwaterMat);
  plungePoolMesh.receiveShadow = true;
  group.add(plungePoolMesh);

  // 4. Upper River Reach (Upper Lake -> Waterfall Crest) & Lower River Reach (Plunge Pool -> Delta Estuary)
  const upperSlices = sampleRiverRange(0, 0.0, 1, WATERFALL_DEF.crestT, 16);
  const upperRiverGeo = buildRiverRibbonGeometry(upperSlices);
  geometriesToDispose.push(upperRiverGeo);
  const upperRiverMesh = new THREE.Mesh(upperRiverGeo, freshwaterMat);
  upperRiverMesh.receiveShadow = true;
  group.add(upperRiverMesh);

  const lowerSlices = sampleRiverRange(1, WATERFALL_DEF.baseT, RIVER_POINTS.length - 2, 0.5, 18);
  const lowerRiverGeo = buildRiverRibbonGeometry(lowerSlices);
  geometriesToDispose.push(lowerRiverGeo);
  const lowerRiverMesh = new THREE.Mesh(lowerRiverGeo, freshwaterMat);
  lowerRiverMesh.receiveShadow = true;
  group.add(lowerRiverMesh);

  // 5. Waterfall Cascade Curtain + Sculpted Wet Basalt Gorge Buttresses
  const cascade = buildWaterfallCascadeMesh(waterTime, isSoftwareGl);
  geometriesToDispose.push(cascade.geometry);
  materialsToDispose.push(cascade.material);
  group.add(cascade.mesh);

  const wetBasaltMat = new THREE.MeshStandardMaterial({
    color: 0x353c44,
    roughness: 0.36,
    metalness: 0.1,
  });
  materialsToDispose.push(wetBasaltMat);

  const crestX = WATERFALL_DEF.crestX;
  const crestZ = WATERFALL_DEF.crestZ;
  const plungeX = WATERFALL_DEF.plungeX - 4;
  const plungeZ = WATERFALL_DEF.plungeZ - 10;
  const dx = plungeX - crestX;
  const dz = plungeZ - crestZ;
  const len = Math.hypot(dx, dz) || 1;
  const fwdX = dx / len;
  const fwdZ = dz / len;
  const rightX = -fwdZ;
  const rightZ = fwdX;

  const cliffSpecs: Array<{
    fwdOff: number;
    latOff: number;
    yBase: number;
    r: number;
    sx: number;
    sy: number;
    sz: number;
    seed: number;
  }> = [
    // Solid cliff backing behind falling water sheet
    { fwdOff: 8, latOff: 0, yBase: 20.5, r: 16, sx: 1.85, sy: 0.65, sz: 0.8, seed: 1.2 },
    // Left flanking basalt gorge crags
    { fwdOff: 6, latOff: -28, yBase: 22.0, r: 12, sx: 1.15, sy: 1.05, sz: 1.25, seed: 2.4 },
    { fwdOff: 22, latOff: -33, yBase: 19.5, r: 13, sx: 1.25, sy: 0.95, sz: 1.15, seed: 3.7 },
    { fwdOff: -6, latOff: -25, yBase: 26.5, r: 9, sx: 1.1, sy: 0.8, sz: 1.1, seed: 4.1 },
    // Right flanking basalt gorge crags
    { fwdOff: 6, latOff: 28, yBase: 22.0, r: 12, sx: 1.15, sy: 1.05, sz: 1.25, seed: 5.3 },
    { fwdOff: 22, latOff: 33, yBase: 19.5, r: 13, sx: 1.25, sy: 0.95, sz: 1.15, seed: 6.8 },
    { fwdOff: -6, latOff: 25, yBase: 26.5, r: 9, sx: 1.1, sy: 0.8, sz: 1.1, seed: 7.5 },
  ];

  for (const spec of cliffSpecs) {
    const rockGeo = createDisplacedBasaltRock(spec.r, spec.seed, spec.sx, spec.sy, spec.sz);
    geometriesToDispose.push(rockGeo);
    const rockMesh = new THREE.Mesh(rockGeo, wetBasaltMat);
    rockMesh.position.set(
      crestX + fwdX * spec.fwdOff + rightX * spec.latOff,
      spec.yBase,
      crestZ + fwdZ * spec.fwdOff + rightZ * spec.latOff
    );
    rockMesh.rotation.y = Math.atan2(fwdX, fwdZ);
    rockMesh.castShadow = !isSoftwareGl;
    rockMesh.receiveShadow = true;
    group.add(rockMesh);
  }

  // 6. Plunge Pool Mist / Spray Particles (InstancedMesh, zero per-frame allocations)
  const MIST_COUNT = 64;
  const mistGeo = new THREE.IcosahedronGeometry(1.0, 1);
  geometriesToDispose.push(mistGeo);
  const mistMat = new THREE.MeshStandardMaterial({
    color: 0xf1f8fc,
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  materialsToDispose.push(mistMat);

  const mistMesh = new THREE.InstancedMesh(mistGeo, mistMat, MIST_COUNT);
  mistMesh.frustumCulled = false;
  mistMesh.renderOrder = 3;
  group.add(mistMesh);

  const mistLife = new Float32Array(MIST_COUNT);
  const mistLateral = new Float32Array(MIST_COUNT);
  const mistDriftFwd = new Float32Array(MIST_COUNT);
  const mistSpeed = new Float32Array(MIST_COUNT);
  const mistBaseScale = new Float32Array(MIST_COUNT);

  for (let i = 0; i < MIST_COUNT; i++) {
    mistLife[i] = (i / MIST_COUNT) % 1;
    mistLateral[i] = (((i * 37) % 100) / 100 - 0.5) * 44.0;
    mistDriftFwd[i] = (((i * 53) % 100) / 100 - 0.25) * 18.0;
    mistSpeed[i] = 0.42 + ((i * 19) % 23) * 0.018;
    mistBaseScale[i] = 2.6 + ((i * 13) % 17) * 0.24;
  }

  const updateMist = (dt: number) => {
    for (let i = 0; i < MIST_COUNT; i++) {
      mistLife[i] = (mistLife[i] + dt * mistSpeed[i]) % 1.0;
      const t = mistLife[i];
      const rise = Math.sin(t * Math.PI * 0.85) * 7.8;
      const spread = 1 + t * 0.95;
      const scale = mistBaseScale[i] * (0.45 + 1.15 * Math.sin(t * Math.PI));

      _mistPos.set(
        plungeX + rightX * mistLateral[i] * spread + fwdX * mistDriftFwd[i] * t,
        WATERFALL_DEF.plungeWaterY + 0.4 + rise,
        plungeZ + rightZ * mistLateral[i] * spread + fwdZ * mistDriftFwd[i] * t
      );
      _mistScale.set(scale * 1.25, scale * 0.78, scale * 1.25);
      _mistMatrix.compose(_mistPos, _mistQuat, _mistScale);
      mistMesh.setMatrixAt(i, _mistMatrix);
    }
    mistMesh.instanceMatrix.needsUpdate = true;
  };
  updateMist(0.016);

  const update = (dt: number) => {
    waterTime.value += dt;
    updateMist(dt);
  };

  const dispose = () => {
    geometriesToDispose.forEach((g) => g.dispose());
    materialsToDispose.forEach((m) => m.dispose());
  };

  return {
    group,
    update,
    dispose,
  };
}
