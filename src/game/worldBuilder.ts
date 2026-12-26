import * as THREE from 'three';
import { ColliderBox } from '../types/game';
import { CityMaterialLibrary } from './materials';
import { buildModernHouse, ModernHouseResult } from './houseBuilder';
import { getTerrainHeight } from './terrainField';

export interface CityWorldResult {
  group: THREE.Group;
  colliders: ColliderBox[];
  house: ModernHouseResult;
  dispose: () => void;
}

const ROAD_CENTERS = [-48, 0, 48];
const ROAD_WIDTH = 12;
const SIDEWALK_HEIGHT = 0.14;
export const PARK_TERRACE_HEIGHT = 0.46;
const CITY_LIMIT = 112;

export function buildCityWorld(mats: CityMaterialLibrary): CityWorldResult {
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const localMaterials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometriesToDispose.push(g);
    return g;
  };

  // 1. Sub-slab foundation apron under Test Town perimeter ([-114..+114]) bridging into 10km terrain
  const outerApron = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(230, 0.16, 226)), mats.grass);
  outerApron.position.set(0, -0.125, -0.5);
  outerApron.receiveShadow = true;
  group.add(outerApron);

  // 2. City asphalt ground deck (224m x 224m at y = 0)
  const cityAsphalt = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(224, 224)), mats.asphalt);
  cityAsphalt.rotation.x = -Math.PI / 2;
  cityAsphalt.position.y = 0.0;
  cityAsphalt.receiveShadow = true;
  group.add(cityAsphalt);

  // 3. Harbor seawall & promenade coping (top flush at +0.72m, footing extended down to -1.1m below -0.65m ocean)
  const seawall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(228, 1.82, 2.2)), mats.curb);
  seawall.position.set(0, -0.19, 113);
  seawall.castShadow = true;
  seawall.receiveShadow = true;
  group.add(seawall);

  colliders.push({
    minX: -114,
    maxX: 114,
    minZ: 111.8,
    maxZ: 114.2,
    height: 1.0,
    label: 'Harbor Seawall',
    blocksCamera: false,
  });

  // 4. Instanced Road Markings (dashed yellow centerlines + crisp crosswalks)
  const dashGeo = trackGeo(new THREE.PlaneGeometry(0.28, 3.2));
  const dashMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (const rc of ROAD_CENTERS) {
    for (let z = -104; z <= 104; z += 7.5) {
      if (ROAD_CENTERS.some((cross) => Math.abs(z - cross) < ROAD_WIDTH * 0.65)) continue;
      dummy.position.set(rc, 0.02, z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      dashMatrices.push(dummy.matrix.clone());
    }
    for (let x = -104; x <= 104; x += 7.5) {
      if (ROAD_CENTERS.some((cross) => Math.abs(x - cross) < ROAD_WIDTH * 0.65)) continue;
      dummy.position.set(x, 0.02, rc);
      dummy.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      dashMatrices.push(dummy.matrix.clone());
    }
  }

  const yellowDashes = new THREE.InstancedMesh(
    dashGeo,
    mats.roadMarkingYellow,
    dashMatrices.length
  );
  yellowDashes.receiveShadow = true;
  dashMatrices.forEach((m, i) => yellowDashes.setMatrixAt(i, m));
  yellowDashes.instanceMatrix.needsUpdate = true;
  yellowDashes.computeBoundingSphere();
  group.add(yellowDashes);

  const stripeGeo = trackGeo(new THREE.PlaneGeometry(0.55, 2.6));
  const stripeMatrices: THREE.Matrix4[] = [];
  for (const rx of ROAD_CENTERS) {
    for (const rz of ROAD_CENTERS) {
      for (let s = -4.2; s <= 4.2; s += 1.4) {
        for (const side of [-1, 1]) {
          dummy.position.set(rx + s, 0.022, rz + side * 7.6);
          dummy.rotation.set(-Math.PI / 2, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          stripeMatrices.push(dummy.matrix.clone());
        }
        for (const side of [-1, 1]) {
          dummy.position.set(rx + side * 7.6, 0.022, rz + s);
          dummy.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          stripeMatrices.push(dummy.matrix.clone());
        }
      }
    }
  }

  const crosswalks = new THREE.InstancedMesh(
    stripeGeo,
    mats.roadMarkingWhite,
    stripeMatrices.length
  );
  crosswalks.receiveShadow = true;
  stripeMatrices.forEach((m, i) => crosswalks.setMatrixAt(i, m));
  crosswalks.instanceMatrix.needsUpdate = true;
  crosswalks.computeBoundingSphere();
  group.add(crosswalks);

  // 5. Raised Sidewalk City Blocks + SE Plaza Dual-Car Parking Apron
  const intervals: [number, number][] = [
    [-106, -54],
    [-42, -6],
    [6, 42],
    [54, 106],
  ];

  const blockPadGeo = (w: number, d: number) =>
    trackGeo(new THREE.BoxGeometry(w, SIDEWALK_HEIGHT, d));

  for (let ix = 0; ix < intervals.length; ix++) {
    for (let iz = 0; iz < intervals.length; iz++) {
      const [x0, x1] = intervals[ix];
      const [z0, z1] = intervals[iz];
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      const w = x1 - x0;
      const d = z1 - z0;

      const isParkingCornerBlock = ix === 2 && iz === 2;
      if (isParkingCornerBlock) {
        const swNorth = new THREE.Mesh(blockPadGeo(w, 4.5), mats.sidewalk);
        swNorth.position.set(cx, SIDEWALK_HEIGHT / 2, z0 + 2.25);
        swNorth.receiveShadow = true;
        group.add(swNorth);

        const swWest = new THREE.Mesh(blockPadGeo(4.5, d - 4.5), mats.sidewalk);
        swWest.position.set(x0 + 2.25, SIDEWALK_HEIGHT / 2, cz + 2.25);
        swWest.receiveShadow = true;
        group.add(swWest);

        // Open Asphalt Plaza Apron (x: 10.5..29, z: 10.5..42)
        const lotMat = new THREE.MeshStandardMaterial({
          color: 0x333942,
          roughness: 0.84,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        localMaterials.push(lotMat);
        const lotPad = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(18.5, 29)), lotMat);
        lotPad.rotation.x = -Math.PI / 2;
        lotPad.position.set(19.75, 0.015, 25);
        lotPad.receiveShadow = true;
        group.add(lotPad);

        // Painted Dual Parking Bays for BMW i8 (x=13.5, z=18) & Mercedes Sedan (x=20.5, z=18)
        for (const bx of [11.0, 16.0, 18.0, 23.0]) {
          const sideLine = new THREE.Mesh(
            trackGeo(new THREE.PlaneGeometry(0.14, 5.4)),
            mats.roadMarkingWhite
          );
          sideLine.rotation.x = -Math.PI / 2;
          sideLine.position.set(bx, 0.025, 18.0);
          group.add(sideLine);
        }
        for (const bx of [13.5, 20.5]) {
          const stopLine = new THREE.Mesh(
            trackGeo(new THREE.PlaneGeometry(5.14, 0.14)),
            mats.roadMarkingWhite
          );
          stopLine.rotation.x = -Math.PI / 2;
          stopLine.position.set(bx, 0.025, 20.7);
          group.add(stopLine);
        }

        const terrace = new THREE.Mesh(blockPadGeo(13, d), mats.sidewalk);
        terrace.position.set(x1 - 6.5, SIDEWALK_HEIGHT / 2, cz);
        terrace.receiveShadow = true;
        group.add(terrace);
      } else {
        const sidewalkMesh = new THREE.Mesh(blockPadGeo(w, d), mats.sidewalk);
        sidewalkMesh.position.set(cx, SIDEWALK_HEIGHT / 2, cz);
        sidewalkMesh.receiveShadow = true;
        group.add(sidewalkMesh);
      }
    }
  }

  // 6. Detailed Architectural City Buildings (podium + recessed bays + mullions + setbacks + penthouses)
  const addModernBuilding = (
    cx: number,
    cz: number,
    w: number,
    d: number,
    h: number,
    facadeMat: THREE.MeshStandardMaterial,
    accentColorHex: number,
    hasPenthouse = true
  ) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(cx, SIDEWALK_HEIGHT, cz);

    const podiumH = 4.0;
    const podium = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w, podiumH, d)),
      mats.concreteDark
    );
    podium.position.y = podiumH / 2;
    podium.castShadow = true;
    podium.receiveShadow = true;
    bGroup.add(podium);

    const glassBand = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w + 0.14, podiumH * 0.64, d + 0.14)),
      mats.storefrontGlass
    );
    glassBand.position.y = podiumH * 0.48;
    bGroup.add(glassBand);

    // Structural vertical corner piers on podium
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const pier = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.65, podiumH + 0.25, 0.65)),
          mats.curb
        );
        pier.position.set(sx * (w / 2 - 0.18), podiumH / 2, sz * (d / 2 - 0.18));
        bGroup.add(pier);
      }
    }

    const canopyMat = new THREE.MeshStandardMaterial({
      color: accentColorHex,
      roughness: 0.4,
      metalness: 0.45,
    });
    localMaterials.push(canopyMat);
    const canopy = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w * 0.56, 0.28, 1.95)),
      canopyMat
    );
    canopy.position.set(0, podiumH - 0.35, d / 2 + 0.88);
    canopy.castShadow = true;
    bGroup.add(canopy);

    const towerH = h - podiumH;
    const towerMat = facadeMat.clone();
    if (towerMat.map) {
      const clonedMap = towerMat.map.clone();
      clonedMap.repeat.set(
        Math.max(1, Math.round(w / 9)),
        Math.max(1, Math.round(towerH / 11))
      );
      clonedMap.needsUpdate = true;
      towerMat.map = clonedMap;
    }
    localMaterials.push(towerMat);

    const tower = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w - 0.6, towerH, d - 0.6)),
      towerMat
    );
    tower.position.y = podiumH + towerH / 2;
    tower.castShadow = true;
    tower.receiveShadow = true;
    bGroup.add(tower);

    // Vertical structural facade ribs for depth
    for (const sx of [-1, 1]) {
      const rib = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.36, towerH + 0.3, 0.36)),
        mats.concreteDark
      );
      rib.position.set(sx * (w / 2 - 0.32), podiumH + towerH / 2, d / 2 - 0.28);
      bGroup.add(rib);
    }

    // Mid-building cornice ledge
    const midBand = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w - 0.12, 0.38, d - 0.12)),
      mats.curb
    );
    midBand.position.y = podiumH + towerH * 0.54;
    bGroup.add(midBand);

    // Rooftop parapet cap
    const cap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w - 0.1, 0.6, d - 0.1)),
      mats.rooftop
    );
    cap.position.y = h + 0.3;
    cap.castShadow = true;
    cap.receiveShadow = true;
    bGroup.add(cap);

    if (hasPenthouse) {
      const phH = Math.min(4.4, towerH * 0.22);
      const ph = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w * 0.54, phH, d * 0.54)),
        mats.glassFacade
      );
      ph.position.y = h + 0.6 + phH / 2;
      ph.castShadow = true;
      bGroup.add(ph);

      const hvac = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w * 0.22, 1.25, d * 0.22)),
        mats.poleMetal
      );
      hvac.position.set(w * 0.16, h + 0.6 + phH + 0.62, -d * 0.12);
      bGroup.add(hvac);
    }

    group.add(bGroup);

    colliders.push({
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      height: h + 1,
      blocksCamera: true,
    });
  };

  // NW Block
  addModernBuilding(-30, -30, 14, 14, 34, mats.buildingFacades[1], 0x2b6cb0, true);
  addModernBuilding(-14, -29, 11, 13, 22, mats.buildingFacades[0], 0xd97706, true);
  addModernBuilding(-28, -14, 15, 11, 17, mats.buildingFacades[2], 0x334155, false);

  // SW Block
  addModernBuilding(-29, 17, 15, 14, 26, mats.buildingFacades[3], 0x0f766e, true);
  addModernBuilding(-14, 15, 11, 11, 19, mats.buildingFacades[0], 0x475569, false);
  addModernBuilding(-26, 33, 18, 12, 31, mats.buildingFacades[1], 0x1d4ed8, true);

  // SE Block East Retail Gallery
  addModernBuilding(35.5, 24, 10.5, 26, 15, mats.buildingFacades[2], 0xbe123c, false);

  // Outer perimeter skyline buildings
  const outerBuildings: Array<[number, number, number, number, number, number, number]> = [
    [-78, -76, 22, 18, 38, 1, 0x2563eb],
    [-24, -78, 24, 16, 44, 3, 0x0284c7],
    [24, -76, 20, 18, 29, 0, 0xd97706],
    [76, -78, 22, 20, 40, 1, 0x334155],
    [-80, -24, 18, 24, 28, 2, 0x9a3412],
    [-80, 24, 18, 22, 35, 3, 0x0d9488],
    [-76, 76, 22, 18, 24, 0, 0x475569],
    [80, -24, 18, 24, 32, 3, 0x1e40af],
    [80, 24, 18, 24, 27, 0, 0xb45309],
    [76, 76, 22, 18, 22, 2, 0x7f1d1d],
    [-24, 78, 22, 16, 20, 0, 0x3f6212],
  ];

  for (const [bx, bz, bw, bd, bh, fIdx, acc] of outerBuildings) {
    addModernBuilding(bx, bz, bw, bd, bh, mats.buildingFacades[fIdx], acc, bh >= 30);
  }

  // 7. Civic Park Level Design (Reference Image 2: Terraced Lawn, Concrete Stairs, Brick Paths, Fountain, Planters, Benches)
  const parkCx = 24;
  const parkCz = -24;
  const parkHalf = 14.5; // x: 9.5..38.5, z: -38.5..-9.5
  const stepRise = PARK_TERRACE_HEIGHT - SIDEWALK_HEIGHT; // 0.32m over 3 concrete stairs

  // Stone retaining terrace slab
  const terraceBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(parkHalf * 2, stepRise, parkHalf * 2)),
    mats.curb
  );
  terraceBase.position.set(parkCx, SIDEWALK_HEIGHT + stepRise / 2, parkCz);
  terraceBase.receiveShadow = true;
  terraceBase.castShadow = true;
  group.add(terraceBase);

  // Lush park lawn grass deck resting atop stone terrace
  const parkLawn = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(parkHalf * 2 - 0.6, 0.04, parkHalf * 2 - 0.6)),
    mats.grass
  );
  parkLawn.position.set(parkCx, PARK_TERRACE_HEIGHT - 0.01, parkCz);
  parkLawn.receiveShadow = true;
  group.add(parkLawn);

  // Red-Brick Walking Paths crisscrossing + central brick fountain ring (Reference Image 2)
  const brickNS = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.8, 0.045, parkHalf * 2 - 0.1)),
    mats.brickPath
  );
  brickNS.position.set(parkCx, PARK_TERRACE_HEIGHT + 0.005, parkCz);
  brickNS.receiveShadow = true;
  group.add(brickNS);

  const brickEW = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(parkHalf * 2 - 0.1, 0.045, 3.8)),
    mats.brickPath
  );
  brickEW.position.set(parkCx, PARK_TERRACE_HEIGHT + 0.005, parkCz);
  brickEW.receiveShadow = true;
  group.add(brickEW);

  // Diagonal red-brick garden paths
  for (const angle of [Math.PI * 0.25, -Math.PI * 0.25]) {
    const diag = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.2, 0.04, 36.0)),
      mats.brickPath
    );
    diag.position.set(parkCx, PARK_TERRACE_HEIGHT + 0.003, parkCz);
    diag.rotation.y = angle;
    diag.receiveShadow = true;
    group.add(diag);
  }

  // Central brick promenade circle around the fountain
  const centralBrickDisc = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(7.2, 7.2, 0.05, 32)),
    mats.brickPath
  );
  centralBrickDisc.position.set(parkCx, PARK_TERRACE_HEIGHT + 0.008, parkCz);
  centralBrickDisc.receiveShadow = true;
  group.add(centralBrickDisc);

  // Stone perimeter curbs with openings for 4 cardinal concrete stairways
  const addParkRetainingCurb = (x: number, z: number, w: number, d: number) => {
    const curb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 0.56, d)), mats.curb);
    curb.position.set(x, SIDEWALK_HEIGHT + 0.28, z);
    curb.castShadow = true;
    curb.receiveShadow = true;
    group.add(curb);
    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      height: 0.9,
      blocksCamera: false,
    });
  };
  // North & South border curbs (leaving 4.2m stairways at x = 24)
  for (const sz of [parkCz - parkHalf, parkCz + parkHalf]) {
    addParkRetainingCurb(parkCx - 8.2, sz, 11.4, 0.55);
    addParkRetainingCurb(parkCx + 8.2, sz, 11.4, 0.55);
  }
  // West & East border curbs (leaving 4.2m stairways at z = -24)
  for (const sx of [parkCx - parkHalf, parkCx + parkHalf]) {
    addParkRetainingCurb(sx, parkCz - 8.2, 0.55, 11.4);
    addParkRetainingCurb(sx, parkCz + 8.2, 0.55, 11.4);
  }

  // 4 Cardinal Concrete Staircases connecting sidewalk (0.14m) -> park terrace (0.46m)
  const addStairway = (dirX: number, dirZ: number) => {
    const steps = 3;
    const stepDepth = 0.55;
    const stairWidth = 4.2;
    for (let s = 0; s < steps; s++) {
      const h = ((s + 1) / steps) * stepRise;
      const distOut = parkHalf + (steps - s) * stepDepth - stepDepth * 0.5;
      const isZAxis = dirZ !== 0;
      const geo = trackGeo(
        new THREE.BoxGeometry(
          isZAxis ? stairWidth : stepDepth + 0.04,
          h,
          isZAxis ? stepDepth + 0.04 : stairWidth
        )
      );
      const stepMesh = new THREE.Mesh(geo, mats.sidewalk);
      stepMesh.position.set(
        parkCx + dirX * distOut,
        SIDEWALK_HEIGHT + h / 2,
        parkCz + dirZ * distOut
      );
      stepMesh.castShadow = true;
      stepMesh.receiveShadow = true;
      group.add(stepMesh);
    }
    // Low stone cheek walls flanking each staircase
    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(
        trackGeo(
          new THREE.BoxGeometry(
            dirZ !== 0 ? 0.35 : 1.7,
            0.46,
            dirZ !== 0 ? 1.7 : 0.35
          )
        ),
        mats.curb
      );
      cheek.position.set(
        parkCx + dirX * (parkHalf + 0.85) + (dirZ !== 0 ? side * 2.25 : 0),
        SIDEWALK_HEIGHT + 0.23,
        parkCz + dirZ * (parkHalf + 0.85) + (dirX !== 0 ? side * 2.25 : 0)
      );
      cheek.castShadow = true;
      group.add(cheek);
    }
  };
  addStairway(0, -1);
  addStairway(0, 1);
  addStairway(-1, 0);
  addStairway(1, 0);

  // Central Tiered Civic Fountain
  const fountainGroup = new THREE.Group();
  fountainGroup.position.set(parkCx, PARK_TERRACE_HEIGHT + 0.02, parkCz);
  const basinOuter = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(4.3, 4.6, 0.62, 26)),
    mats.curb
  );
  basinOuter.position.y = 0.31;
  basinOuter.castShadow = true;
  basinOuter.receiveShadow = true;
  fountainGroup.add(basinOuter);

  const basinWater = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(3.85, 3.85, 0.46, 26)),
    mats.water
  );
  basinWater.position.y = 0.33;
  fountainGroup.add(basinWater);

  const fountainSpire = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.42, 0.72, 2.2, 16)),
    mats.curb
  );
  fountainSpire.position.y = 1.1;
  fountainSpire.castShadow = true;
  fountainGroup.add(fountainSpire);

  const fountainBowl = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.55, 0.58, 0.42, 18)),
    mats.curb
  );
  fountainBowl.position.y = 2.1;
  fountainBowl.castShadow = true;
  fountainGroup.add(fountainBowl);
  group.add(fountainGroup);

  colliders.push({
    minX: parkCx - 4.5,
    maxX: parkCx + 4.5,
    minZ: parkCz - 4.5,
    maxZ: parkCz + 4.5,
    height: 2.8,
    label: 'Central Fountain',
    blocksCamera: false,
  });

  // Landscaped Planters, Hedges & Flower Beds in Park Quadrants
  const planterCoords: Array<[number, number, number, number]> = [
    [16.5, -16.5, 3.4, 1.4],
    [31.5, -16.5, 3.4, 1.4],
    [16.5, -31.5, 3.4, 1.4],
    [31.5, -31.5, 3.4, 1.4],
  ];
  for (const [px, pz, pw, pd] of planterCoords) {
    const planterWall = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(pw, 0.42, pd)),
      mats.curb
    );
    planterWall.position.set(px, PARK_TERRACE_HEIGHT + 0.21, pz);
    planterWall.castShadow = true;
    planterWall.receiveShadow = true;
    group.add(planterWall);

    const hedge = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(pw - 0.35, 0.52, pd - 0.35)),
      mats.shrubFoliage
    );
    hedge.position.set(px, PARK_TERRACE_HEIGHT + 0.56, pz);
    hedge.castShadow = true;
    group.add(hedge);

    // Colorful ornamental flower clusters on top of planter border
    for (let f = -1; f <= 1; f++) {
      const bloom = new THREE.Mesh(
        trackGeo(new THREE.DodecahedronGeometry(0.24, 0)),
        mats.flowerBed
      );
      bloom.position.set(px + f * 0.95, PARK_TERRACE_HEIGHT + 0.82, pz);
      group.add(bloom);
    }

    colliders.push({
      minX: px - pw / 2,
      maxX: px + pw / 2,
      minZ: pz - pd / 2,
      maxZ: pz + pd / 2,
      height: 1.0,
      blocksCamera: false,
    });
  }

  // 8. Build Enterable Modern House at (x: 24, z: 76) facing -Z street
  const house = buildModernHouse(mats);
  group.add(house.group);
  for (const hc of house.colliders) {
    colliders.push(hc);
  }

  // Front lawn flanking house + brick border accent
  const lawnGeo = trackGeo(new THREE.BoxGeometry(10.5, 0.04, 13.0));
  const lawnLeft = new THREE.Mesh(lawnGeo, mats.grass);
  lawnLeft.position.set(14.5, SIDEWALK_HEIGHT + 0.02, 61.5);
  lawnLeft.receiveShadow = true;
  group.add(lawnLeft);

  const lawnRight = new THREE.Mesh(lawnGeo, mats.grass);
  lawnRight.position.set(33.5, SIDEWALK_HEIGHT + 0.02, 61.5);
  lawnRight.receiveShadow = true;
  group.add(lawnRight);

  // 9. Instanced Slatted Wood + Iron Park & Waterfront Benches
  const benchPositions: Array<[number, number, number, number]> = [
    [18.8, -18.8, PARK_TERRACE_HEIGHT, Math.PI * 0.25],
    [29.2, -18.8, PARK_TERRACE_HEIGHT, -Math.PI * 0.25],
    [18.8, -29.2, PARK_TERRACE_HEIGHT, Math.PI * 0.75],
    [29.2, -29.2, PARK_TERRACE_HEIGHT, -Math.PI * 0.75],
    [-12, 107.5, SIDEWALK_HEIGHT, Math.PI],
    [12, 107.5, SIDEWALK_HEIGHT, Math.PI],
    [36, 107.5, SIDEWALK_HEIGHT, Math.PI],
  ];
  const benchSeatGeo = trackGeo(new THREE.BoxGeometry(1.95, 0.08, 0.56));
  const benchBackGeo = trackGeo(new THREE.BoxGeometry(1.95, 0.42, 0.07));
  const benchLegGeo = trackGeo(new THREE.BoxGeometry(0.1, 0.42, 0.52));

  const benchSeatInst = new THREE.InstancedMesh(benchSeatGeo, mats.woodWarm, benchPositions.length);
  const benchBackInst = new THREE.InstancedMesh(benchBackGeo, mats.woodWarm, benchPositions.length);
  const benchLegInst = new THREE.InstancedMesh(benchLegGeo, mats.poleMetal, benchPositions.length * 2);
  benchSeatInst.castShadow = true;
  benchBackInst.castShadow = true;

  benchPositions.forEach(([bx, bz, by, rot], i) => {
    dummy.position.set(bx, by + 0.42, bz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    benchSeatInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(bx - Math.sin(rot) * 0.25, by + 0.68, bz - Math.cos(rot) * 0.25);
    dummy.updateMatrix();
    benchBackInst.setMatrixAt(i, dummy.matrix);

    for (let legIdx = 0; legIdx < 2; legIdx++) {
      const sideOff = legIdx === 0 ? -0.78 : 0.78;
      dummy.position.set(
        bx + Math.cos(rot) * sideOff,
        by + 0.21,
        bz - Math.sin(rot) * sideOff
      );
      dummy.updateMatrix();
      benchLegInst.setMatrixAt(i * 2 + legIdx, dummy.matrix);
    }
  });
  benchSeatInst.instanceMatrix.needsUpdate = true;
  benchBackInst.instanceMatrix.needsUpdate = true;
  benchLegInst.instanceMatrix.needsUpdate = true;
  benchSeatInst.computeBoundingSphere();
  benchBackInst.computeBoundingSphere();
  benchLegInst.computeBoundingSphere();
  group.add(benchSeatInst, benchBackInst, benchLegInst);

  // 10. Instanced Street Lights + Park Lamp Posts
  const lampPositions: Array<{ x: number; y: number; z: number; rotY: number }> = [];
  for (const roadX of ROAD_CENTERS) {
    for (let z = -96; z <= 96; z += 24) {
      if (ROAD_CENTERS.some((c) => Math.abs(z - c) < 10)) continue;
      lampPositions.push({ x: roadX - 6.6, y: SIDEWALK_HEIGHT, z, rotY: 0 });
      lampPositions.push({ x: roadX + 6.6, y: SIDEWALK_HEIGHT, z, rotY: Math.PI });
    }
  }

  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.12, 5.4, 8));
  const armGeo = trackGeo(new THREE.BoxGeometry(1.4, 0.09, 0.09));
  const headGeo = trackGeo(new THREE.BoxGeometry(0.55, 0.12, 0.28));

  const poleInst = new THREE.InstancedMesh(poleGeo, mats.poleMetal, lampPositions.length);
  const armInst = new THREE.InstancedMesh(armGeo, mats.poleMetal, lampPositions.length);
  const lampHeadInst = new THREE.InstancedMesh(headGeo, mats.lampGlow, lampPositions.length);
  poleInst.castShadow = true;

  lampPositions.forEach((lp, idx) => {
    const dir = lp.rotY === 0 ? 1 : -1;
    dummy.position.set(lp.x, lp.y + 2.7, lp.z);
    dummy.rotation.set(0, lp.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(lp.x + dir * 0.65, lp.y + 5.35, lp.z);
    dummy.updateMatrix();
    armInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(lp.x + dir * 1.15, lp.y + 5.26, lp.z);
    dummy.updateMatrix();
    lampHeadInst.setMatrixAt(idx, dummy.matrix);
  });

  poleInst.instanceMatrix.needsUpdate = true;
  armInst.instanceMatrix.needsUpdate = true;
  lampHeadInst.instanceMatrix.needsUpdate = true;
  poleInst.computeBoundingSphere();
  armInst.computeBoundingSphere();
  lampHeadInst.computeBoundingSphere();
  group.add(poleInst, armInst, lampHeadInst);

  // Ornate Park Lantern Posts inside Civic Park
  const parkLampCoords: Array<[number, number]> = [
    [21.4, -14.0],
    [26.6, -14.0],
    [21.4, -34.0],
    [26.6, -34.0],
    [14.0, -21.4],
    [34.0, -26.6],
  ];
  const parkPostGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.11, 3.2, 8));
  const parkGlobeGeo = trackGeo(new THREE.SphereGeometry(0.2, 10, 8));
  const parkPostInst = new THREE.InstancedMesh(parkPostGeo, mats.poleMetal, parkLampCoords.length);
  const parkGlobeInst = new THREE.InstancedMesh(parkGlobeGeo, mats.lampGlow, parkLampCoords.length);
  parkPostInst.castShadow = true;
  parkLampCoords.forEach(([lx, lz], i) => {
    dummy.position.set(lx, PARK_TERRACE_HEIGHT + 1.6, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    parkPostInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx, PARK_TERRACE_HEIGHT + 3.28, lz);
    dummy.updateMatrix();
    parkGlobeInst.setMatrixAt(i, dummy.matrix);
  });
  parkPostInst.instanceMatrix.needsUpdate = true;
  parkGlobeInst.instanceMatrix.needsUpdate = true;
  parkPostInst.computeBoundingSphere();
  parkGlobeInst.computeBoundingSphere();
  group.add(parkPostInst, parkGlobeInst);

  // 11. Natural Multi-Branching Trees with Crossed Botanical Leaf-Card Canopies (Reference Image 2)
  const treeCoords: Array<[number, number]> = [
    // Civic Park lush natural grove (clear of brick paths & fountain)
    [12.5, -12.5], [35.5, -12.5], [12.5, -35.5], [35.5, -35.5],
    [13.0, -19.0], [35.0, -19.0], [13.0, -29.0], [35.0, -29.0],
    [19.0, -13.0], [29.0, -13.0], [19.0, -35.0], [29.0, -35.0],
    // Sidewalk boulevard trees
    [-8, -10], [-8, -24], [-8, -38],
    [-8, 10], [-8, 24], [-8, 38],
    [8, 10], [8, 36],
    [-40, -10], [-40, 24],
    [56, -12], [56, 12], [56, -36], [56, 36],
    [-56, -12], [-56, 12], [-56, -36], [-56, 36],
    // House front yard & rear garden trees (clear of doorway walkway)
    [11.5, 62], [36.5, 62], [11.5, 84], [36.5, 84],
    // Waterfront promenade trees
    [-42, 108], [-18, 108], [18, 108], [42, 108],
    [-64, 108], [64, 108],
    // Outer greenbelt grove
    [-128, -90], [-134, -40], [-126, 20], [-132, 75],
    [128, -80], [132, -20], [126, 35], [130, 82],
    [-90, -128], [-30, -132], [35, -128], [92, -130],
  ];

  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.28, 2.7, 8));
  const limbGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.12, 1.8, 6));
  const leafPlaneGeo = trackGeo(new THREE.PlaneGeometry(2.35, 2.35));

  const trunkInst = new THREE.InstancedMesh(trunkGeo, mats.trunk, treeCoords.length);
  const limbInst = new THREE.InstancedMesh(limbGeo, mats.trunk, treeCoords.length * 3);
  const CARDS_PER_TREE = 12;
  const leafCardInst = new THREE.InstancedMesh(
    leafPlaneGeo,
    mats.leafCard,
    treeCoords.length * CARDS_PER_TREE
  );

  trunkInst.castShadow = true;
  limbInst.castShadow = true;
  leafCardInst.castShadow = true;
  leafCardInst.receiveShadow = true;

  const tintColor = new THREE.Color();
  const branchAngles = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];

  treeCoords.forEach(([tx, tz], i) => {
    const scaleVar = 0.88 + ((i * 37) % 34) / 100;
    const isParkTree = tx >= 9.5 && tx <= 38.5 && tz >= -38.5 && tz <= -9.5;
    const baseY = isParkTree
      ? PARK_TERRACE_HEIGHT
      : Math.abs(tx) < 108 && Math.abs(tz) < 108
        ? SIDEWALK_HEIGHT
        : Math.max(-0.08, getTerrainHeight(tx, tz));
    const treeRot = (i * 1.618) % (Math.PI * 2);

    // Main trunk
    dummy.position.set(tx, baseY + 1.35 * scaleVar, tz);
    dummy.rotation.set(0, treeRot, 0);
    dummy.scale.set(scaleVar, scaleVar, scaleVar);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    // 3 Angled Primary Branches radiating upward from upper trunk
    branchAngles.forEach((bAng, bIdx) => {
      const ang = treeRot + bAng;
      dummy.position.set(
        tx + Math.cos(ang) * 0.52 * scaleVar,
        baseY + (2.75 + bIdx * 0.12) * scaleVar,
        tz + Math.sin(ang) * 0.52 * scaleVar
      );
      dummy.rotation.set(0, -ang, -0.68);
      dummy.scale.set(scaleVar, scaleVar, scaleVar);
      dummy.updateMatrix();
      limbInst.setMatrixAt(i * 3 + bIdx, dummy.matrix);
    });

    // 12 Multi-angled Alpha-Cutout Botanical Leaf Cluster Cards forming an organic, sunlit crown
    for (let c = 0; c < CARDS_PER_TREE; c++) {
      const phi = (c * 2.39996 + treeRot) % (Math.PI * 2);
      const layer = Math.floor(c / 4); // 0=lower outer, 1=mid, 2=upper apex
      const rDist = (layer === 0 ? 1.15 : layer === 1 ? 0.72 : 0.25) * scaleVar;
      const yPos = baseY + (layer === 0 ? 3.25 : layer === 1 ? 4.05 : 4.75) * scaleVar;

      dummy.position.set(
        tx + Math.cos(phi) * rDist,
        yPos + ((c % 2) - 0.5) * 0.25,
        tz + Math.sin(phi) * rDist
      );
      dummy.rotation.set(
        ((c % 3) - 1) * 0.42,
        phi + 0.5,
        ((c % 2) - 0.5) * 0.38
      );
      const cardScale = scaleVar * (layer === 2 ? 0.85 : 1.05);
      dummy.scale.set(cardScale, cardScale, cardScale);
      dummy.updateMatrix();
      const idx = i * CARDS_PER_TREE + c;
      leafCardInst.setMatrixAt(idx, dummy.matrix);

      // Rich natural sunlit greens (deep emerald -> bright olive-green highlights)
      const hue = 0.26 + ((i * 13 + c * 7) % 16) * 0.0035;
      const sat = 0.48 + ((i + c) % 10) * 0.014;
      const lit = 0.42 + layer * 0.06 + ((c * 5) % 8) * 0.012;
      tintColor.setHSL(hue, sat, lit);
      leafCardInst.setColorAt(idx, tintColor);
    }

    if (Math.abs(tx) < CITY_LIMIT && Math.abs(tz) < CITY_LIMIT) {
      colliders.push({
        minX: tx - 0.42,
        maxX: tx + 0.42,
        minZ: tz - 0.42,
        maxZ: tz + 0.42,
        height: 4.5,
        blocksCamera: false,
      });
    }
  });

  trunkInst.instanceMatrix.needsUpdate = true;
  limbInst.instanceMatrix.needsUpdate = true;
  leafCardInst.instanceMatrix.needsUpdate = true;
  if (leafCardInst.instanceColor) leafCardInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  limbInst.computeBoundingSphere();
  leafCardInst.computeBoundingSphere();
  group.add(trunkInst, limbInst, leafCardInst);

  return {
    group,
    colliders,
    house,
    dispose: () => {
      house.dispose();
      geometriesToDispose.forEach((g) => g.dispose());
      localMaterials.forEach((m) => m.dispose());
    },
  };
}
