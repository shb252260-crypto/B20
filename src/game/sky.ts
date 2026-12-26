import * as THREE from 'three';

export interface SkySystem {
  group: THREE.Group;
  update: (dt: number, centerX: number, centerZ: number) => void;
  dispose: () => void;
}

export function createSkyAndClouds(sunDirection: THREE.Vector3): SkySystem {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  // 1. Atmospheric Sky Dome Shader (16,500m radius matching expanded 20x20 km visibility)
  const skyGeo = new THREE.SphereGeometry(16500, 28, 18);
  geos.push(skyGeo);

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x2b6cb8) },
      uMidColor: { value: new THREE.Color(0x7cb7e8) },
      uHorizonColor: { value: new THREE.Color(0xdbe9f6) },
      uSunColor: { value: new THREE.Color(0xfff5d6) },
      uSunDir: { value: sunDirection.clone().normalize() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldDir;
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        vec3 sky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
        sky = mix(sky, uTopColor, smoothstep(0.24, 0.85, h));

        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunHalo = pow(sunDot, 12.0) * 0.28;
        float sunDisc = smoothstep(0.9978, 0.9994, sunDot);
        sky += uSunColor * (sunHalo + sunDisc * 1.15);

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  mats.push(skyMat);

  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.renderOrder = -10;
  group.add(skyDome);

  // 2. High-Altitude Drifting Cloud Clusters (above 420m peaks, wrapped around camera focus)
  const cloudPuffGeo = new THREE.DodecahedronGeometry(1, 1);
  geos.push(cloudPuffGeo);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xdbeafe,
    emissiveIntensity: 0.35,
    roughness: 0.95,
    metalness: 0.0,
    fog: true,
  });
  mats.push(cloudMat);

  interface CloudCluster {
    ox: number;
    y: number;
    oz: number;
    speed: number;
    puffs: Array<{ ox: number; oy: number; oz: number; sx: number; sy: number; sz: number }>;
  }

  const CLOUD_SPAN = 4200;
  const CLOUD_HALF = CLOUD_SPAN * 0.5;
  const clusters: CloudCluster[] = [];
  const totalClusters = 20;
  const puffsPerCluster = 4;
  for (let i = 0; i < totalClusters; i++) {
    const puffs = [];
    for (let p = 0; p < puffsPerCluster; p++) {
      puffs.push({
        ox: (p - 1.5) * 28 + ((i * 31 + p * 17) % 19) - 9,
        oy: p === 1 || p === 2 ? 9.5 : 0,
        oz: (((i + p) * 29) % 24) - 12,
        sx: 32 + ((i * 11 + p * 13) % 18),
        sy: 12 + ((i + p) % 2) * 5,
        sz: 24 + ((i * 17 + p) % 14),
      });
    }
    clusters.push({
      ox: -CLOUD_HALF + ((i * 467) % CLOUD_SPAN),
      y: 470 + (i % 5) * 24,
      oz: -CLOUD_HALF + ((i * 613) % CLOUD_SPAN),
      speed: 2.2 + (i % 3) * 0.85,
      puffs,
    });
  }

  const cloudMesh = new THREE.InstancedMesh(
    cloudPuffGeo,
    cloudMat,
    totalClusters * puffsPerCluster
  );
  cloudMesh.frustumCulled = false;
  group.add(cloudMesh);

  let windDriftX = 0;
  const dummy = new THREE.Object3D();
  const wrapCoord = (val: number) => {
    const m = ((val % CLOUD_SPAN) + CLOUD_SPAN) % CLOUD_SPAN;
    return m - CLOUD_HALF;
  };

  const update = (dt: number, centerX: number, centerZ: number) => {
    skyDome.position.set(centerX, 0, centerZ);
    windDriftX += dt;

    let idx = 0;
    for (let c = 0; c < clusters.length; c++) {
      const cl = clusters[c];
      const relX = wrapCoord(cl.ox + windDriftX * cl.speed - centerX);
      const relZ = wrapCoord(cl.oz - centerZ);
      const wx = centerX + relX;
      const wz = centerZ + relZ;

      for (let p = 0; p < cl.puffs.length; p++) {
        const pf = cl.puffs[p];
        dummy.position.set(wx + pf.ox, cl.y + pf.oy, wz + pf.oz);
        dummy.scale.set(pf.sx, pf.sy, pf.sz);
        dummy.rotation.set(0, c * 0.4 + p * 0.3, 0);
        dummy.updateMatrix();
        cloudMesh.setMatrixAt(idx++, dummy.matrix);
      }
    }
    cloudMesh.instanceMatrix.needsUpdate = true;
  };

  update(0, 0, 0);

  return {
    group,
    update,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
