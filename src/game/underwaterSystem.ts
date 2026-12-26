import * as THREE from 'three';
import { getTerrainHeight, OCEAN_LEVEL } from './terrainField';

export interface UnderwaterSystem {
  group: THREE.Group;
  update: (dt: number) => void;
  getCounts: () => { boulders: number; corals: number; kelp: number };
  dispose: () => void;
}

function hash2(ix: number, iz: number): number {
  let n = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177) | 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

interface ReefZone {
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  samples: number;
}

const REEF_ZONES: readonly ReefZone[] = [
  // 1. Immediately south of Test Town Harbor Seawall (instant underwater dive showcase!)
  { cx: 0, cz: 215, rx: 145, rz: 95, samples: 110 },
  // 2. Resort Harbor Island coastal reefs
  { cx: -500, cz: 1400, rx: 640, rz: 280, samples: 140 },
  // 3. Bridge Bay Shoals & Coastal City Harbor reefs
  { cx: 2600, cz: 920, rx: 520, rz: 240, samples: 110 },
  // 4. Southwest Sanctuary Reef
  { cx: -2700, cz: 1180, rx: 420, rz: 260, samples: 90 },
  // 5. Expanded Outer Southern Deep Atoll & Eastern Barrier Reefs
  { cx: -1200, cz: 4520, rx: 680, rz: 340, samples: 120 },
  { cx: 7400, cz: -880, rx: 560, rz: 320, samples: 95 },
  { cx: -7600, cz: -1450, rx: 560, rz: 320, samples: 95 },
];

export function createUnderwaterSystem(isSoftwareGl: boolean): UnderwaterSystem {
  const group = new THREE.Group();
  group.name = 'UnderwaterEcosystem';
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const uTime = { value: 0 };

  const boulderSpecs: Array<{ x: number; y: number; z: number; s: number; rot: number; col: number }> = [];
  const coralSpecs: Array<{ x: number; y: number; z: number; s: number; rot: number; col: number }> = [];
  const kelpSpecs: Array<{ x: number; y: number; z: number; s: number; sy: number; rot: number }> = [];

  for (let zi = 0; zi < REEF_ZONES.length; zi++) {
    const zone = REEF_ZONES[zi];
    for (let i = 0; i < zone.samples; i++) {
      const r1 = hash2(zi * 997 + i, 17);
      const r2 = hash2(i, zi * 733 + 53);
      const r3 = hash2(zi * 311 + i * 7, 91);
      const ang = r1 * Math.PI * 2;
      const distT = Math.sqrt(r2);
      const wx = zone.cx + Math.cos(ang) * zone.rx * distT;
      const wz = zone.cz + Math.sin(ang) * zone.rz * distT;

      // Never place inside Test Town seawall slab
      if (Math.abs(wx) < 115 && wz <= 116) continue;

      const seabedY = getTerrainHeight(wx, wz);
      const depth = OCEAN_LEVEL - seabedY;
      // Place benthic ecosystem strictly underwater (depth >= 1.1m down to -23m)
      if (depth < 1.1 || depth > 23.0) continue;

      if (r3 < 0.34) {
        boulderSpecs.push({
          x: wx,
          y: seabedY - 0.12,
          z: wz,
          s: 0.75 + hash2(i + 11, zi) * 1.65,
          rot: r1 * Math.PI * 2,
          col: r2,
        });
      } else if (r3 < 0.68 && depth < 16.5) {
        coralSpecs.push({
          x: wx,
          y: seabedY - 0.05,
          z: wz,
          s: 0.6 + hash2(i + 29, zi) * 1.05,
          rot: r1 * Math.PI * 2,
          col: hash2(i + 47, zi * 19),
        });
      } else if (depth >= 2.6) {
        const maxKelpScaleY = Math.min(2.4, Math.max(0.55, (depth - 0.8) / 2.8));
        kelpSpecs.push({
          x: wx,
          y: seabedY - 0.08,
          z: wz,
          s: 0.65 + hash2(i + 71, zi) * 0.65,
          sy: Math.min(maxKelpScaleY, 0.75 + r2 * 1.45),
          rot: r1 * Math.PI * 2,
        });
      }
    }
  }

  // 1. Submerged Reef Boulders
  const boulderGeo = new THREE.DodecahedronGeometry(1.1, 1);
  boulderGeo.scale(1.25, 0.68, 1.1);
  boulderGeo.translate(0, 0.45, 0);
  geometries.push(boulderGeo);

  const boulderMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.04,
  });
  materials.push(boulderMat);

  if (boulderSpecs.length > 0) {
    const mesh = new THREE.InstancedMesh(boulderGeo, boulderMat, boulderSpecs.length);
    mesh.castShadow = false;
    mesh.receiveShadow = !isSoftwareGl;
    mesh.frustumCulled = false;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < boulderSpecs.length; i++) {
      const b = boulderSpecs[i];
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set((b.col - 0.5) * 0.28, b.rot, (b.col - 0.5) * 0.22);
      dummy.scale.set(b.s, b.s * (0.7 + b.col * 0.5), b.s * 0.92);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      color.setHex(b.col > 0.5 ? 0x4b5e66 : 0x5c695b);
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
  }

  // 2. Coral Reef Clusters (branching multi-lobe polyp silhouettes)
  const coralGeo = new THREE.IcosahedronGeometry(0.72, 1);
  const cPos = coralGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < cPos.count; i++) {
    const vx = cPos.getX(i);
    const vy = cPos.getY(i);
    const vz = cPos.getZ(i);
    const spike = 1 + 0.34 * Math.sin(vx * 5.2 + vy * 3.7) * Math.cos(vz * 4.8);
    cPos.setXYZ(i, vx * spike, Math.max(-0.15, vy * spike * 1.15), vz * spike);
  }
  coralGeo.computeVertexNormals();
  coralGeo.translate(0, 0.38, 0);
  geometries.push(coralGeo);

  const coralMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.05,
  });
  materials.push(coralMat);

  const coralPalette = [0xf97316, 0xec4899, 0x14b8a6, 0xfacc15, 0xa855f7];
  if (coralSpecs.length > 0) {
    const mesh = new THREE.InstancedMesh(coralGeo, coralMat, coralSpecs.length);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < coralSpecs.length; i++) {
      const c = coralSpecs[i];
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(0, c.rot, 0);
      dummy.scale.set(c.s, c.s * (0.85 + c.col * 0.45), c.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      const hex = coralPalette[Math.floor(c.col * coralPalette.length) % coralPalette.length];
      color.setHex(hex);
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
  }

  // 3. GPU-Animated Swaying Sea Kelp Stalks
  const kelpGeo = new THREE.ConeGeometry(0.28, 2.8, 5, 6);
  kelpGeo.translate(0, 1.4, 0);
  geometries.push(kelpGeo);

  const kelpMat = new THREE.MeshStandardMaterial({
    color: 0x1e6f4a,
    roughness: 0.72,
    metalness: 0.04,
  });
  kelpMat.onBeforeCompile = (shader) => {
    shader.uniforms.uKelpTime = uTime;
    shader.vertexShader =
      `uniform float uKelpTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float hFrac = clamp(position.y / 2.8, 0.0, 1.0);
        float sway = sin(uKelpTime * 1.8 + position.y * 1.6) * 0.24 * hFrac * hFrac;
        transformed.x += sway;
        transformed.z += cos(uKelpTime * 1.4 + position.y * 1.3) * 0.16 * hFrac * hFrac;`
      );
  };
  kelpMat.customProgramCacheKey = () => 'underwater_kelp_sway_v1';
  materials.push(kelpMat);

  if (kelpSpecs.length > 0) {
    const mesh = new THREE.InstancedMesh(kelpGeo, kelpMat, kelpSpecs.length);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < kelpSpecs.length; i++) {
      const k = kelpSpecs[i];
      dummy.position.set(k.x, k.y, k.z);
      dummy.rotation.set(0, k.rot, 0);
      dummy.scale.set(k.s, k.sy, k.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
  }

  return {
    group,
    update: (dt: number) => {
      uTime.value += dt;
    },
    getCounts: () => ({
      boulders: boulderSpecs.length,
      corals: coralSpecs.length,
      kelp: kelpSpecs.length,
    }),
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
