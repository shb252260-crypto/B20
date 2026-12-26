import * as THREE from 'three';

export interface CityMaterialLibrary {
  asphalt: THREE.MeshStandardMaterial;
  roadMarkingWhite: THREE.MeshStandardMaterial;
  roadMarkingYellow: THREE.MeshStandardMaterial;
  sidewalk: THREE.MeshStandardMaterial;
  brickPath: THREE.MeshStandardMaterial;
  curb: THREE.MeshStandardMaterial;
  grass: THREE.MeshStandardMaterial;
  water: THREE.MeshPhysicalMaterial;
  trunk: THREE.MeshStandardMaterial;
  leafCard: THREE.MeshStandardMaterial;
  shrubFoliage: THREE.MeshStandardMaterial;
  flowerBed: THREE.MeshStandardMaterial;
  poleMetal: THREE.MeshStandardMaterial;
  lampGlow: THREE.MeshStandardMaterial;
  rooftop: THREE.MeshStandardMaterial;
  glassFacade: THREE.MeshPhysicalMaterial;
  storefrontGlass: THREE.MeshPhysicalMaterial;
  concreteDark: THREE.MeshStandardMaterial;
  woodWarm: THREE.MeshStandardMaterial;
  buildingFacades: THREE.MeshStandardMaterial[];
  texturesToDispose: THREE.Texture[];
  materialsToDispose: THREE.Material[];
}

function configureColorTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.needsUpdate = true;
  return tex;
}

function createAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#282d34';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 9500; i++) {
    const x = (i * 73) % size;
    const y = (i * 137 + Math.floor(i / 4) * 19) % size;
    const shade = 30 + ((i * 29) % 28);
    ctx.fillStyle = `rgb(${shade}, ${shade + 3}, ${shade + 7})`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.fillStyle = 'rgba(14, 18, 24, 0.16)';
  ctx.fillRect(52, 0, 72, size);
  ctx.fillRect(388, 0, 72, size);

  return configureColorTexture(canvas, 34, 34, maxAnisotropy);
}

function createSidewalkTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#cfcdc8';
  ctx.fillRect(0, 0, size, size);

  const step = 64;
  for (let x = 0; x < size; x += step) {
    for (let y = 0; y < size; y += step) {
      const tint = ((x + y) / step) % 2 === 0 ? 5 : -5;
      ctx.fillStyle = `rgb(${205 + tint}, ${203 + tint}, ${197 + tint})`;
      ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fillRect(x + 2, y + 2, step - 4, 2);
    }
  }

  ctx.strokeStyle = '#979893';
  ctx.lineWidth = 2;
  for (let x = 0; x <= size; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }
  for (let y = 0; y <= size; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  return configureColorTexture(canvas, 1, 1, maxAnisotropy);
}

function createBrickPathTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#73574a';
  ctx.fillRect(0, 0, size, size);

  const brickW = 32;
  const brickH = 16;
  for (let r = 0; r < size / brickH; r++) {
    const offset = (r % 2) * (brickW / 2);
    for (let c = -1; c < size / brickW + 1; c++) {
      const bx = c * brickW + offset;
      const by = r * brickH;
      const v = ((r * 13 + c * 29) % 26) - 13;
      ctx.fillStyle = `rgb(${156 + v}, ${96 + Math.floor(v * 0.7)}, ${76 + Math.floor(v * 0.5)})`;
      ctx.fillRect(bx + 1.5, by + 1.5, brickW - 3, brickH - 3);
      ctx.fillStyle = 'rgba(255, 224, 198, 0.14)';
      ctx.fillRect(bx + 1.5, by + 1.5, brickW - 3, 2);
    }
  }

  return configureColorTexture(canvas, 4, 4, maxAnisotropy);
}

function createGrassTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#47783b';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 4200; i++) {
    const x = (i * 89) % size;
    const y = (i * 149 + Math.floor(i / 5) * 13) % size;
    const g = 96 + ((i * 23) % 48);
    ctx.fillStyle = `rgb(${Math.floor(g * 0.58)}, ${g}, ${Math.floor(g * 0.48)})`;
    ctx.fillRect(x, y, 2, 4);
  }

  return configureColorTexture(canvas, 22, 22, maxAnisotropy);
}

function createBarkTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#574233';
  ctx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 4) {
    const shade = ((x * 19) % 24) - 12;
    ctx.fillStyle = `rgb(${84 + shade}, ${64 + shade}, ${50 + shade})`;
    ctx.fillRect(x, 0, 3, size);
  }
  for (let i = 0; i < 160; i++) {
    const x = (i * 37) % size;
    const y = (i * 67) % size;
    ctx.fillStyle = 'rgba(28, 19, 13, 0.35)';
    ctx.fillRect(x, y, 2, 12);
  }

  return configureColorTexture(canvas, 1, 2, maxAnisotropy);
}

function createLeafClusterAlphaTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  // Draw crisp organic leaf silhouettes clustered around a branch center
  const cx = size / 2;
  const cy = size / 2;
  for (let i = 0; i < 64; i++) {
    const angle = (i * 2.39996) % (Math.PI * 2); // golden angle distribution
    const radius = Math.sqrt(i / 64) * (size * 0.4);
    const lx = cx + Math.cos(angle) * radius;
    const ly = cy + Math.sin(angle) * radius;
    const rx = 14 + (i % 7) * 2.2;
    const ry = 9 + (i % 5) * 1.6;

    const g = 118 + ((i * 19) % 62);
    const r = Math.floor(g * 0.56);
    const b = Math.floor(g * 0.42);
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(angle + (i % 3) * 0.4);
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(maxAnisotropy, 4);
  tex.needsUpdate = true;
  return tex;
}

function createFacadeTexture(
  baseHex: string,
  trimHex: string,
  windowLitHex: string,
  windowDarkHex: string,
  cols: number,
  rows: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const cellW = size / cols;
  const cellH = size / rows;

  ctx.fillStyle = trimHex;
  for (let r = 0; r < rows; r++) {
    ctx.fillRect(0, r * cellH, size, 7);
  }
  for (let c = 0; c < cols; c++) {
    ctx.fillRect(c * cellW, 0, 4, size);
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = c * cellW + cellW * 0.13;
      const wy = r * cellH + cellH * 0.17;
      const ww = cellW * 0.74;
      const wh = cellH * 0.66;

      ctx.fillStyle = '#18212c';
      ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);

      const isLit = (r * 7 + c * 13) % 5 === 0;
      const grad = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
      grad.addColorStop(0, isLit ? windowLitHex : windowDarkHex);
      grad.addColorStop(0.55, isLit ? '#d49d56' : '#355470');
      grad.addColorStop(1, isLit ? '#8a6236' : '#1c3042');
      ctx.fillStyle = grad;
      ctx.fillRect(wx, wy, ww, wh);

      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(wx, wy, ww, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.09)';
      ctx.fillRect(wx + ww * 0.49, wy, 2, wh);
    }
  }

  return configureColorTexture(canvas, 1, 1, maxAnisotropy);
}

export function createCityMaterials(
  maxAnisotropy: number,
  isSoftwareGl: boolean
): CityMaterialLibrary {
  const texturesToDispose: THREE.Texture[] = [];
  const materialsToDispose: THREE.Material[] = [];

  const trackTex = (t: THREE.CanvasTexture) => {
    texturesToDispose.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materialsToDispose.push(m);
    return m;
  };

  const asphaltTex = trackTex(createAsphaltTexture(maxAnisotropy));
  const sidewalkTex = trackTex(createSidewalkTexture(maxAnisotropy));
  const brickPathTex = trackTex(createBrickPathTexture(maxAnisotropy));
  const grassTex = trackTex(createGrassTexture(maxAnisotropy));
  const barkTex = trackTex(createBarkTexture(maxAnisotropy));
  const leafClusterTex = trackTex(createLeafClusterAlphaTexture(maxAnisotropy));

  const asphalt = trackMat(
    new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 0.84,
      metalness: 0.06,
    })
  );

  const roadMarkingWhite = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.68,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  const roadMarkingYellow = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.65,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  const sidewalk = trackMat(
    new THREE.MeshStandardMaterial({
      map: sidewalkTex,
      roughness: 0.84,
      metalness: 0.02,
    })
  );

  const brickPath = trackMat(
    new THREE.MeshStandardMaterial({
      map: brickPathTex,
      roughness: 0.86,
      metalness: 0.03,
    })
  );

  const curb = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xa4aab1,
      roughness: 0.78,
      metalness: 0.06,
    })
  );

  const grass = trackMat(
    new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.92,
      metalness: 0.0,
    })
  );

  const water = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1a759c,
      roughness: 0.1,
      metalness: 0.12,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08,
      transmission: isSoftwareGl ? 0 : 0.22,
      transparent: true,
      opacity: 0.88,
    })
  );

  const trunk = trackMat(
    new THREE.MeshStandardMaterial({
      map: barkTex,
      roughness: 0.92,
      metalness: 0.0,
    })
  );

  const leafCard = trackMat(
    new THREE.MeshStandardMaterial({
      map: leafClusterTex,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.0,
    })
  );

  const shrubFoliage = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b6e35,
      roughness: 0.88,
      metalness: 0.0,
    })
  );

  const flowerBed = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.8,
      metalness: 0.0,
    })
  );

  const poleMetal = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262e38,
      roughness: 0.3,
      metalness: 0.86,
    })
  );

  const lampGlow = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff3d1,
      emissive: 0xffd584,
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.1,
    })
  );

  const rooftop = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5d6570,
      roughness: 0.86,
      metalness: 0.12,
    })
  );

  const glassFacade = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x628fb2,
      roughness: 0.1,
      metalness: 0.35,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    })
  );

  const storefrontGlass = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x213647,
      roughness: 0.12,
      metalness: 0.25,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
    })
  );

  const concreteDark = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x424a54,
      roughness: 0.78,
      metalness: 0.12,
    })
  );

  const woodWarm = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8b5e3c,
      roughness: 0.68,
      metalness: 0.04,
    })
  );

  const facadeConfigs = [
    { base: '#dad6cd', trim: '#b0aba0', lit: '#ffe0a6', dark: '#3e5e7a', cols: 4, rows: 6 },
    { base: '#495666', trim: '#343e4a', lit: '#ffd996', dark: '#6d95b8', cols: 5, rows: 8 },
    { base: '#c4866b', trim: '#9c634b', lit: '#ffdf9e', dark: '#395268', cols: 4, rows: 5 },
    { base: '#cfd6de', trim: '#9da7b2', lit: '#ffe5b0', dark: '#4f7a9e', cols: 6, rows: 8 },
  ];

  const buildingFacades = facadeConfigs.map((cfg) => {
    const tex = trackTex(
      createFacadeTexture(cfg.base, cfg.trim, cfg.lit, cfg.dark, cfg.cols, cfg.rows, maxAnisotropy)
    );
    return trackMat(
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.36,
        metalness: 0.26,
      })
    );
  });

  return {
    asphalt,
    roadMarkingWhite,
    roadMarkingYellow,
    sidewalk,
    brickPath,
    curb,
    grass,
    water,
    trunk,
    leafCard,
    shrubFoliage,
    flowerBed,
    poleMetal,
    lampGlow,
    rooftop,
    glassFacade,
    storefrontGlass,
    concreteDark,
    woodWarm,
    buildingFacades,
    texturesToDispose,
    materialsToDispose,
  };
}
