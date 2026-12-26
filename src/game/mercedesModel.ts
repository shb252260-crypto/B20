import * as THREE from 'three';
import {
  buildWheelAssembly,
  createPlateTexture,
  createVehicleShadowTexture,
  VehicleRig,
} from './vehicleTypes';

/**
 * Builds the distinct Silver 4-Door Executive Mercedes-inspired Sedan
 * (Reference Image 4: ANH-7852) with 3-box sedan proportions, diamond star grille,
 * 4-door greenhouse, chrome beltline, and outward-opening sedan doors.
 */
export function createMercedesSedan(): VehicleRig {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const chassisGroup = new THREE.Group();
  root.add(chassisGroup);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const silverPaint = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xdbe1e7,
      metalness: 0.78,
      roughness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    })
  );

  const glossBlack = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x151920,
      metalness: 0.3,
      roughness: 0.24,
      clearcoat: 0.9,
    })
  );

  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.14,
      metalness: 0.95,
    })
  );

  const interiorCharcoal = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e232b,
      roughness: 0.76,
      metalness: 0.06,
    })
  );

  const leatherSeatMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2c323c,
      roughness: 0.58,
      metalness: 0.08,
    })
  );

  const dashGlow = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      emissive: 0x3b82f6,
      emissiveIntensity: 1.2,
      roughness: 0.2,
    })
  );

  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1b2b3a,
      metalness: 0.14,
      roughness: 0.05,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
  );

  const tireMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.86, metalness: 0.04 })
  );

  const alloyDarkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2d343e, roughness: 0.26, metalness: 0.85 })
  );

  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xf8fafc,
      emissiveIntensity: 2.0,
      roughness: 0.1,
    })
  );

  const taillightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      emissive: 0xdc2626,
      emissiveIntensity: 0.95,
      roughness: 0.18,
    })
  );

  const reverseLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      emissive: 0xffffff,
      emissiveIntensity: 0.15,
      roughness: 0.2,
    })
  );

  const plateTex = createPlateTexture('ANH-7852', '#1d4ed8');
  textures.push(plateTex);
  const plateMat = trackMat(
    new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.35, metalness: 0.1 })
  );

  // Contact shadow
  const shadowTex = createVehicleShadowTexture();
  textures.push(shadowTex);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  const shadowPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.75, 5.65)), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.024;
  root.add(shadowPlane);

  const WHEEL_RADIUS = 0.35;
  const TRACK_HALF = 0.85;
  const FRONT_AXLE_Z = 1.44;
  const REAR_AXLE_Z = -1.38;
  const ARCH_RADIUS = 0.43;

  // 1. Narrow Central Chassis Core (between wheel arches)
  const coreShape = new THREE.Shape();
  coreShape.moveTo(-2.3, 0.24);
  coreShape.lineTo(2.3, 0.22);
  coreShape.lineTo(2.34, 0.56);
  coreShape.lineTo(2.04, 0.78);
  coreShape.lineTo(0.88, 0.9);
  coreShape.lineTo(0.75, 0.44);
  coreShape.lineTo(-1.12, 0.44);
  coreShape.lineTo(-1.32, 0.94);
  coreShape.lineTo(-2.22, 0.92);
  coreShape.lineTo(-2.32, 0.54);
  coreShape.closePath();

  const coreGeo = trackGeo(
    new THREE.ExtrudeGeometry(coreShape, {
      depth: 1.26,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2,
    })
  );
  coreGeo.translate(0, 0, -0.63);
  coreGeo.rotateY(-Math.PI / 2);
  coreGeo.computeVertexNormals();

  const coreMesh = new THREE.Mesh(coreGeo, interiorCharcoal);
  coreMesh.castShadow = true;
  coreMesh.receiveShadow = true;
  chassisGroup.add(coreMesh);

  // Silver Hood & Trunk Deck Panels
  const hoodDeck = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.44, 0.08, 1.38)),
    silverPaint
  );
  hoodDeck.position.set(0, 0.81, 1.56);
  hoodDeck.rotation.x = 0.085;
  hoodDeck.castShadow = true;
  chassisGroup.add(hoodDeck);

  const trunkDeck = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.42, 0.09, 0.96)),
    silverPaint
  );
  trunkDeck.position.set(0, 0.92, -1.78);
  trunkDeck.rotation.x = -0.05;
  trunkDeck.castShadow = true;
  chassisGroup.add(trunkDeck);

  // 2. Sculpted Outer Quarter Panels with Open Circular Wheel Arches
  const buildSideQuarter = () => {
    const s = new THREE.Shape();
    s.moveTo(-2.26, 0.26);
    s.lineTo(REAR_AXLE_Z - ARCH_RADIUS, 0.26);
    s.absarc(REAR_AXLE_Z, WHEEL_RADIUS, ARCH_RADIUS, Math.PI, 0, true);
    s.lineTo(FRONT_AXLE_Z - ARCH_RADIUS, 0.24);
    s.absarc(FRONT_AXLE_Z, WHEEL_RADIUS, ARCH_RADIUS, Math.PI, 0, true);
    s.lineTo(2.26, 0.24);
    s.lineTo(2.32, 0.56);
    s.lineTo(2.04, 0.78);
    s.lineTo(0.86, 0.9);
    s.lineTo(0.78, 0.34);
    s.lineTo(-1.02, 0.34);
    s.lineTo(-1.12, 0.94);
    s.lineTo(-2.22, 0.92);
    s.lineTo(-2.3, 0.54);
    s.closePath();

    const g = trackGeo(
      new THREE.ExtrudeGeometry(s, {
        depth: 0.21,
        bevelEnabled: true,
        bevelThickness: 0.04,
        bevelSize: 0.035,
        bevelSegments: 2,
      })
    );
    g.rotateY(-Math.PI / 2);
    g.computeVertexNormals();
    return g;
  };

  const quarterGeo = buildSideQuarter();
  for (const side of [-1, 1]) {
    const quarter = new THREE.Mesh(quarterGeo, silverPaint);
    quarter.position.x = side === 1 ? 0.89 : -0.68;
    quarter.castShadow = true;
    quarter.receiveShadow = true;
    chassisGroup.add(quarter);

    // Rear fixed door panel (between B-pillar and C-pillar: z = -0.15 .. -1.04)
    const rearDoorPanel = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.085, 0.58, 0.88)),
      silverPaint
    );
    rearDoorPanel.position.set(side * 0.835, 0.62, -0.6);
    rearDoorPanel.castShadow = true;
    chassisGroup.add(rearDoorPanel);

    const rearDoorGlass = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.03, 0.4, 0.76)),
      glassMat
    );
    rearDoorGlass.position.set(side * 0.75, 1.11, -0.58);
    rearDoorGlass.rotation.z = side * 0.22;
    rearDoorGlass.renderOrder = 2;
    chassisGroup.add(rearDoorGlass);

    const rearHandle = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.03, 0.035, 0.15)),
      chromeMat
    );
    rearHandle.position.set(side * 0.885, 0.81, -0.78);
    chassisGroup.add(rearHandle);

    // Chrome Window Beltline
    const chromeBelt = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.03, 0.025, 1.95)),
      chromeMat
    );
    chromeBelt.position.set(side * 0.81, 0.92, -0.15);
    chassisGroup.add(chromeBelt);
  }

  // 3. Mercedes Front Diamond Grille, Chrome Bar & Star Emblem, Swept Headlights & Plate
  const grilleHousing = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.92, 0.28, 0.08)),
    glossBlack
  );
  grilleHousing.position.set(0, 0.58, 2.32);
  chassisGroup.add(grilleHousing);

  const grilleFrame = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.96, 0.31, 0.05)),
    chromeMat
  );
  grilleFrame.position.set(0, 0.58, 2.3);
  chassisGroup.add(grilleFrame);

  const grilleBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.88, 0.035, 0.095)),
    chromeMat
  );
  grilleBar.position.set(0, 0.58, 2.33);
  chassisGroup.add(grilleBar);

  const starBadge = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 16)),
    chromeMat
  );
  starBadge.rotation.x = Math.PI / 2;
  starBadge.position.set(0, 0.58, 2.36);
  chassisGroup.add(starBadge);

  const lowerMeshBumper = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.66, 0.16, 0.1)),
    glossBlack
  );
  lowerMeshBumper.position.set(0, 0.31, 2.31);
  chassisGroup.add(lowerMeshBumper);

  const frontPlate = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.48, 0.11)),
    plateMat
  );
  frontPlate.position.set(0, 0.37, 2.37);
  chassisGroup.add(frontPlate);

  for (const side of [-1, 1]) {
    const headlamp = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.36, 0.1, 0.1)),
      headlightMat
    );
    headlamp.position.set(side * 0.66, 0.64, 2.26);
    headlamp.rotation.y = side * -0.2;
    chassisGroup.add(headlamp);
  }

  // 4. Executive 4-Seat Interior & Steering Wheel
  const floorMat = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.48, 0.05, 1.95)),
    interiorCharcoal
  );
  floorMat.position.set(0, 0.33, -0.18);
  chassisGroup.add(floorMat);

  const centerConsole = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.24, 0.3, 1.6)),
    interiorCharcoal
  );
  centerConsole.position.set(0, 0.48, -0.08);
  chassisGroup.add(centerConsole);

  const dashboard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.48, 0.28, 0.44)),
    interiorCharcoal
  );
  dashboard.position.set(0, 0.74, 0.66);
  chassisGroup.add(dashboard);

  const wideDisplay = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.76, 0.12, 0.04)),
    dashGlow
  );
  wideDisplay.position.set(0.22, 0.88, 0.46);
  chassisGroup.add(wideDisplay);

  const steeringWheelGroup = new THREE.Group();
  steeringWheelGroup.position.set(0.36, 0.8, 0.3);
  steeringWheelGroup.rotation.x = -0.35;
  const swRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.145, 0.018, 8, 22)),
    interiorCharcoal
  );
  const swSpoke = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.26, 0.025, 0.02)),
    chromeMat
  );
  steeringWheelGroup.add(swRim, swSpoke);
  chassisGroup.add(steeringWheelGroup);

  const steeringWheelAnchor = new THREE.Object3D();
  steeringWheelAnchor.position.set(0.36, 0.8, 0.3);
  chassisGroup.add(steeringWheelAnchor);

  const driverSeatAnchor = new THREE.Object3D();
  driverSeatAnchor.position.set(0.36, 0.48, -0.14);
  chassisGroup.add(driverSeatAnchor);

  const driverEntryStandAnchor = new THREE.Object3D();
  driverEntryStandAnchor.position.set(1.58, 0, -0.12);
  root.add(driverEntryStandAnchor);

  const driverHandleClosedAnchor = new THREE.Object3D();
  driverHandleClosedAnchor.position.set(0.895, 0.81, 0.04);
  chassisGroup.add(driverHandleClosedAnchor);

  // Front & Rear Seats
  for (const rz of [-0.16, -0.92]) {
    for (const side of [-1, 1]) {
      const seatBase = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.46, 0.12, 0.48)),
        leatherSeatMat
      );
      seatBase.position.set(side * 0.36, 0.43, rz);
      chassisGroup.add(seatBase);

      const seatBack = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.44, 0.58, 0.12)),
        leatherSeatMat
      );
      seatBack.position.set(side * 0.36, 0.72, rz - 0.24);
      seatBack.rotation.x = -0.18;
      chassisGroup.add(seatBack);
    }
  }

  // 5. Tall Executive Sedan Roofline, Windshield, Rear Window & Pillars
  const roof = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.32, 0.06, 1.46)),
    silverPaint
  );
  roof.position.set(0, 1.38, -0.22);
  roof.castShadow = true;
  chassisGroup.add(roof);

  const panoGlass = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.06, 0.068, 0.96)),
    glossBlack
  );
  panoGlass.position.set(0, 1.382, -0.12);
  chassisGroup.add(panoGlass);

  const windshield = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.34, 0.035, 0.88)),
    glassMat
  );
  windshield.position.set(0, 1.12, 0.68);
  windshield.rotation.x = 0.62;
  windshield.renderOrder = 2;
  chassisGroup.add(windshield);

  const rearWindow = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.28, 0.035, 0.82)),
    glassMat
  );
  rearWindow.position.set(0, 1.16, -1.16);
  rearWindow.rotation.x = -0.52;
  rearWindow.renderOrder = 2;
  chassisGroup.add(rearWindow);

  for (const side of [-1, 1]) {
    const aPillar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.07, 0.06, 0.88)),
      silverPaint
    );
    aPillar.position.set(side * 0.65, 1.12, 0.68);
    aPillar.rotation.x = 0.62;
    chassisGroup.add(aPillar);

    const bPillar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.065, 0.5, 0.1)),
      glossBlack
    );
    bPillar.position.set(side * 0.72, 1.13, -0.14);
    bPillar.rotation.z = side * 0.22;
    chassisGroup.add(bPillar);

    const cPillar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.11, 0.08, 0.84)),
      silverPaint
    );
    cPillar.position.set(side * 0.66, 1.16, -1.15);
    cPillar.rotation.x = -0.52;
    chassisGroup.add(cPillar);
  }

  // 6. Hinged Outward-Opening Front Sedan Doors + Side Mirrors
  const buildFrontSedanDoor = (side: 1 | -1) => {
    const doorPivot = new THREE.Group();
    doorPivot.position.set(side * 0.835, 0.62, 0.78);
    chassisGroup.add(doorPivot);

    const doorPanel = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.085, 0.58, 0.94)),
      silverPaint
    );
    doorPanel.position.set(0, 0, -0.47);
    doorPanel.castShadow = true;
    doorPivot.add(doorPanel);

    const handle = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.03, 0.035, 0.15)),
      chromeMat
    );
    handle.position.set(side * 0.05, 0.19, -0.74);
    doorPivot.add(handle);

    const doorGlass = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.03, 0.4, 0.78)),
      glassMat
    );
    doorGlass.position.set(-side * 0.075, 0.48, -0.5);
    doorGlass.rotation.z = side * 0.22;
    doorGlass.renderOrder = 2;
    doorPivot.add(doorGlass);

    // Side Mirror
    const mirrorStem = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.14, 0.04, 0.06)),
      glossBlack
    );
    mirrorStem.position.set(side * 0.08, 0.3, -0.14);
    doorPivot.add(mirrorStem);

    const mirrorCap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.15, 0.09, 0.12)),
      silverPaint
    );
    mirrorCap.position.set(side * 0.17, 0.33, -0.16);
    doorPivot.add(mirrorCap);

    return doorPivot;
  };

  const leftDoorPivot = buildFrontSedanDoor(1);
  const rightDoorPivot = buildFrontSedanDoor(-1);

  const driverHandlePivotAnchor = new THREE.Object3D();
  driverHandlePivotAnchor.position.set(0.06, 0.19, -0.74);
  leftDoorPivot.add(driverHandlePivotAnchor);

  // 7. Rear Fascia: Wrap-Around LED Taillights, Rear Star, Dual Exhausts & ANH-7852 Plate
  const rearStar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.065, 0.065, 0.02, 14)),
    chromeMat
  );
  rearStar.rotation.x = Math.PI / 2;
  rearStar.position.set(0, 0.82, -2.3);
  chassisGroup.add(rearStar);

  const rearPlate = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.48, 0.11)),
    plateMat
  );
  rearPlate.rotation.y = Math.PI;
  rearPlate.position.set(0, 0.67, -2.31);
  chassisGroup.add(rearPlate);

  const rearLowerTrim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.72, 0.15, 0.12)),
    glossBlack
  );
  rearLowerTrim.position.set(0, 0.31, -2.28);
  chassisGroup.add(rearLowerTrim);

  for (const side of [-1, 1]) {
    const tailLamp = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.46, 0.11, 0.09)),
      taillightMat
    );
    tailLamp.position.set(side * 0.64, 0.81, -2.27);
    tailLamp.rotation.y = side * 0.12;
    chassisGroup.add(tailLamp);

    const exhaust = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.18, 0.06, 0.12)),
      chromeMat
    );
    exhaust.position.set(side * 0.58, 0.27, -2.32);
    chassisGroup.add(exhaust);
  }

  const reverseStrip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.32, 0.035, 0.06)),
    reverseLightMat
  );
  reverseStrip.position.set(0, 0.77, -2.3);
  chassisGroup.add(reverseStrip);

  // 8. Four Luxury Multi-Spoke Wheels on Dedicated Pivots
  const frontLeft = buildWheelAssembly({
    radius: WHEEL_RADIUS,
    width: 0.24,
    spokeCount: 12,
    isLeft: true,
    tireMat,
    barrelMat: alloyDarkMat,
    spokeMat: chromeMat,
    hubAccentMat: chromeMat,
    rotorMat: chromeMat,
    trackGeo,
  });
  frontLeft.pivot.position.set(TRACK_HALF, WHEEL_RADIUS, FRONT_AXLE_Z);

  const frontRight = buildWheelAssembly({
    radius: WHEEL_RADIUS,
    width: 0.24,
    spokeCount: 12,
    isLeft: false,
    tireMat,
    barrelMat: alloyDarkMat,
    spokeMat: chromeMat,
    hubAccentMat: chromeMat,
    rotorMat: chromeMat,
    trackGeo,
  });
  frontRight.pivot.position.set(-TRACK_HALF, WHEEL_RADIUS, FRONT_AXLE_Z);

  const rearLeft = buildWheelAssembly({
    radius: WHEEL_RADIUS,
    width: 0.24,
    spokeCount: 12,
    isLeft: true,
    tireMat,
    barrelMat: alloyDarkMat,
    spokeMat: chromeMat,
    hubAccentMat: chromeMat,
    rotorMat: chromeMat,
    trackGeo,
  });
  rearLeft.pivot.position.set(TRACK_HALF, WHEEL_RADIUS, REAR_AXLE_Z);

  const rearRight = buildWheelAssembly({
    radius: WHEEL_RADIUS,
    width: 0.24,
    spokeCount: 12,
    isLeft: false,
    tireMat,
    barrelMat: alloyDarkMat,
    spokeMat: chromeMat,
    hubAccentMat: chromeMat,
    rotorMat: chromeMat,
    trackGeo,
  });
  rearRight.pivot.position.set(-TRACK_HALF, WHEEL_RADIUS, REAR_AXLE_Z);

  root.add(frontLeft.pivot, frontRight.pivot, rearLeft.pivot, rearRight.pivot);

  let spinAngle = 0;
  let doorsOpen = false;
  let entryDoorTimer = 0;
  let forcedLeftDoorProgress: number | null = null;
  let currentLeftDoorOpen = 0;

  const setDoorsOpen = (open: boolean) => {
    doorsOpen = open;
    entryDoorTimer = 0;
    forcedLeftDoorProgress = null;
  };

  const setDriverDoorProgress = (progress: number | null) => {
    forcedLeftDoorProgress =
      progress === null ? null : THREE.MathUtils.clamp(progress, 0, 1);
    entryDoorTimer = 0;
  };

  const triggerEntryDoorCycle = () => {
    entryDoorTimer = 0.85;
  };

  const updateVisuals = (
    forwardSpeed: number,
    steerAngle: number,
    isBraking: boolean,
    isReversing: boolean,
    accelPitch: number,
    turnRoll: number,
    suspensionHeave: number,
    dt: number,
    wheelGroundOffsets?: readonly [number, number, number, number]
  ) => {
    spinAngle += (forwardSpeed / WHEEL_RADIUS) * dt;
    frontLeft.spinGroup.rotation.x = spinAngle;
    frontRight.spinGroup.rotation.x = spinAngle;
    rearLeft.spinGroup.rotation.x = spinAngle;
    rearRight.spinGroup.rotation.x = spinAngle;

    frontLeft.pivot.rotation.y = steerAngle;
    frontRight.pivot.rotation.y = steerAngle;
    steeringWheelGroup.rotation.z = -steerAngle * 2.4;

    if (wheelGroundOffsets) {
      frontLeft.pivot.position.y = THREE.MathUtils.damp(
        frontLeft.pivot.position.y,
        WHEEL_RADIUS + wheelGroundOffsets[0],
        18,
        dt
      );
      frontRight.pivot.position.y = THREE.MathUtils.damp(
        frontRight.pivot.position.y,
        WHEEL_RADIUS + wheelGroundOffsets[1],
        18,
        dt
      );
      rearLeft.pivot.position.y = THREE.MathUtils.damp(
        rearLeft.pivot.position.y,
        WHEEL_RADIUS + wheelGroundOffsets[2],
        18,
        dt
      );
      rearRight.pivot.position.y = THREE.MathUtils.damp(
        rearRight.pivot.position.y,
        WHEEL_RADIUS + wheelGroundOffsets[3],
        18,
        dt
      );
    }

    chassisGroup.rotation.x = THREE.MathUtils.damp(chassisGroup.rotation.x, accelPitch, 10, dt);
    chassisGroup.rotation.z = THREE.MathUtils.damp(chassisGroup.rotation.z, turnRoll, 10, dt);
    chassisGroup.position.y = THREE.MathUtils.damp(
      chassisGroup.position.y,
      suspensionHeave,
      14,
      dt
    );

    taillightMat.emissiveIntensity = isBraking ? 3.5 : 0.95;
    reverseLightMat.emissiveIntensity = isReversing ? 2.6 : 0.15;

    if (entryDoorTimer > 0) {
      entryDoorTimer = Math.max(0, entryDoorTimer - dt);
    }
    const leftTarget =
      forcedLeftDoorProgress !== null
        ? forcedLeftDoorProgress
        : doorsOpen
          ? 1.0
          : entryDoorTimer > 0
            ? Math.sin((entryDoorTimer / 0.85) * Math.PI)
            : 0;
    const rightTarget = doorsOpen ? 1.0 : 0;

    if (forcedLeftDoorProgress !== null) {
      currentLeftDoorOpen = forcedLeftDoorProgress;
    } else {
      currentLeftDoorOpen = THREE.MathUtils.damp(currentLeftDoorOpen, leftTarget, 14, dt);
    }

    // Classic horizontal OUTWARD sedan doors:
    // Left door (x = +0.835, panel extends -Z) swings OUTWARD (+X) via NEGATIVE Y rotation!
    leftDoorPivot.rotation.y = -currentLeftDoorOpen * 1.05;
    // Right door (x = -0.835, panel extends -Z) swings OUTWARD (-X) via POSITIVE Y rotation!
    rightDoorPivot.rotation.y = THREE.MathUtils.damp(
      rightDoorPivot.rotation.y,
      rightTarget * 1.05,
      12,
      dt
    );
  };

  return {
    id: 'mercedes_sedan',
    displayName: 'Mercedes-Benz Sedan',
    root,
    chassisGroup,
    driverSeatAnchor,
    steeringWheelAnchor,
    driverEntryStandAnchor,
    driverHandleClosedAnchor,
    driverHandlePivotAnchor,
    doorType: 'sedan',
    dynamicsProfile: {
      massKg: 1840,
      maxForwardSpeed: 29.0,
      maxReverseSpeed: 9.8,
      driveAccel: 14.8,
      reverseAccel: 9.6,
      drivetrainGrip: 0.86, // Heavier executive street sedan with softer hill grip than AWD i8
      maxClimbSlopeTan: 1.0, // Confirmed 45 deg limit
      wheelBase: FRONT_AXLE_Z - REAR_AXLE_Z,
      trackHalf: TRACK_HALF,
      frontAxleZ: FRONT_AXLE_Z,
      rearAxleZ: REAR_AXLE_Z,
      wheelRadius: WHEEL_RADIUS,
      sillHeight: 0.26,
      intakeHeight: 0.72,
      roofHeight: 1.38,
      buoyancyFactor: 0.38,
    },
    seatingProfile: {
      seatBodyOffset: { x: 0, y: -0.945, z: -0.02 },
      torsoReclineX: -0.3,
      headPitchX: 0.21,
      hipPitchX: -1.7,
      hipSplayY: 0.08,
      kneeBendX: 0.34,
      anklePitchX: -0.2,
      shoulderPitchX: -0.78,
      shoulderYawY: 0.14,
      shoulderRollOutZ: 0.14,
      elbowBendX: -0.44,
      elbowRollZ: 0.14,
      wristRollZ: -0.32,
      wheelTurnArmBias: 0.26,
    },
    setDoorsOpen,
    getDoorsOpen: () => doorsOpen,
    setDriverDoorProgress,
    getDriverDoorProgress: () => currentLeftDoorOpen,
    triggerEntryDoorCycle,
    updateVisuals,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
