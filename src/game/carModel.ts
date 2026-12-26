import * as THREE from 'three';
import {
  buildWheelAssembly,
  createPlateTexture,
  createVehicleShadowTexture,
  VehicleRig,
} from './vehicleTypes';

export function createDrivableCar(): VehicleRig {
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

  // BMW i8 Reference Palette: Liquid Silver Metallic + Gloss Black Aero + Electric Blue Accents
  const silverMetallic = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd2dae2,
      metalness: 0.82,
      roughness: 0.19,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    })
  );

  const glossBlack = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x11151c,
      metalness: 0.35,
      roughness: 0.22,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08,
    })
  );

  const electricBlue = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a8cff,
      emissive: 0x0b4c8c,
      emissiveIntensity: 0.32,
      metalness: 0.62,
      roughness: 0.24,
    })
  );

  const interiorDark = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b2029,
      roughness: 0.78,
      metalness: 0.08,
    })
  );

  const seatLeather = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262d38,
      roughness: 0.62,
      metalness: 0.1,
    })
  );

  const dashGlow = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    })
  );

  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1a2d40,
      metalness: 0.15,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
  );

  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6edf4,
      roughness: 0.16,
      metalness: 0.94,
    })
  );

  const tireMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x14161a,
      roughness: 0.86,
      metalness: 0.04,
    })
  );

  const rimDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x191e26,
      roughness: 0.28,
      metalness: 0.82,
    })
  );

  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xe0f2fe,
      emissiveIntensity: 2.1,
      roughness: 0.1,
    })
  );

  const taillightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      emissive: 0xef4444,
      emissiveIntensity: 0.95,
      roughness: 0.18,
    })
  );

  const reverseLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0xffffff,
      emissiveIntensity: 0.15,
      roughness: 0.2,
    })
  );

  const plateTex = createPlateTexture('BMW-i8', '#0284c7');
  textures.push(plateTex);
  const plateMat = trackMat(
    new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.35, metalness: 0.1 })
  );

  // Ground Contact Shadow
  const shadowTex = createVehicleShadowTexture();
  textures.push(shadowTex);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  const shadowPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.75, 5.45)), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.024;
  root.add(shadowPlane);

  // Wheel coordinates (strictly centered in open wheel wells!)
  const WHEEL_RADIUS = 0.35;
  const TRACK_HALF = 0.86;
  const FRONT_AXLE_Z = 1.38;
  const REAR_AXLE_Z = -1.36;
  const ARCH_RADIUS = 0.44;

  // 1. Narrow Central Chassis Core & Wheel-Well Liner Tub (width = 1.28m -> x: -0.64..+0.64, completely inside tires!)
  const coreShape = new THREE.Shape();
  coreShape.moveTo(-2.16, 0.22);
  coreShape.lineTo(2.2, 0.18);
  coreShape.lineTo(2.26, 0.42);
  coreShape.lineTo(1.98, 0.64);
  coreShape.lineTo(0.84, 0.78);
  coreShape.lineTo(0.7, 0.42);
  coreShape.lineTo(-0.88, 0.42);
  coreShape.lineTo(-1.08, 0.86);
  coreShape.lineTo(-2.06, 0.84);
  coreShape.lineTo(-2.22, 0.52);
  coreShape.closePath();

  const coreGeo = trackGeo(
    new THREE.ExtrudeGeometry(coreShape, {
      depth: 1.28,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2,
    })
  );
  coreGeo.translate(0, 0, -0.64);
  coreGeo.rotateY(-Math.PI / 2);
  coreGeo.computeVertexNormals();

  const coreTub = new THREE.Mesh(coreGeo, glossBlack);
  coreTub.castShadow = true;
  coreTub.receiveShadow = true;
  chassisGroup.add(coreTub);

  // Sculpted Silver Hood & Rear Deck Center Skins over the black core
  const hoodSkin = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.32, 0.06, 1.38)),
    silverMetallic
  );
  hoodSkin.position.set(0, 0.71, 1.48);
  hoodSkin.rotation.x = 0.125;
  hoodSkin.castShadow = true;
  chassisGroup.add(hoodSkin);

  // Black U-shaped Hood Air Vent Scoop (signature i8 detail!)
  const hoodScoop = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.72, 0.045, 0.66)),
    glossBlack
  );
  hoodScoop.position.set(0, 0.755, 1.46);
  hoodScoop.rotation.x = 0.125;
  chassisGroup.add(hoodScoop);

  // 2. Sculpted Outer Side Fenders & Rocker Panels WITH TRUE CIRCULAR WHEEL-ARCH CUTOUTS!
  // Shape in (z, y): after rotateY(-PI/2), shape +X maps to +Z (front)
  const buildSideQuarterShell = () => {
    const s = new THREE.Shape();
    // Start rear bottom
    s.moveTo(-2.14, 0.24);
    // Rear wheel arch cutout around z = REAR_AXLE_Z (-1.36)
    s.lineTo(REAR_AXLE_Z - ARCH_RADIUS, 0.24);
    s.absarc(REAR_AXLE_Z, WHEEL_RADIUS, ARCH_RADIUS, Math.PI, 0, true);
    // Center rocker sill (doors sit above y = 0.32!)
    s.lineTo(FRONT_AXLE_Z - ARCH_RADIUS, 0.22);
    // Front wheel arch cutout around z = FRONT_AXLE_Z (+1.38)
    s.absarc(FRONT_AXLE_Z, WHEEL_RADIUS, ARCH_RADIUS, Math.PI, 0, true);
    // Front nose lower bumper
    s.lineTo(2.16, 0.2);
    s.lineTo(2.22, 0.44);
    s.lineTo(1.94, 0.64);
    s.lineTo(0.84, 0.78);
    // Dip down for butterfly door opening!
    s.lineTo(0.68, 0.36);
    s.lineTo(-0.78, 0.36);
    // Rise along rear flying haunch
    s.lineTo(-1.02, 0.86);
    s.lineTo(-2.06, 0.84);
    s.lineTo(-2.18, 0.52);
    s.closePath();

    const g = trackGeo(
      new THREE.ExtrudeGeometry(s, {
        depth: 0.22,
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

  const sideQuarterGeo = buildSideQuarterShell();
  for (const side of [-1, 1]) {
    const sideShell = new THREE.Mesh(sideQuarterGeo, silverMetallic);
    // Position outside central core (x: ±0.66 .. ±0.88)
    sideShell.position.x = side === 1 ? 0.9 : -0.68;
    sideShell.castShadow = true;
    sideShell.receiveShadow = true;
    chassisGroup.add(sideShell);

    // Signature i8 Electric-Blue Rocker Trim Accent
    const blueRocker = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.05, 0.045, 1.56)),
      electricBlue
    );
    blueRocker.position.set(side * 0.935, 0.25, 0.01);
    chassisGroup.add(blueRocker);
  }

  // 3. Front Bumper, Twin Kidney Grilles (with Blue Outline) & Swept LED Headlights
  const frontSplitter = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.88, 0.055, 0.22)),
    glossBlack
  );
  frontSplitter.position.set(0, 0.19, 2.21);
  chassisGroup.add(frontSplitter);

  for (const side of [-1, 1]) {
    const kidneyOuter = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.42, 0.18, 0.06)),
      electricBlue
    );
    kidneyOuter.position.set(side * 0.25, 0.46, 2.26);
    kidneyOuter.rotation.y = side * -0.06;
    chassisGroup.add(kidneyOuter);

    const kidneyInner = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.36, 0.13, 0.075)),
      glossBlack
    );
    kidneyInner.position.set(side * 0.25, 0.46, 2.265);
    kidneyInner.rotation.y = side * -0.06;
    chassisGroup.add(kidneyInner);

    // Lower black front aero fangs
    const aeroFang = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.36, 0.22, 0.12)),
      glossBlack
    );
    aeroFang.position.set(side * 0.68, 0.32, 2.22);
    aeroFang.rotation.y = side * -0.18;
    chassisGroup.add(aeroFang);

    // Swept LED DRL Headlights
    const headlamp = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.38, 0.068, 0.1)),
      headlightMat
    );
    headlamp.position.set(side * 0.66, 0.54, 2.19);
    headlamp.rotation.y = side * -0.18;
    chassisGroup.add(headlamp);

    const headlampBlue = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.36, 0.022, 0.11)),
      electricBlue
    );
    headlampBlue.position.set(side * 0.66, 0.495, 2.195);
    headlampBlue.rotation.y = side * -0.18;
    chassisGroup.add(headlampBlue);
  }

  // Roundel Emblem on Front Nose & Rear
  for (const [ez, erot] of [
    [2.24, -0.3],
    [-2.22, 0.15],
  ] as const) {
    const emblem = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.018, 14)),
      electricBlue
    );
    emblem.rotation.x = Math.PI / 2 + erot;
    emblem.position.set(0, ez > 0 ? 0.6 : 0.78, ez);
    chassisGroup.add(emblem);
  }

  // 4. Visible Cockpit Interior (Seats, Dashboard, Gauges, Turning Steering Wheel)
  const cabinFloor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.48, 0.04, 1.65)),
    interiorDark
  );
  cabinFloor.position.set(0, 0.285, -0.06);
  chassisGroup.add(cabinFloor);

  const centerTunnel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.24, 0.28, 1.42)),
    interiorDark
  );
  centerTunnel.position.set(0, 0.47, -0.04);
  chassisGroup.add(centerTunnel);

  const dashboard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.46, 0.24, 0.44)),
    interiorDark
  );
  dashboard.position.set(0, 0.7, 0.6);
  chassisGroup.add(dashboard);

  const gaugeScreen = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.34, 0.1, 0.04)),
    dashGlow
  );
  gaugeScreen.position.set(0.36, 0.79, 0.43);
  chassisGroup.add(gaugeScreen);

  const centerScreen = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.24, 0.12, 0.04)),
    dashGlow
  );
  centerScreen.position.set(0, 0.83, 0.45);
  chassisGroup.add(centerScreen);

  // Turning Steering Wheel + Anchor for Driver Hands
  const steeringWheelGroup = new THREE.Group();
  steeringWheelGroup.position.set(0.36, 0.76, 0.25);
  steeringWheelGroup.rotation.x = -0.35;
  const swRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.145, 0.018, 8, 22)),
    interiorDark
  );
  const swSpoke = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.26, 0.026, 0.02)),
    chromeMat
  );
  const swHub = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 12)),
    electricBlue
  );
  swHub.rotation.x = Math.PI / 2;
  steeringWheelGroup.add(swRim, swSpoke, swHub);
  chassisGroup.add(steeringWheelGroup);

  const steeringWheelAnchor = new THREE.Object3D();
  steeringWheelAnchor.position.set(0.36, 0.76, 0.25);
  chassisGroup.add(steeringWheelAnchor);

  const driverSeatAnchor = new THREE.Object3D();
  driverSeatAnchor.position.set(0.36, 0.41, -0.16);
  chassisGroup.add(driverSeatAnchor);

  const driverEntryStandAnchor = new THREE.Object3D();
  driverEntryStandAnchor.position.set(1.52, 0, -0.14);
  root.add(driverEntryStandAnchor);

  const driverHandleClosedAnchor = new THREE.Object3D();
  driverHandleClosedAnchor.position.set(0.9, 0.7, -0.24);
  chassisGroup.add(driverHandleClosedAnchor);

  for (const side of [-1, 1]) {
    const seatBase = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.46, 0.1, 0.48)),
      seatLeather
    );
    seatBase.position.set(side * 0.36, 0.365, -0.16);
    chassisGroup.add(seatBase);

    const seatBack = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.44, 0.62, 0.12)),
      seatLeather
    );
    seatBack.position.set(side * 0.36, 0.69, -0.44);
    seatBack.rotation.x = -0.34;
    chassisGroup.add(seatBack);

    const headrest = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.22, 0.16, 0.09)),
      electricBlue
    );
    headrest.position.set(side * 0.36, 1.0, -0.55);
    headrest.rotation.x = -0.22;
    chassisGroup.add(headrest);
  }

  // 5. Roofline, Windshield, Rear Fastback Glass & Flying Buttress C-Pillars
  const roofPanel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.22, 0.055, 1.18)),
    glossBlack
  );
  roofPanel.position.set(0, 1.305, -0.24);
  roofPanel.castShadow = true;
  chassisGroup.add(roofPanel);

  const windshield = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.32, 0.035, 0.94)),
    glassMat
  );
  windshield.position.set(0, 1.01, 0.62);
  windshield.rotation.x = 0.56;
  windshield.renderOrder = 2;
  chassisGroup.add(windshield);

  const rearGlass = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.24, 0.035, 1.04)),
    glassMat
  );
  rearGlass.position.set(0, 1.06, -1.26);
  rearGlass.rotation.x = -0.38;
  rearGlass.renderOrder = 2;
  chassisGroup.add(rearGlass);

  for (const side of [-1, 1]) {
    const aPillar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.075, 0.065, 0.95)),
      glossBlack
    );
    aPillar.position.set(side * 0.64, 1.02, 0.61);
    aPillar.rotation.x = 0.56;
    chassisGroup.add(aPillar);

    // Signature BMW i8 Floating Flying Buttress C-Pillar
    const buttress = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.14, 0.08, 1.24)),
      silverMetallic
    );
    buttress.position.set(side * 0.72, 1.05, -1.34);
    buttress.rotation.x = -0.36;
    buttress.castShadow = true;
    chassisGroup.add(buttress);
  }

  // 6. Functional Butterfly Doors (hinged at A-pillar upper corner, swing OUTWARD & UPWARD!)
  const buildButterflyDoor = (side: 1 | -1) => {
    const doorPivot = new THREE.Group();
    // Exact upper-front A-pillar hinge point; YXZ order applies outward roll -> lift -> outward yaw
    doorPivot.rotation.order = 'YXZ';
    doorPivot.position.set(side * 0.84, 0.76, 0.66);
    chassisGroup.add(doorPivot);

    // Main sculpted lower door skin
    const doorSkin = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.09, 0.44, 1.42)),
      silverMetallic
    );
    doorSkin.position.set(0, -0.2, -0.71);
    doorSkin.castShadow = true;
    doorPivot.add(doorSkin);

    // Lower gloss-black aero intake blade on door
    const doorBlade = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.105, 0.14, 1.22)),
      glossBlack
    );
    doorBlade.position.set(0, -0.32, -0.72);
    doorPivot.add(doorBlade);

    // Flush sports exterior door handle
    const handlePlate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.032, 0.036, 0.16)),
      glossBlack
    );
    handlePlate.position.set(side * 0.052, -0.06, -0.9);
    doorPivot.add(handlePlate);

    // Door upper window frame + glass
    const doorGlass = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.03, 0.34, 1.02)),
      glassMat
    );
    doorGlass.position.set(-side * 0.05, 0.18, -0.74);
    doorGlass.rotation.z = side * 0.24;
    doorGlass.renderOrder = 2;
    doorPivot.add(doorGlass);

    const doorFrameTop = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.05, 0.045, 0.96)),
      glossBlack
    );
    doorFrameTop.position.set(-side * 0.09, 0.35, -0.78);
    doorPivot.add(doorFrameTop);

    // Sleek i8 Side Mirror on stem
    const mirrorStem = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.18, 0.04, 0.065)),
      glossBlack
    );
    mirrorStem.position.set(side * 0.11, 0.04, -0.18);
    doorPivot.add(mirrorStem);

    const mirrorHousing = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.16, 0.085, 0.13)),
      silverMetallic
    );
    mirrorHousing.position.set(side * 0.2, 0.07, -0.2);
    doorPivot.add(mirrorHousing);

    return doorPivot;
  };

  const leftDoorPivot = buildButterflyDoor(1);
  const rightDoorPivot = buildButterflyDoor(-1);

  const driverHandlePivotAnchor = new THREE.Object3D();
  driverHandlePivotAnchor.position.set(0.06, -0.06, -0.9);
  leftDoorPivot.add(driverHandlePivotAnchor);

  // 7. Rear Fascia: U-Taillights, Black Center Trunk Panel, Blue C-Accents, Diffuser & Plate
  const rearBlackPanel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.2, 0.44, 0.08)),
    glossBlack
  );
  rearBlackPanel.position.set(0, 0.6, -2.21);
  chassisGroup.add(rearBlackPanel);

  const rearDiffuser = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.78, 0.18, 0.14)),
    glossBlack
  );
  rearDiffuser.position.set(0, 0.28, -2.21);
  chassisGroup.add(rearDiffuser);

  for (const side of [-1, 1]) {
    const tailLamp = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.46, 0.09, 0.09)),
      taillightMat
    );
    tailLamp.position.set(side * 0.62, 0.74, -2.19);
    chassisGroup.add(tailLamp);

    const rearBlueC = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.24, 0.22, 0.05)),
      electricBlue
    );
    rearBlueC.position.set(side * 0.72, 0.46, -2.22);
    chassisGroup.add(rearBlueC);
  }

  const reverseBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.42, 0.04, 0.06)),
    reverseLightMat
  );
  reverseBar.position.set(0, 0.72, -2.23);
  chassisGroup.add(reverseBar);

  const plateMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.48, 0.12)),
    plateMat
  );
  plateMesh.rotation.y = Math.PI;
  plateMesh.position.set(0, 0.54, -2.26);
  chassisGroup.add(plateMesh);

  // 8. Four Wheels attached cleanly to Vehicle Root via dedicated Wheel Pivots!
  const frontLeft = buildWheelAssembly({
    radius: WHEEL_RADIUS,
    width: 0.25,
    spokeCount: 10,
    isLeft: true,
    tireMat,
    barrelMat: rimDarkMat,
    spokeMat: chromeMat,
    hubAccentMat: electricBlue,
    rotorMat: chromeMat,
    trackGeo,
  });
  frontLeft.pivot.position.set(TRACK_HALF, WHEEL_RADIUS, FRONT_AXLE_Z);

  const frontRight = buildWheelAssembly({
    radius: WHEEL_RADIUS,
    width: 0.25,
    spokeCount: 10,
    isLeft: false,
    tireMat,
    barrelMat: rimDarkMat,
    spokeMat: chromeMat,
    hubAccentMat: electricBlue,
    rotorMat: chromeMat,
    trackGeo,
  });
  frontRight.pivot.position.set(-TRACK_HALF, WHEEL_RADIUS, FRONT_AXLE_Z);

  const rearLeft = buildWheelAssembly({
    radius: WHEEL_RADIUS,
    width: 0.26,
    spokeCount: 10,
    isLeft: true,
    tireMat,
    barrelMat: rimDarkMat,
    spokeMat: chromeMat,
    hubAccentMat: electricBlue,
    rotorMat: chromeMat,
    trackGeo,
  });
  rearLeft.pivot.position.set(TRACK_HALF, WHEEL_RADIUS, REAR_AXLE_Z);

  const rearRight = buildWheelAssembly({
    radius: WHEEL_RADIUS,
    width: 0.26,
    spokeCount: 10,
    isLeft: false,
    tireMat,
    barrelMat: rimDarkMat,
    spokeMat: chromeMat,
    hubAccentMat: electricBlue,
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
    // 1. Wheel spin, steering & individual per-wheel terrain travel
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

    // 2. Chassis suspension
    chassisGroup.rotation.x = THREE.MathUtils.damp(chassisGroup.rotation.x, accelPitch, 10, dt);
    chassisGroup.rotation.z = THREE.MathUtils.damp(chassisGroup.rotation.z, turnRoll, 10, dt);
    chassisGroup.position.y = THREE.MathUtils.damp(
      chassisGroup.position.y,
      suspensionHeave,
      14,
      dt
    );

    // 3. Brake & Reverse lights
    taillightMat.emissiveIntensity = isBraking ? 3.5 : 0.95;
    reverseLightMat.emissiveIntensity = isReversing ? 2.6 : 0.15;

    // 4. Butterfly Doors: outward (-Y left / +Y right) + upward (+X lift) hinge rotation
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

    // YXZ Euler: R_y(-0.58) swings -Z door panel OUTWARD toward +X; R_x(+0.50) lifts -Z door UPWARD toward +Y
    leftDoorPivot.rotation.y = -currentLeftDoorOpen * 0.58;
    leftDoorPivot.rotation.x = currentLeftDoorOpen * 0.5;
    leftDoorPivot.rotation.z = -currentLeftDoorOpen * 0.2;

    // Right butterfly door mirrors outward on X = -0.84
    rightDoorPivot.rotation.y = THREE.MathUtils.damp(
      rightDoorPivot.rotation.y,
      rightTarget * 0.58,
      12,
      dt
    );
    rightDoorPivot.rotation.x = THREE.MathUtils.damp(
      rightDoorPivot.rotation.x,
      rightTarget * 0.5,
      12,
      dt
    );
    rightDoorPivot.rotation.z = THREE.MathUtils.damp(
      rightDoorPivot.rotation.z,
      rightTarget * 0.2,
      12,
      dt
    );
  };

  return {
    id: 'bmw_i8',
    displayName: 'BMW i8 Coupe',
    root,
    chassisGroup,
    driverSeatAnchor,
    steeringWheelAnchor,
    driverEntryStandAnchor,
    driverHandleClosedAnchor,
    driverHandlePivotAnchor,
    doorType: 'butterfly',
    dynamicsProfile: {
      massKg: 1485,
      maxForwardSpeed: 30.0,
      maxReverseSpeed: 10.0,
      driveAccel: 17.5,
      reverseAccel: 10.8,
      drivetrainGrip: 1.08, // Lightweight hybrid e-AWD torque
      maxClimbSlopeTan: 1.0, // Confirmed 45 deg limit
      wheelBase: FRONT_AXLE_Z - REAR_AXLE_Z,
      trackHalf: TRACK_HALF,
      frontAxleZ: FRONT_AXLE_Z,
      rearAxleZ: REAR_AXLE_Z,
      wheelRadius: WHEEL_RADIUS,
      sillHeight: 0.24,
      intakeHeight: 0.65,
      roofHeight: 1.31,
      buoyancyFactor: 0.32,
    },
    seatingProfile: {
      seatBodyOffset: { x: 0, y: -0.935, z: -0.02 },
      torsoReclineX: -0.45,
      headPitchX: 0.33,
      hipPitchX: -1.72,
      hipSplayY: 0.07,
      kneeBendX: 0.3,
      anklePitchX: -0.2,
      shoulderPitchX: -0.7,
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
