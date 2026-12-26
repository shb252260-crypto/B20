import * as THREE from 'three';
import { ColliderBox } from '../types/game';
import { CityMaterialLibrary } from './materials';

export const HOUSE_BOUNDS = {
  centerX: 24,
  centerZ: 76,
  minX: 16.0,
  maxX: 32.0,
  minZ: 69.5,
  maxZ: 82.5,
  floorY: 0.28,
  porchMinX: 20.5,
  porchMaxX: 27.5,
  porchMinZ: 66.8,
  porchMaxZ: 69.5,
  porchY: 0.21,
  doorCenterX: 24.0,
  doorZ: 69.5,
};

export interface ModernHouseResult {
  group: THREE.Group;
  colliders: ColliderBox[];
  doorCollider: ColliderBox;
  updateDoor: (isOpen: boolean, dt: number) => void;
  dispose: () => void;
}

function createHardwoodTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#9c6f44';
  ctx.fillRect(0, 0, size, size);

  const plankH = 32;
  for (let row = 0; row < size / plankH; row++) {
    const y = row * plankH;
    const tone = ((row * 17) % 18) - 9;
    ctx.fillStyle = `rgb(${152 + tone}, ${107 + tone}, ${66 + Math.floor(tone * 0.6)})`;
    ctx.fillRect(0, y + 1, size, plankH - 2);

    // Plank joints
    const jointX = ((row * 97) % 180) + 32;
    ctx.fillStyle = 'rgba(65, 42, 22, 0.45)';
    ctx.fillRect(jointX, y, 2, plankH);
    ctx.fillRect(0, y, size, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

export function buildModernHouse(mats: CityMaterialLibrary): ModernHouseResult {
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const localMats: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    localMats.push(m);
    return m;
  };

  // Materials
  const stuccoWhite = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf1efe9, roughness: 0.82, metalness: 0.02 })
  );
  const interiorWallMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.85, metalness: 0.01 })
  );
  const darkTrimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x222730, roughness: 0.45, metalness: 0.45 })
  );
  const cedarWoodMat = mats.woodWarm;
  const hardwoodTex = createHardwoodTexture();
  textures.push(hardwoodTex);
  const floorWoodMat = trackMat(
    new THREE.MeshStandardMaterial({ map: hardwoodTex, roughness: 0.56, metalness: 0.04 })
  );
  const marbleMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf4f5f7,
      roughness: 0.16,
      metalness: 0.05,
      clearcoat: 0.7,
    })
  );
  const sofaMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.88, metalness: 0.02 })
  );
  const cushionMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.85 })
  );
  const rugMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.95 })
  );
  const beddingMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.86 })
  );
  const throwBlanketMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.88 })
  );
  const windowGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xbfe3f7,
      roughness: 0.06,
      metalness: 0.1,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  const warmGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff7ed,
      emissive: 0xffd28a,
      emissiveIntensity: 1.8,
      roughness: 0.25,
    })
  );
  const tvScreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0x1e3a5f,
      emissiveIntensity: 0.85,
      roughness: 0.12,
    })
  );

  // 1. Foundation Plinth, Hardwood Floor & Front Porch Steps
  // Main foundation slab (top surface at y = 0.28)
  const foundation = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(16.0, 0.16, 13.0)),
    mats.concreteDark
  );
  foundation.position.set(24, 0.2, 76);
  foundation.receiveShadow = true;
  group.add(foundation);

  const hardwoodFloor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(15.3, 0.02, 12.3)),
    floorWoodMat
  );
  hardwoodFloor.position.set(24, 0.285, 76);
  hardwoodFloor.receiveShadow = true;
  group.add(hardwoodFloor);

  // Front walkway connecting sidewalk (z = 54..66.8) and porch steps (z = 66.8..69.5)
  const walkway = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.6, 0.03, 13.2)),
    mats.sidewalk
  );
  walkway.position.set(24, 0.155, 60.4);
  walkway.receiveShadow = true;
  group.add(walkway);

  const frontPorch = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(7.0, 0.08, 2.8)),
    mats.curb
  );
  frontPorch.position.set(24, 0.18, 68.1);
  frontPorch.receiveShadow = true;
  group.add(frontPorch);

  // 2. Exterior Walls (leaving clean doorway at x: 22.9..25.1 and large transparent windows)
  const wallH = 3.55;
  const wallBaseY = 0.28;

  const addWallSegment = (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    mat: THREE.Material,
    bottomY = wallBaseY,
    height = wallH,
    addCollider = true,
    blocksCamera = true
  ) => {
    const w = maxX - minX;
    const d = maxZ - minZ;
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, height, d)), mat);
    mesh.position.set((minX + maxX) / 2, bottomY + height / 2, (minZ + maxZ) / 2);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    if (addCollider) {
      colliders.push({
        minX,
        maxX,
        minZ,
        maxZ,
        minY: bottomY,
        maxY: bottomY + height,
        height: bottomY + height,
        blocksCamera,
      });
    }
  };

  // Front Wall Left (x: 16.0..22.9, z: 69.35..69.7) -> low sill + large picture window + header
  addWallSegment(16.0, 22.9, 69.35, 69.7, stuccoWhite, wallBaseY, 0.72, true, true);
  addWallSegment(16.0, 17.2, 69.35, 69.7, cedarWoodMat, wallBaseY + 0.72, 2.2, false, false);
  addWallSegment(21.7, 22.9, 69.35, 69.7, cedarWoodMat, wallBaseY + 0.72, 2.2, false, false);
  addWallSegment(16.0, 22.9, 69.35, 69.7, stuccoWhite, wallBaseY + 2.92, 0.63, false, false);
  // Front-left window glass + invisible collider for window opening so player uses door
  const frontLeftGlass = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(4.5, 2.2, 0.06)),
    windowGlassMat
  );
  frontLeftGlass.position.set(19.45, wallBaseY + 1.82, 69.52);
  frontLeftGlass.renderOrder = 2;
  group.add(frontLeftGlass);
  colliders.push({
    minX: 16.0,
    maxX: 22.9,
    minZ: 69.35,
    maxZ: 69.7,
    height: 4.0,
    blocksCamera: true,
  });

  // Front Wall Right (x: 25.1..32.0, z: 69.35..69.7) -> cedar accent + large window
  addWallSegment(25.1, 32.0, 69.35, 69.7, stuccoWhite, wallBaseY, 0.72, false, false);
  addWallSegment(25.1, 26.2, 69.35, 69.7, cedarWoodMat, wallBaseY + 0.72, 2.2, false, false);
  addWallSegment(30.8, 32.0, 69.35, 69.7, cedarWoodMat, wallBaseY + 0.72, 2.2, false, false);
  addWallSegment(25.1, 32.0, 69.35, 69.7, stuccoWhite, wallBaseY + 2.92, 0.63, false, false);
  const frontRightGlass = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(4.6, 2.2, 0.06)),
    windowGlassMat
  );
  frontRightGlass.position.set(28.5, wallBaseY + 1.82, 69.52);
  frontRightGlass.renderOrder = 2;
  group.add(frontRightGlass);
  colliders.push({
    minX: 25.1,
    maxX: 32.0,
    minZ: 69.35,
    maxZ: 69.7,
    height: 4.0,
    blocksCamera: true,
  });

  // Doorway header transom above front door (y: 2.80..3.83)
  addWallSegment(22.9, 25.1, 69.35, 69.7, darkTrimMat, wallBaseY + 2.52, 1.03, false, false);

  // Back Wall (z: 82.15..82.55) with rear garden window
  addWallSegment(16.0, 32.0, 82.15, 82.55, stuccoWhite, wallBaseY, 0.75, false, false);
  addWallSegment(16.0, 19.5, 82.15, 82.55, interiorWallMat, wallBaseY + 0.75, 2.15, false, false);
  addWallSegment(26.5, 32.0, 82.15, 82.55, interiorWallMat, wallBaseY + 0.75, 2.15, false, false);
  addWallSegment(16.0, 32.0, 82.15, 82.55, stuccoWhite, wallBaseY + 2.9, 0.65, false, false);
  const backWindowGlass = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(7.0, 2.15, 0.06)),
    windowGlassMat
  );
  backWindowGlass.position.set(23.0, wallBaseY + 1.82, 82.35);
  backWindowGlass.renderOrder = 2;
  group.add(backWindowGlass);
  colliders.push({
    minX: 16.0,
    maxX: 32.0,
    minZ: 82.15,
    maxZ: 82.55,
    height: 4.0,
    blocksCamera: true,
  });

  // Left Wall & Right Wall
  addWallSegment(16.0, 16.38, 69.5, 82.5, stuccoWhite, wallBaseY, wallH, true, true);
  addWallSegment(31.62, 32.0, 69.5, 82.5, stuccoWhite, wallBaseY, wallH, true, true);

  // Interior Bedroom Partition Wall (x: 26.75..27.05, z: 74.6..82.15)
  addWallSegment(26.75, 27.05, 74.6, 82.15, interiorWallMat, wallBaseY, wallH, true, true);

  // 3. Cantilevered Modern Flat Roof + Porch Overhang + Recessed Lights
  const roofMain = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(17.4, 0.36, 14.4)),
    stuccoWhite
  );
  roofMain.position.set(24, wallBaseY + wallH + 0.18, 76);
  roofMain.castShadow = true;
  roofMain.receiveShadow = true;
  group.add(roofMain);

  const roofFascia = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(17.52, 0.16, 14.52)),
    darkTrimMat
  );
  roofFascia.position.set(24, wallBaseY + wallH + 0.36, 76);
  group.add(roofFascia);

  // Entry Porch Canopy + Twin Exterior Bollard/Sconce Lights
  const porchCanopy = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(6.8, 0.22, 3.0)),
    cedarWoodMat
  );
  porchCanopy.position.set(24, wallBaseY + 3.05, 68.1);
  porchCanopy.castShadow = true;
  group.add(porchCanopy);

  for (const side of [-1, 1]) {
    const sconce = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.18, 0.36, 0.12)),
      warmGlowMat
    );
    sconce.position.set(24 + side * 1.45, wallBaseY + 1.85, 69.3);
    group.add(sconce);

    // Front Porch Planter Box with Shrub
    const planter = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.4, 0.45, 0.8)),
      mats.concreteDark
    );
    planter.position.set(24 + side * 2.55, 0.37, 67.3);
    planter.castShadow = true;
    group.add(planter);

    const shrub = new THREE.Mesh(
      trackGeo(new THREE.DodecahedronGeometry(0.45, 1)),
      new THREE.MeshStandardMaterial({ color: 0x3b6e3c, roughness: 0.85 })
    );
    localMats.push(shrub.material);
    shrub.position.set(24 + side * 2.55, 0.75, 67.3);
    shrub.scale.set(1.3, 0.75, 0.9);
    group.add(shrub);
  }

  // 4. Hinged Animated Front Door
  const doorFrame = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.26, 2.56, 0.38)),
    darkTrimMat
  );
  // Only top & side posts visibly frame the doorway (keep center open!)
  doorFrame.visible = false; // We'll build 2 jambs so center stays clear!
  for (const side of [-1, 1]) {
    const jamb = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.1, 2.52, 0.4)),
      darkTrimMat
    );
    jamb.position.set(24 + side * 1.06, wallBaseY + 1.26, 69.52);
    group.add(jamb);
  }

  const doorPivot = new THREE.Group();
  doorPivot.position.set(23.0, wallBaseY, 69.52);
  group.add(doorPivot);

  const doorLeaf = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.98, 2.48, 0.08)),
    cedarWoodMat
  );
  doorLeaf.position.set(1.0, 1.24, 0);
  doorLeaf.castShadow = true;
  doorPivot.add(doorLeaf);

  const doorGlassStrip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.28, 1.9, 0.095)),
    windowGlassMat
  );
  doorGlassStrip.position.set(1.56, 1.28, 0);
  doorGlassStrip.renderOrder = 2;
  doorPivot.add(doorGlassStrip);

  const doorHandle = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.05, 0.42, 0.14)),
    darkTrimMat
  );
  doorHandle.position.set(1.82, 1.15, 0);
  doorPivot.add(doorHandle);

  const doorCollider: ColliderBox = {
    minX: 22.9,
    maxX: 25.1,
    minZ: 69.25,
    maxZ: 69.78,
    height: 2.6,
    isDoor: true,
    blocksCamera: false,
  };
  colliders.push(doorCollider);

  // 5. Furnished Interior
  const iy = wallBaseY;

  // --- Living Area (Front-Left) ---
  const areaRug = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(4.4, 0.02, 3.4)),
    rugMat
  );
  areaRug.position.set(20.0, iy + 0.015, 74.2);
  areaRug.receiveShadow = true;
  group.add(areaRug);

  // L-Shaped Sofa
  const sofaBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.2, 0.4, 1.05)),
    sofaMat
  );
  sofaBase.position.set(20.1, iy + 0.2, 72.1);
  sofaBase.castShadow = true;
  group.add(sofaBase);

  const sofaBack = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.2, 0.45, 0.22)),
    sofaMat
  );
  sofaBack.position.set(20.1, iy + 0.56, 71.68);
  group.add(sofaBack);

  const sofaChaise = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.05, 0.4, 2.1)),
    sofaMat
  );
  sofaChaise.position.set(21.18, iy + 0.2, 72.65);
  group.add(sofaChaise);

  for (let c = 0; c < 3; c++) {
    const pillow = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.42, 0.34, 0.14)),
      c === 1 ? cushionMat : throwBlanketMat
    );
    pillow.position.set(19.1 + c * 0.9, iy + 0.52, 71.88);
    pillow.rotation.x = -0.2;
    group.add(pillow);
  }
  colliders.push({ minX: 18.4, maxX: 21.8, minZ: 71.5, maxZ: 73.75, height: 0.9 });

  // Coffee Table
  const coffeeTable = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.5, 0.38, 0.85)),
    cedarWoodMat
  );
  coffeeTable.position.set(19.6, iy + 0.19, 74.2);
  group.add(coffeeTable);
  colliders.push({ minX: 18.8, maxX: 20.4, minZ: 73.75, maxZ: 74.65, height: 0.45 });

  // Media Console & Wall-Mounted TV on West Wall
  const tvConsole = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.65, 0.55, 2.8)),
    cedarWoodMat
  );
  tvConsole.position.set(16.75, iy + 0.275, 74.2);
  group.add(tvConsole);

  const tvPanel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.08, 1.15, 2.1)),
    tvScreenMat
  );
  tvPanel.position.set(16.46, iy + 1.48, 74.2);
  group.add(tvPanel);
  colliders.push({ minX: 16.38, maxX: 17.15, minZ: 72.75, maxZ: 75.65, height: 0.6 });

  // Standing Warm Floor Lamp
  const lampPole = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.03, 0.04, 1.75, 8)),
    darkTrimMat
  );
  lampPole.position.set(17.1, iy + 0.88, 71.2);
  group.add(lampPole);
  const lampShade = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.22, 0.3, 0.35, 12)),
    warmGlowMat
  );
  lampShade.position.set(17.1, iy + 1.82, 71.2);
  group.add(lampShade);

  // --- Kitchen & Dining Area (Rear-Left) ---
  // Kitchen Counter & Fridge against Rear Wall
  const counterBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(5.6, 0.9, 0.85)),
    darkTrimMat
  );
  counterBase.position.set(20.6, iy + 0.45, 81.65);
  group.add(counterBase);

  const counterTop = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(5.7, 0.06, 0.9)),
    marbleMat
  );
  counterTop.position.set(20.6, iy + 0.93, 81.65);
  group.add(counterTop);

  const fridge = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.0, 2.1, 0.9)),
    mats.curb
  );
  fridge.position.set(17.2, iy + 1.05, 81.6);
  group.add(fridge);
  colliders.push({ minX: 16.65, maxX: 23.5, minZ: 81.1, maxZ: 82.15, height: 2.1 });

  // Marble Kitchen Island & Barstools
  const islandBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.2, 0.88, 1.1)),
    cedarWoodMat
  );
  islandBase.position.set(21.2, iy + 0.44, 78.6);
  group.add(islandBase);

  const islandTop = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.35, 0.07, 1.25)),
    marbleMat
  );
  islandTop.position.set(21.2, iy + 0.91, 78.6);
  group.add(islandTop);

  for (const sx of [20.4, 22.0]) {
    const stoolStem = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.04, 0.16, 0.62, 10)),
      darkTrimMat
    );
    stoolStem.position.set(sx, iy + 0.31, 77.6);
    group.add(stoolStem);
    const stoolSeat = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 12)),
      sofaMat
    );
    stoolSeat.position.set(sx, iy + 0.65, 77.6);
    group.add(stoolSeat);
  }
  colliders.push({ minX: 19.45, maxX: 22.95, minZ: 77.4, maxZ: 79.25, height: 0.95 });

  // --- Bedroom Suite (East Wing x: 27.1..31.6, z: 74.6..82.1) ---
  const bedFrame = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.15, 0.34, 2.45)),
    cedarWoodMat
  );
  bedFrame.position.set(29.6, iy + 0.17, 79.4);
  group.add(bedFrame);

  const headboard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.25, 1.05, 0.16)),
    sofaMat
  );
  headboard.position.set(29.6, iy + 0.56, 80.58);
  group.add(headboard);

  const mattress = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.98, 0.24, 2.24)),
    beddingMat
  );
  mattress.position.set(29.6, iy + 0.44, 79.35);
  group.add(mattress);

  const bedThrow = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.02, 0.25, 0.85)),
    throwBlanketMat
  );
  bedThrow.position.set(29.6, iy + 0.445, 78.65);
  group.add(bedThrow);

  for (const px of [29.1, 30.1]) {
    const pillow = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.68, 0.14, 0.44)),
      beddingMat
    );
    pillow.position.set(px, iy + 0.61, 80.15);
    group.add(pillow);
  }
  colliders.push({ minX: 28.45, maxX: 30.75, minZ: 78.15, maxZ: 80.7, height: 0.7 });

  // Nightstand + Warm Bedside Lamp
  const nightstand = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.6, 0.52, 0.55)),
    cedarWoodMat
  );
  nightstand.position.set(27.85, iy + 0.26, 80.35);
  group.add(nightstand);

  const bedLamp = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 0.28, 10)),
    warmGlowMat
  );
  bedLamp.position.set(27.85, iy + 0.68, 80.35);
  group.add(bedLamp);
  colliders.push({ minX: 27.5, maxX: 28.2, minZ: 80.0, maxZ: 80.7, height: 0.7 });

  // 6. Warm Interior PointLight (single efficient non-shadow light + ceiling emissive strip)
  const interiorLight = new THREE.PointLight(0xffe7c2, 2.8, 22, 1.3);
  interiorLight.position.set(23.2, wallBaseY + 3.15, 76.2);
  group.add(interiorLight);

  const ceilingFixture = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.6, 0.06, 0.32)),
    warmGlowMat
  );
  ceilingFixture.position.set(21.2, wallBaseY + 3.48, 76.0);
  group.add(ceilingFixture);

  let doorAngle = 0;
  const updateDoor = (isOpen: boolean, dt: number) => {
    const targetAngle = isOpen ? -1.48 : 0;
    doorAngle = THREE.MathUtils.damp(doorAngle, targetAngle, 10, dt);
    doorPivot.rotation.y = doorAngle;
  };

  return {
    group,
    colliders,
    doorCollider,
    updateDoor,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      localMats.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
