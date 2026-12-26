import * as THREE from 'three';
import {
  evaluateRiverCorridor,
  getTerrainBiomeWeights,
  getTerrainHeight,
  getTerrainSlope,
  OCEAN_LEVEL,
  WORLD_AREA_BOUNDS,
} from './terrainField';

export interface WorldTerrainSystem {
  group: THREE.Group;
  update: (focusX: number, focusZ: number, dt: number) => void;
  setOceanClearcoat: (clearcoat: number) => void;
  sampleSurfaceHeight: (x: number, z: number) => number | null;
  getChunkStats: () => { totalChunks: number; nearChunks: number; midChunks: number; farChunks: number };
  dispose: () => void;
}

const CHUNK_SIZE = 500;
// Adaptive LOD radii calibrated for Android GPU/CPU budgets (~5-9 LOD0 chunks instead of ~14)
const NEAR_RADIUS = 720;
const MID_RADIUS = 2400;

type LodLevel = 0 | 1 | 2; // 0 = Near (64x64), 1 = Mid (24x24), 2 = Far (8x8)

const LOD_SEGMENTS: Record<LodLevel, number> = {
  0: 64,
  1: 24,
  2: 8,
};

const LOD_SKIRT_DROP: Record<LodLevel, number> = {
  0: 14,
  1: 24,
  2: 42,
};

// Palette linear RGB helpers (calibrated for ACESFilmicToneMapping + SRGBColorSpace)
const COL_GRASS = new THREE.Color(0x4f7f3e);
const COL_FOREST_FLOOR = new THREE.Color(0x2d4d2a);
const COL_RURAL_SOIL = new THREE.Color(0x6e6043);
const COL_BEACH_SAND = new THREE.Color(0xd9c79c);
const COL_DRY_SAND = new THREE.Color(0xc29763);
const COL_ROCK_CLIFF = new THREE.Color(0x61676e);
const COL_WETLAND_MUD = new THREE.Color(0x3f4a33);
const COL_ALPINE_STONE = new THREE.Color(0x889099);

function buildChunkGeometry(
  originX: number,
  originZ: number,
  size: number,
  segments: number,
  skirtDrop: number
): THREE.BufferGeometry {
  const n = segments + 1;
  const surfaceVertCount = n * n;
  // 4 perimeter edges * n vertices each for downward seam-sealing skirts
  const skirtVertCount = n * 4;
  const totalVerts = surfaceVertCount + skirtVertCount;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);

  const step = size / segments;
  const gradScale = Math.max(1.5, step * 0.45);

  // Fill top terrain grid
  for (let iz = 0; iz <= segments; iz++) {
    const wz = originZ + iz * step;
    for (let ix = 0; ix <= segments; ix++) {
      const wx = originX + ix * step;
      const idx = iz * n + ix;
      const p3 = idx * 3;

      const y = getTerrainHeight(wx, wz);
      const hL = getTerrainHeight(wx - gradScale, wz);
      const hR = getTerrainHeight(wx + gradScale, wz);
      const hD = getTerrainHeight(wx, wz - gradScale);
      const hU = getTerrainHeight(wx, wz + gradScale);

      const nx = hL - hR;
      const ny = 2 * gradScale;
      const nz = hD - hU;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      positions[p3] = wx;
      positions[p3 + 1] = y;
      positions[p3 + 2] = wz;

      normals[p3] = nx * invLen;
      normals[p3 + 1] = ny * invLen;
      normals[p3 + 2] = nz * invLen;

      const slopeTan = getTerrainSlope(wx, wz).slopeTan;
      const w = getTerrainBiomeWeights(wx, wz, slopeTan);

      const r =
        COL_GRASS.r * w.grass +
        COL_FOREST_FLOOR.r * w.forestFloor +
        COL_RURAL_SOIL.r * w.ruralSoil +
        COL_BEACH_SAND.r * w.beachSand +
        COL_DRY_SAND.r * w.drySand +
        COL_ROCK_CLIFF.r * w.rockCliff +
        COL_WETLAND_MUD.r * w.wetlandMud +
        COL_ALPINE_STONE.r * w.alpineStone;

      const g =
        COL_GRASS.g * w.grass +
        COL_FOREST_FLOOR.g * w.forestFloor +
        COL_RURAL_SOIL.g * w.ruralSoil +
        COL_BEACH_SAND.g * w.beachSand +
        COL_DRY_SAND.g * w.drySand +
        COL_ROCK_CLIFF.g * w.rockCliff +
        COL_WETLAND_MUD.g * w.wetlandMud +
        COL_ALPINE_STONE.g * w.alpineStone;

      const b =
        COL_GRASS.b * w.grass +
        COL_FOREST_FLOOR.b * w.forestFloor +
        COL_RURAL_SOIL.b * w.ruralSoil +
        COL_BEACH_SAND.b * w.beachSand +
        COL_DRY_SAND.b * w.drySand +
        COL_ROCK_CLIFF.b * w.rockCliff +
        COL_WETLAND_MUD.b * w.wetlandMud +
        COL_ALPINE_STONE.b * w.alpineStone;

      colors[p3] = r;
      colors[p3 + 1] = g;
      colors[p3 + 2] = b;
    }
  }

  // Copy perimeter vertices down for seam-sealing vertical skirts
  const copySkirtVert = (srcIdx: number, dstIdx: number) => {
    const s3 = srcIdx * 3;
    const d3 = dstIdx * 3;
    positions[d3] = positions[s3];
    positions[d3 + 1] = positions[s3 + 1] - skirtDrop;
    positions[d3 + 2] = positions[s3 + 2];

    normals[d3] = normals[s3];
    normals[d3 + 1] = normals[s3 + 1];
    normals[d3 + 2] = normals[s3 + 2];

    colors[d3] = colors[s3] * 0.85;
    colors[d3 + 1] = colors[s3 + 1] * 0.85;
    colors[d3 + 2] = colors[s3 + 2] * 0.85;
  };

  const northSkirtOffset = surfaceVertCount;
  const southSkirtOffset = surfaceVertCount + n;
  const westSkirtOffset = surfaceVertCount + n * 2;
  const eastSkirtOffset = surfaceVertCount + n * 3;

  for (let i = 0; i < n; i++) {
    copySkirtVert(i, northSkirtOffset + i); // iz = 0
    copySkirtVert(segments * n + i, southSkirtOffset + i); // iz = segments
    copySkirtVert(i * n, westSkirtOffset + i); // ix = 0
    copySkirtVert(i * n + segments, eastSkirtOffset + i); // ix = segments
  }

  const surfaceQuadCount = segments * segments;
  const skirtQuadCount = segments * 4;
  const indices = new Uint32Array((surfaceQuadCount + skirtQuadCount) * 6);
  let ptr = 0;

  for (let iz = 0; iz < segments; iz++) {
    for (let ix = 0; ix < segments; ix++) {
      const a = iz * n + ix;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }

  // North skirt (faces -Z)
  for (let i = 0; i < segments; i++) {
    const topA = i;
    const topB = i + 1;
    const botA = northSkirtOffset + i;
    const botB = northSkirtOffset + i + 1;
    indices[ptr++] = topA;
    indices[ptr++] = topB;
    indices[ptr++] = botA;
    indices[ptr++] = topB;
    indices[ptr++] = botB;
    indices[ptr++] = botA;
  }

  // South skirt (faces +Z)
  for (let i = 0; i < segments; i++) {
    const topA = segments * n + i;
    const topB = topA + 1;
    const botA = southSkirtOffset + i;
    const botB = southSkirtOffset + i + 1;
    indices[ptr++] = topA;
    indices[ptr++] = botA;
    indices[ptr++] = topB;
    indices[ptr++] = topB;
    indices[ptr++] = botA;
    indices[ptr++] = botB;
  }

  // West skirt (faces -X)
  for (let i = 0; i < segments; i++) {
    const topA = i * n;
    const topB = (i + 1) * n;
    const botA = westSkirtOffset + i;
    const botB = westSkirtOffset + i + 1;
    indices[ptr++] = topA;
    indices[ptr++] = botA;
    indices[ptr++] = topB;
    indices[ptr++] = topB;
    indices[ptr++] = botA;
    indices[ptr++] = botB;
  }

  // East skirt (faces +X)
  for (let i = 0; i < segments; i++) {
    const topA = i * n + segments;
    const topB = (i + 1) * n + segments;
    const botA = eastSkirtOffset + i;
    const botB = eastSkirtOffset + i + 1;
    indices[ptr++] = topA;
    indices[ptr++] = topB;
    indices[ptr++] = botA;
    indices[ptr++] = topB;
    indices[ptr++] = botB;
    indices[ptr++] = botA;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function createTerrainMaterial(oceanUniformTime: { value: number }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOceanTime = oceanUniformTime;
    shader.uniforms.uOceanLevel = { value: OCEAN_LEVEL };

    shader.vertexShader =
      `varying vec3 vTerrainWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader =
      `varying vec3 vTerrainWorldPos;
      uniform float uOceanTime;
      uniform float uOceanLevel;
      float terrainHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float terrainNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(terrainHash(i), terrainHash(i + vec2(1.0, 0.0)), u.x),
          mix(terrainHash(i + vec2(0.0, 1.0)), terrainHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }\n` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float macroGrain = terrainNoise(vTerrainWorldPos.xz * 0.035);
        float midGrain = terrainNoise(vTerrainWorldPos.xz * 0.19);
        float microGrain = terrainNoise(vTerrainWorldPos.xz * 1.15);
        float grainMod = 0.86 + macroGrain * 0.14 + midGrain * 0.09 + microGrain * 0.05;
        diffuseColor.rgb *= grainMod;

        // Underwater seabed caustic shimmer & marine depth tint below sea level
        float depthUnder = max(0.0, uOceanLevel - vTerrainWorldPos.y);
        if (depthUnder > 0.02) {
          float subMask = smoothstep(0.02, 1.2, depthUnder);
          float lightReach = 1.0 - smoothstep(1.5, 22.0, depthUnder);
          float cWave1 = sin(vTerrainWorldPos.x * 0.62 + uOceanTime * 1.9 + sin(vTerrainWorldPos.z * 0.31));
          float cWave2 = cos(vTerrainWorldPos.z * 0.58 - uOceanTime * 1.55 + cos(vTerrainWorldPos.x * 0.27));
          float caustic = pow(clamp((cWave1 + cWave2) * 0.5 + 0.35, 0.0, 1.0), 3.0) * lightReach;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 0.88, 0.96), subMask * 0.45);
          diffuseColor.rgb += vec3(0.16, 0.34, 0.38) * caustic * subMask;
        }`
      );
  };
  mat.customProgramCacheKey = () => 'terrain_biome_micro_caustics_v2';
  return mat;
}

function buildCoastalOceanRectGeometry(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  segX: number,
  segZ: number,
  checkRiverCarve: boolean
): THREE.BufferGeometry {
  const nx = segX + 1;
  const vertCount = nx * (segZ + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const depths = new Float32Array(vertCount);

  for (let iz = 0; iz <= segZ; iz++) {
    const z = minZ + (iz / segZ) * (maxZ - minZ);
    for (let ix = 0; ix <= segX; ix++) {
      const x = minX + (ix / segX) * (maxX - minX);
      const idx = iz * nx + ix;
      const p3 = idx * 3;
      const seabed = getTerrainHeight(x, z);
      let waterDepth = Math.max(0, OCEAN_LEVEL - seabed);

      let y = seabed > 1.2 ? OCEAN_LEVEL - 0.85 : OCEAN_LEVEL;
      if (checkRiverCarve && z < -180 && Math.abs(x) < 1600) {
        const riverSample = evaluateRiverCorridor(x, z);
        if (
          riverSample.dist < riverSample.riverHalfWidth * 1.35 &&
          riverSample.bedTargetY > OCEAN_LEVEL + 0.04
        ) {
          y = OCEAN_LEVEL - 2.6;
          waterDepth = 0;
        }
      }

      positions[p3] = x;
      positions[p3 + 1] = y;
      positions[p3 + 2] = z;

      normals[p3] = 0;
      normals[p3 + 1] = 1;
      normals[p3 + 2] = 0;

      depths[idx] = waterDepth;
    }
  }

  const indices = new Uint32Array(segX * segZ * 6);
  let ptr = 0;
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * nx + ix;
      const b = a + 1;
      const c = a + nx;
      const d = c + 1;
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('aWaterDepth', new THREE.BufferAttribute(depths, 1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function createOceanMaterial(
  oceanUniformTime: { value: number },
  isSoftwareGl: boolean
): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x0f5f87,
    roughness: 0.14,
    metalness: 0.1,
    clearcoat: isSoftwareGl ? 0.3 : 0.9,
    clearcoatRoughness: 0.1,
    transparent: true,
    opacity: 0.93,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOceanTime = oceanUniformTime;

    shader.vertexShader =
      `attribute float aWaterDepth;
      uniform float uOceanTime;
      varying float vWaterDepth;
      varying vec3 vOceanWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vWaterDepth = aWaterDepth;
        vec3 wPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        float swellScale = clamp(aWaterDepth * 0.25, 0.0, 1.0);
        transformed.y += (sin(wPos.x * 0.06 + uOceanTime * 1.45) + cos(wPos.z * 0.055 - uOceanTime * 1.15)) * 0.065 * swellScale;
        vOceanWorldPos = wPos;`
      );

    shader.fragmentShader =
      `uniform float uOceanTime;
      varying float vWaterDepth;
      varying vec3 vOceanWorldPos;\n` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 shallowCol = vec3(0.14, 0.56, 0.62);
        vec3 midCol = vec3(0.06, 0.34, 0.50);
        vec3 deepCol = vec3(0.03, 0.15, 0.30);
        float shallowT = smoothstep(0.0, 2.6, vWaterDepth);
        float deepT = smoothstep(2.4, 14.0, vWaterDepth);
        vec3 waterCol = mix(shallowCol, midCol, shallowT);
        waterCol = mix(waterCol, deepCol, deepT);

        // Subtle animated shoreline foam & open-sea wave shimmer
        float shimmer = sin(vOceanWorldPos.x * 0.22 + uOceanTime * 2.1) * cos(vOceanWorldPos.z * 0.24 - uOceanTime * 1.7);
        float shoreLine = (1.0 - smoothstep(0.02, 0.65, vWaterDepth)) * step(0.01, vWaterDepth);
        float foamWave = smoothstep(0.25, 0.85, sin(vWaterDepth * 14.0 - uOceanTime * 2.4) * 0.5 + 0.5);
        waterCol = mix(waterCol, vec3(0.86, 0.94, 0.97), shoreLine * (0.38 + foamWave * 0.32));
        waterCol += vec3(0.03, 0.05, 0.06) * shimmer;

        diffuseColor.rgb = waterCol;
        diffuseColor.a = mix(0.68, 0.96, smoothstep(0.0, 1.8, vWaterDepth));`
      );
  };
  mat.customProgramCacheKey = () => 'coastal_ocean_depth_v1';
  return mat;
}

function buildOuterHorizonOcean(mat: THREE.Material): THREE.Mesh {
  // 4 non-overlapping outer pelagic quads beyond the 20x20 km coastal ocean rects out to +-28,000m
  // Guarantees zero double-alpha blending over coastal bay waters and zero void edges.
  const rects: Array<[number, number, number, number]> = [
    [-28000, 28000, 8200, 28000], // South open ocean horizon
    [-28000, -10800, -28000, 8200], // West horizon ocean
    [10800, 28000, -28000, 8200], // East horizon ocean
    [-10800, 10800, -28000, -13200], // Far north horizon ocean
  ];

  const positions = new Float32Array(rects.length * 4 * 3);
  const normals = new Float32Array(rects.length * 4 * 3);
  const depths = new Float32Array(rects.length * 4);
  const indices = new Uint16Array(rects.length * 6);

  for (let i = 0; i < rects.length; i++) {
    const [x0, x1, z0, z1] = rects[i];
    const vBase = i * 4;
    const pts: Array<[number, number]> = [
      [x0, z0],
      [x1, z0],
      [x0, z1],
      [x1, z1],
    ];
    for (let k = 0; k < 4; k++) {
      const vi = vBase + k;
      const p3 = vi * 3;
      positions[p3] = pts[k][0];
      positions[p3 + 1] = OCEAN_LEVEL;
      positions[p3 + 2] = pts[k][1];
      normals[p3] = 0;
      normals[p3 + 1] = 1;
      normals[p3 + 2] = 0;
      depths[vi] = 22.0;
    }
    const iBase = i * 6;
    indices[iBase] = vBase;
    indices[iBase + 1] = vBase + 2;
    indices[iBase + 2] = vBase + 1;
    indices[iBase + 3] = vBase + 1;
    indices[iBase + 4] = vBase + 2;
    indices[iBase + 5] = vBase + 3;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('aWaterDepth', new THREE.BufferAttribute(depths, 1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = false;
  return mesh;
}

export function createWorldTerrain(isSoftwareGl: boolean): WorldTerrainSystem {
  const group = new THREE.Group();
  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const materialsToDispose: THREE.Material[] = [];

  const oceanUniformTime = { value: 0 };
  const terrainMat = createTerrainMaterial(oceanUniformTime);
  materialsToDispose.push(terrainMat);

  const oceanMat = createOceanMaterial(oceanUniformTime, isSoftwareGl);
  materialsToDispose.push(oceanMat);

  // 1. Coastal & Barrier Seas covering full 20x20 km bounds with zero overlap
  const oceanZones: Array<[number, number, number, number, number, number, boolean]> = [
    [-10800, 10800, -800, 8200, 220, 96, true], // South Bay, Harbor, Islands & Southern Ocean
    [-10800, -4850, -13200, -800, 64, 120, false], // Western Barrier Sea
    [4850, 10800, -13200, -800, 64, 120, false], // Eastern Coral Sea
    [-4850, 4850, -13200, -9800, 92, 36, false], // Northern Arctic Strait
  ];
  for (const [x0, x1, z0, z1, sx, sz, riverCarve] of oceanZones) {
    const geo = buildCoastalOceanRectGeometry(x0, x1, z0, z1, sx, sz, riverCarve);
    geometriesToDispose.push(geo);
    const mesh = new THREE.Mesh(geo, oceanMat);
    mesh.receiveShadow = true;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }

  const outerOcean = buildOuterHorizonOcean(oceanMat);
  geometriesToDispose.push(outerOcean.geometry);
  outerOcean.updateMatrix();
  outerOcean.matrixAutoUpdate = false;
  group.add(outerOcean);

  // 2. Outer Distant Seabed & Silhouette Rim Skirts beyond 20x20 km bounds
  const rimConfigs: Array<{ x: number; z: number; w: number; d: number; sx: number; sz: number }> = [
    { x: -10000, z: -14500, w: 20000, d: 2000, sx: 24, sz: 4 },
    { x: -11800, z: -12500, w: 1800, d: 14000, sx: 4, sz: 16 },
    { x: 10000, z: -12500, w: 1800, d: 14000, sx: 4, sz: 16 },
  ];
  for (const rc of rimConfigs) {
    // Use buildChunkGeometry helper generalized for non-square outer rim silhouette bands
    const nx = rc.sx + 1;
    const nz = rc.sz + 1;
    const positions = new Float32Array(nx * nz * 3);
    const normals = new Float32Array(nx * nz * 3);
    const colors = new Float32Array(nx * nz * 3);
    for (let iz = 0; iz <= rc.sz; iz++) {
      const wz = rc.z + (iz / rc.sz) * rc.d;
      for (let ix = 0; ix <= rc.sx; ix++) {
        const wx = rc.x + (ix / rc.sx) * rc.w;
        const p3 = (iz * nx + ix) * 3;
        positions[p3] = wx;
        positions[p3 + 1] = getTerrainHeight(wx, wz);
        positions[p3 + 2] = wz;
        normals[p3] = 0;
        normals[p3 + 1] = 1;
        normals[p3 + 2] = 0;
        const w = getTerrainBiomeWeights(wx, wz, 0.35);
        colors[p3] = COL_GRASS.r * w.grass + COL_ROCK_CLIFF.r * w.rockCliff + COL_ALPINE_STONE.r * w.alpineStone + COL_DRY_SAND.r * w.drySand + COL_FOREST_FLOOR.r * w.forestFloor;
        colors[p3 + 1] = COL_GRASS.g * w.grass + COL_ROCK_CLIFF.g * w.rockCliff + COL_ALPINE_STONE.g * w.alpineStone + COL_DRY_SAND.g * w.drySand + COL_FOREST_FLOOR.g * w.forestFloor;
        colors[p3 + 2] = COL_GRASS.b * w.grass + COL_ROCK_CLIFF.b * w.rockCliff + COL_ALPINE_STONE.b * w.alpineStone + COL_DRY_SAND.b * w.drySand + COL_FOREST_FLOOR.b * w.forestFloor;
      }
    }
    const indices = new Uint32Array(rc.sx * rc.sz * 6);
    let ptr = 0;
    for (let iz = 0; iz < rc.sz; iz++) {
      for (let ix = 0; ix < rc.sx; ix++) {
        const a = iz * nx + ix;
        const b = a + 1;
        const c = a + nx;
        const d = c + 1;
        indices[ptr++] = a;
        indices[ptr++] = c;
        indices[ptr++] = b;
        indices[ptr++] = b;
        indices[ptr++] = c;
        indices[ptr++] = d;
      }
    }
    const rimGeo = new THREE.BufferGeometry();
    rimGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    rimGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    rimGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    rimGeo.setIndex(new THREE.BufferAttribute(indices, 1));
    rimGeo.computeVertexNormals();
    rimGeo.computeBoundingBox();
    rimGeo.computeBoundingSphere();
    geometriesToDispose.push(rimGeo);

    const rimMesh = new THREE.Mesh(rimGeo, terrainMat);
    rimMesh.receiveShadow = false;
    group.add(rimMesh);
  }

  // 3. 20x20 Multi-LOD Chunked Terrain Grid (500m x 500m chunks)
  interface TerrainChunk {
    cx: number;
    cz: number;
    originX: number;
    originZ: number;
    currentLod: LodLevel;
    targetLod: LodLevel;
    mesh: THREE.Mesh;
    farGeo: THREE.BufferGeometry;
    activeGeo: THREE.BufferGeometry;
  }

  const chunks: TerrainChunk[] = [];
  const cols = Math.round((WORLD_AREA_BOUNDS.maxX - WORLD_AREA_BOUNDS.minX) / CHUNK_SIZE);
  const rows = Math.round((WORLD_AREA_BOUNDS.maxZ - WORLD_AREA_BOUNDS.minZ) / CHUNK_SIZE);

  for (let row = 0; row < rows; row++) {
    const originZ = WORLD_AREA_BOUNDS.minZ + row * CHUNK_SIZE;
    const cz = originZ + CHUNK_SIZE * 0.5;
    for (let col = 0; col < cols; col++) {
      const originX = WORLD_AREA_BOUNDS.minX + col * CHUNK_SIZE;
      const cx = originX + CHUNK_SIZE * 0.5;
      const initDist = Math.hypot(cx, cz);

      // Synchronously generate Near/Mid chunks right around Test Town (0,0) and Far LOD everywhere else
      const initLod: LodLevel =
        initDist <= NEAR_RADIUS ? 0 : initDist <= 1850 ? 1 : 2;

      const farGeo = buildChunkGeometry(originX, originZ, CHUNK_SIZE, LOD_SEGMENTS[2], LOD_SKIRT_DROP[2]);
      const activeGeo =
        initLod === 2
          ? farGeo
          : buildChunkGeometry(
              originX,
              originZ,
              CHUNK_SIZE,
              LOD_SEGMENTS[initLod],
              LOD_SKIRT_DROP[initLod]
            );

      const mesh = new THREE.Mesh(activeGeo, terrainMat);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      group.add(mesh);

      chunks.push({
        cx,
        cz,
        originX,
        originZ,
        currentLod: initLod,
        targetLod: initLod,
        mesh,
        farGeo,
        activeGeo,
      });
    }
  }

  /**
   * O(1) zero-allocation barycentric triangle height query matching the exact
   * rendered vertex buffer and diagonal triangle split (a,c,b) / (b,c,d).
   */
  const sampleSurfaceHeight = (x: number, z: number): number | null => {
    if (
      x < WORLD_AREA_BOUNDS.minX ||
      x > WORLD_AREA_BOUNDS.maxX ||
      z < WORLD_AREA_BOUNDS.minZ ||
      z > WORLD_AREA_BOUNDS.maxZ
    ) {
      return null;
    }

    const col = Math.min(cols - 1, Math.max(0, Math.floor((x - WORLD_AREA_BOUNDS.minX) / CHUNK_SIZE)));
    const row = Math.min(rows - 1, Math.max(0, Math.floor((z - WORLD_AREA_BOUNDS.minZ) / CHUNK_SIZE)));
    const ch = chunks[row * cols + col];
    if (!ch) return null;

    const segments = LOD_SEGMENTS[ch.currentLod];
    const n = segments + 1;
    const step = CHUNK_SIZE / segments;

    const fx = (x - ch.originX) / step;
    const fz = (z - ch.originZ) / step;
    const ix = Math.min(segments - 1, Math.max(0, Math.floor(fx)));
    const iz = Math.min(segments - 1, Math.max(0, Math.floor(fz)));
    const u = Math.min(1, Math.max(0, fx - ix));
    const v = Math.min(1, Math.max(0, fz - iz));

    const posAttr = ch.activeGeo.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;

    const a = iz * n + ix;
    const b = a + 1;
    const c = a + n;
    const d = c + 1;

    const yA = arr[a * 3 + 1];
    const yB = arr[b * 3 + 1];
    const yC = arr[c * 3 + 1];
    if (u + v <= 1) {
      return yA * (1 - u - v) + yB * u + yC * v;
    }
    const yD = arr[d * 3 + 1];
    return yD + (1 - u) * (yC - yD) + (1 - v) * (yB - yD);
  };

  const pendingQueue: TerrainChunk[] = [];
  let lastEvalX = Infinity;
  let lastEvalZ = Infinity;

  const update = (focusX: number, focusZ: number, dt: number) => {
    oceanUniformTime.value += dt;

    // Ensure the single immediate contact chunk under the active focus is always high-detail LOD0
    if (
      focusX >= WORLD_AREA_BOUNDS.minX &&
      focusX <= WORLD_AREA_BOUNDS.maxX &&
      focusZ >= WORLD_AREA_BOUNDS.minZ &&
      focusZ <= WORLD_AREA_BOUNDS.maxZ
    ) {
      const fCol = Math.min(cols - 1, Math.max(0, Math.floor((focusX - WORLD_AREA_BOUNDS.minX) / CHUNK_SIZE)));
      const fRow = Math.min(rows - 1, Math.max(0, Math.floor((focusZ - WORLD_AREA_BOUNDS.minZ) / CHUNK_SIZE)));
      const focusChunk = chunks[fRow * cols + fCol];
      if (focusChunk && focusChunk.currentLod !== 0) {
        const nextGeo = buildChunkGeometry(
          focusChunk.originX,
          focusChunk.originZ,
          CHUNK_SIZE,
          LOD_SEGMENTS[0],
          LOD_SKIRT_DROP[0]
        );
        if (focusChunk.activeGeo !== focusChunk.farGeo) {
          focusChunk.activeGeo.dispose();
        }
        focusChunk.activeGeo = nextGeo;
        focusChunk.mesh.geometry = nextGeo;
        focusChunk.currentLod = 0;
        focusChunk.targetLod = 0;
      }
    }

    // Refresh target LODs only when focus moved meaningfully (>= 65m)
    if (Math.hypot(focusX - lastEvalX, focusZ - lastEvalZ) >= 65) {
      lastEvalX = focusX;
      lastEvalZ = focusZ;
      pendingQueue.length = 0;

      for (let i = 0; i < chunks.length; i++) {
        const ch = chunks[i];
        const d = Math.hypot(ch.cx - focusX, ch.cz - focusZ);
        const desired: LodLevel = d <= NEAR_RADIUS ? 0 : d <= MID_RADIUS ? 1 : 2;
        ch.targetLod = desired;

        if (desired !== ch.currentLod) {
          // Immediate zero-cost downgrade back to cached Far LOD to free high-res buffers cleanly
          if (desired === 2) {
            if (ch.activeGeo !== ch.farGeo) {
              ch.activeGeo.dispose();
            }
            ch.activeGeo = ch.farGeo;
            ch.mesh.geometry = ch.farGeo;
            ch.currentLod = 2;
          } else {
            pendingQueue.push(ch);
          }
        }
      }

      // Build closest needed chunks first
      pendingQueue.sort(
        (a, b) =>
          Math.hypot(a.cx - focusX, a.cz - focusZ) - Math.hypot(b.cx - focusX, b.cz - focusZ)
      );
    }

    // Frame-budgeted LOD upgrades (max 2 chunks or 2.5ms per frame so Android stays hitch-free)
    if (pendingQueue.length > 0) {
      const startMs = typeof performance !== 'undefined' ? performance.now() : 0;
      let builtCount = 0;
      while (pendingQueue.length > 0 && builtCount < 2) {
        const ch = pendingQueue.shift()!;
        if (ch.currentLod === ch.targetLod || ch.targetLod === 2) continue;

        const nextGeo = buildChunkGeometry(
          ch.originX,
          ch.originZ,
          CHUNK_SIZE,
          LOD_SEGMENTS[ch.targetLod],
          LOD_SKIRT_DROP[ch.targetLod]
        );
        if (ch.activeGeo !== ch.farGeo) {
          ch.activeGeo.dispose();
        }
        ch.activeGeo = nextGeo;
        ch.mesh.geometry = nextGeo;
        ch.currentLod = ch.targetLod;
        builtCount++;

        if (typeof performance !== 'undefined' && performance.now() - startMs > 2.6) {
          break;
        }
      }
    }
  };

  const getChunkStats = () => {
    let nearChunks = 0;
    let midChunks = 0;
    let farChunks = 0;
    for (const ch of chunks) {
      if (ch.currentLod === 0) nearChunks++;
      else if (ch.currentLod === 1) midChunks++;
      else farChunks++;
    }
    return { totalChunks: chunks.length, nearChunks, midChunks, farChunks };
  };

  const dispose = () => {
    for (const ch of chunks) {
      ch.farGeo.dispose();
      if (ch.activeGeo !== ch.farGeo) {
        ch.activeGeo.dispose();
      }
    }
    geometriesToDispose.forEach((g) => g.dispose());
    materialsToDispose.forEach((m) => m.dispose());
  };

  const setOceanClearcoat = (clearcoat: number) => {
    oceanMat.clearcoat = isSoftwareGl ? Math.min(clearcoat, 0.35) : clearcoat;
  };

  return {
    group,
    update,
    setOceanClearcoat,
    sampleSurfaceHeight,
    getChunkStats,
    dispose,
  };
}
