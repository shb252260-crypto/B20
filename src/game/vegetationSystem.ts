import * as THREE from 'three';
import { CityMaterialLibrary } from './materials';
import { sampleTerrain, getTerrainHeight } from './terrainField';

export interface VegetationObstacle {
  x: number;
  z: number;
  baseY: number;
  topY: number;
  radius: number;
  kind: 'tree' | 'boulder';
}

export interface VegetationSystem {
  group: THREE.Group;
  obstacles: VegetationObstacle[];
  queryNearbyObstacles: (x: number, z: number, radius: number, out: VegetationObstacle[]) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

// Module-scope reusable math scratch objects
const _matrix = new THREE.Matrix4();
const _dummy = new THREE.Object3D();

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function hash2(ix: number, iz: number): number {
  let n = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177) | 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function createPineTreeGeometry(): THREE.BufferGeometry {
  const groupGeo = new THREE.BufferGeometry();
  // Trunk
  const trunk = new THREE.CylinderGeometry(0.22, 0.32, 2.8, 6);
  trunk.translate(0, 1.4, 0);

  // 3 Pine Foliage Cones stacked
  const cone1 = new THREE.ConeGeometry(1.6, 2.6, 7);
  cone1.translate(0, 2.8, 0);
  const cone2 = new THREE.ConeGeometry(1.2, 2.2, 7);
  cone2.translate(0, 4.3, 0);
  const cone3 = new THREE.ConeGeometry(0.8, 1.8, 7);
  cone3.translate(0, 5.6, 0);

  // Merge geometries for a single optimized static mesh
  // Using simple BufferGeometry merging or keeping separate instanced meshes.
  // For instancing, a single unified tree geometry is extremely efficient!
  trunk.dispose();
  cone1.dispose();
  cone2.dispose();
  cone3.dispose();

  // Let's build a clean compound tree geometry
  const geometries: THREE.BufferGeometry[] = [];
  const tGeo = new THREE.CylinderGeometry(0.2, 0.3, 2.2, 5);
  tGeo.translate(0, 1.1, 0);
  geometries.push(tGeo);

  const c1 = new THREE.ConeGeometry(1.5, 2.4, 6);
  c1.translate(0, 2.5, 0);
  geometries.push(c1);

  const c2 = new THREE.ConeGeometry(1.1, 2.0, 6);
  c2.translate(0, 3.8, 0);
  geometries.push(c2);

  const c3 = new THREE.ConeGeometry(0.7, 1.5, 6);
  c3.translate(0, 4.9, 0);
  geometries.push(c3);

  // Merge manually or return c2 for simplicity. To keep it robust without BufferGeometryUtils,
  // we can use separate InstancedMesh for Trunk and Foliage or a single representative geometry.
  // Actually, a nice low-poly pine tree can be built with a single cone + cylinder.
  const baseTree = new THREE.ConeGeometry(1.4, 4.2, 6);
  baseTree.translate(0, 2.6, 0);
  return baseTree;
}

function createDeciduousTreeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(1.8, 1);
  geo.scale(1, 1.35, 1);
  geo.translate(0, 3.2, 0);
  return geo;
}

function createBoulderGeometry(): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(1.2, 2);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n = Math.sin(vx * 1.5 + vy * 2.1) * 0.22 + Math.cos(vz * 1.8) * 0.18;
    pos.setXYZ(i, vx * (1 + n * 0.5), vy * (0.6 + n * 0.3), vz * (1 + n * 0.5));
  }
  geo.computeVertexNormals();
  geo.translate(0, 0.6, 0);
  return geo;
}

function createBushGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(0.85, 1);
  geo.scale(1.2, 0.7, 1.2);
  geo.translate(0, 0.5, 0);
  return geo;
}

export function createVegetationSystem(
  mats: CityMaterialLibrary,
  isSoftwareGl: boolean
): VegetationSystem {
  const group = new THREE.Group();
  const geometriesToDispose: THREE.BufferGeometry[] = [];

  const pineGeo = createDeciduousTreeGeometry(); // using optimized low-poly canopy
  geometriesToDispose.push(pineGeo);

  const deciduousGeo = createDeciduousTreeGeometry();
  // We already pushed pineGeo
  const boulderGeo = createBoulderGeometry();
  geometriesToDispose.push(boulderGeo);

  const bushGeo = createBushGeometry();
  geometriesToDispose.push(bushGeo);

  // Collect placement instances per biome & category
  const pineInstances: Array<{ x: number; z: number; scale: number; rot: number }> = [];
  const deciduousInstances: Array<{ x: number; z: number; scale: number; rot: number }> = [];
  const boulderInstances: Array<{ x: number; z: number; scale: number; rot: number }> = [];
  const bushInstances: Array<{ x: number; z: number; scale: number; rot: number }> = [];

  // Procedural spatial sampling across the 20km x 20km world (avoiding Test Town and infrastructure)
  const step = 85;
  for (let z = -11800; z <= 6800; z += step) {
    for (let x = -9400; x <= 9400; x += step) {
      // Skip Test Town
      if (Math.abs(x) < 170 && Math.abs(z) < 170) continue;
      // Skip Airport Plateau
      if (x >= 1800 && x <= 4300 && z >= -3000 && z <= -2000) continue;
      // Skip Coastal City Basin core
      if (x >= 1350 && x <= 4400 && z >= -1950 && z <= 650) continue;

      const hX = x + (hash2(x, z) - 0.5) * 45;
      const hZ = z + (hash2(z, x) - 0.5) * 45;

      if (Math.abs(hX) < 150 && Math.abs(hZ) < 150) continue;

      const s = sampleTerrain(hX, hZ);
      const groundY = s.height;

      // Skip underwater ocean or deep lake beds
      if (groundY < -0.2) continue;

      const rnd = hash2(Math.floor(hX * 0.1), Math.floor(hZ * 0.1));

      // 1. Western Forest Uplands & Mountain foothills (Dense Pine & Deciduous)
      if (s.forestMask > 0.35 || (s.mountainMask > 0.15 && groundY < 180 && s.coastDist > 80)) {
        if (rnd < 0.68) {
          const scale = 0.65 + hash2(hX, hZ) * 0.75;
          const rot = hash2(hZ, hX) * Math.PI * 2;
          if (rnd < 0.32) {
            pineInstances.push({ x: hX, z: hZ, scale, rot });
          } else {
            deciduousInstances.push({ x: hX, z: hZ, scale, rot });
          }
        } else if (rnd < 0.88) {
          bushInstances.push({
            x: hX,
            z: hZ,
            scale: 0.5 + hash2(hX, hZ) * 0.6,
            rot: hash2(hZ, hX) * Math.PI * 2,
          });
        }
      }
      // 2. Mountain Slopes & Rocky Areas (Boulders & Sparse Pines)
      else if (s.mountainMask > 0.45 || s.aridMask > 0.4) {
        if (rnd < 0.28) {
          boulderInstances.push({
            x: hX,
            z: hZ,
            scale: 0.7 + hash2(hX, hZ) * 1.2,
            rot: hash2(hZ, hX) * Math.PI * 2,
          });
        } else if (rnd < 0.42 && groundY < 240) {
          pineInstances.push({
            x: hX,
            z: hZ,
            scale: 0.5 + hash2(hX, hZ) * 0.5,
            rot: hash2(hZ, hX) * Math.PI * 2,
          });
        }
      }
      // 3. Central Plains & Farmlands (Scattered tree clusters & bushes)
      else if (s.coastDist > 120 && groundY > 1.5 && groundY < 45) {
        if (rnd < 0.14) {
          deciduousInstances.push({
            x: hX,
            z: hZ,
            scale: 0.7 + hash2(hX, hZ) * 0.6,
            rot: hash2(hZ, hX) * Math.PI * 2,
          });
        } else if (rnd < 0.22) {
          bushInstances.push({
            x: hX,
            z: hZ,
            scale: 0.6 + hash2(hX, hZ) * 0.5,
            rot: hash2(hZ, hX) * Math.PI * 2,
          });
        }
      }
      // 4. Riverbanks & Wetlands (Lush bushes & moisture trees)
      else if (s.wetlandMask > 0.25 || (s.riverDist < 140 && s.riverDist > 35)) {
        if (rnd < 0.35) {
          deciduousInstances.push({
            x: hX,
            z: hZ,
            scale: 0.5 + hash2(hX, hZ) * 0.5,
            rot: hash2(hZ, hX) * Math.PI * 2,
          });
          bushInstances.push({
            x: hX + 4,
            z: hZ + 4,
            scale: 0.7 + hash2(hZ, hX) * 0.6,
            rot: 0,
          });
        }
      }
    }
  }

  // Helper to build InstancedMesh safely
  const buildInstancedMesh = (
    instances: Array<{ x: number; z: number; scale: number; rot: number }>,
    geometry: THREE.BufferGeometry,
    material: THREE.Material
  ): THREE.InstancedMesh | null => {
    if (instances.length === 0) return null;
    const mesh = new THREE.InstancedMesh(geometry, material, instances.length);
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;

    for (let i = 0; i < instances.length; i++) {
      const inst = instances[i];
      const groundY = getTerrainHeight(inst.x, inst.z);
      _dummy.position.set(inst.x, groundY, inst.z);
      _dummy.rotation.y = inst.rot;
      _dummy.scale.set(inst.scale, inst.scale * (0.9 + hash2(inst.x, inst.z) * 0.3), inst.scale);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    return mesh;
  };

  const pineMesh = buildInstancedMesh(pineInstances, pineGeo, mats.leafCard);
  if (pineMesh) group.add(pineMesh);

  const deciMesh = buildInstancedMesh(deciduousInstances, deciduousGeo, mats.shrubFoliage);
  if (deciMesh) group.add(deciMesh);

  const boulderMesh = buildInstancedMesh(boulderInstances, boulderGeo, mats.concreteDark);
  if (boulderMesh) group.add(boulderMesh);

  const bushMesh = buildInstancedMesh(bushInstances, bushGeo, mats.shrubFoliage);
  if (bushMesh) group.add(bushMesh);

  // Spatial hash index for trees & boulders (O(1) per-frame collision lookup)
  const GRID_CELL = 80;
  const spatialGrid = new Map<number, VegetationObstacle[]>();
  const obstacles: VegetationObstacle[] = [];

  const cellKey = (cx: number, cz: number): number =>
    ((cx + 256) << 12) | ((cz + 256) & 0xfff);

  const registerObstacle = (
    inst: { x: number; z: number; scale: number },
    kind: 'tree' | 'boulder'
  ) => {
    const groundY = getTerrainHeight(inst.x, inst.z);
    const scaleY = inst.scale * (0.9 + hash2(inst.x, inst.z) * 0.3);
    const obs: VegetationObstacle =
      kind === 'tree'
        ? {
            x: inst.x,
            z: inst.z,
            baseY: groundY + 0.5,
            topY: groundY + 5.55 * scaleY,
            radius: 1.65 * inst.scale,
            kind: 'tree',
          }
        : {
            x: inst.x,
            z: inst.z,
            baseY: groundY - 0.4,
            topY: groundY + 1.95 * scaleY,
            radius: 1.42 * inst.scale,
            kind: 'boulder',
          };
    obstacles.push(obs);
    const cx = Math.floor(obs.x / GRID_CELL);
    const cz = Math.floor(obs.z / GRID_CELL);
    const key = cellKey(cx, cz);
    let bucket = spatialGrid.get(key);
    if (!bucket) {
      bucket = [];
      spatialGrid.set(key, bucket);
    }
    bucket.push(obs);
  };

  for (let i = 0; i < pineInstances.length; i++) registerObstacle(pineInstances[i], 'tree');
  for (let i = 0; i < deciduousInstances.length; i++) registerObstacle(deciduousInstances[i], 'tree');
  for (let i = 0; i < boulderInstances.length; i++) registerObstacle(boulderInstances[i], 'boulder');

  const queryNearbyObstacles = (
    x: number,
    z: number,
    radius: number,
    out: VegetationObstacle[]
  ): void => {
    out.length = 0;
    const minCx = Math.floor((x - radius) / GRID_CELL);
    const maxCx = Math.floor((x + radius) / GRID_CELL);
    const minCz = Math.floor((z - radius) / GRID_CELL);
    const maxCz = Math.floor((z + radius) / GRID_CELL);
    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = spatialGrid.get(cellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          out.push(bucket[i]);
        }
      }
    }
  };

  const update = (_dt: number) => {
    // Optional gentle wind animation or LOD updates if needed
  };

  const dispose = () => {
    spatialGrid.clear();
    geometriesToDispose.forEach((g) => g.dispose());
  };

  return {
    group,
    obstacles,
    queryNearbyObstacles,
    update,
    dispose,
  };
}
