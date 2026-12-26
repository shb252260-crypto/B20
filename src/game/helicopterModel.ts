import * as THREE from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { VehicleId } from '../types/game';
import { CityMaterialLibrary } from './materials';
import {
  createVehicleShadowTexture,
  HelicopterCockpitTelemetry,
  VehicleDynamicsProfile,
  VehicleRig,
} from './vehicleTypes';
import { createHelicopterAvionics } from './helicopterAvionics';

export const HELICOPTER_OBJ_URL = '/assets/aistudio/__________________.obj_2c7476a6.txt';

/**
 * Calibrated from actual MD-07 OBJ vertex bounds:
 * - Landing_Skids_01/02 minY = -1.411 -> +1.411m Y shift seats skids flush at y = 0.
 * - Raw OBJ nose points -Z, tail points +Z, Left_Front_Door is at -X.
 * - Rotating 180 deg around Y aligns Nose -> +Z_local and Left_Front_Door -> +X_local.
 */
const OBJ_SKID_GROUND_OFFSET_Y = 1.411;
const MAIN_ROTOR_PIVOT_OBJ = new THREE.Vector3(0.0, 1.59, -0.32);
const TAIL_ROTOR_PIVOT_OBJ = new THREE.Vector3(-0.1, 0.28, 5.82);
const LEFT_FRONT_DOOR_HINGE_OBJ = new THREE.Vector3(-0.99, 0.0, -2.05);
const LEFT_FRONT_HANDLE_OBJ = new THREE.Vector3(-1.005, 0.14, -1.0392);
// Exact cockpit flight-control hinge pivots in raw OBJ coordinates:
const CYCLIC_PIVOT_OBJ = new THREE.Vector3(-0.42, 0.88 - OBJ_SKID_GROUND_OFFSET_Y, -2.56);
const COLLECTIVE_PIVOT_OBJ = new THREE.Vector3(-0.66, 1.02 - OBJ_SKID_GROUND_OFFSET_Y, -2.11);
const PEDAL_PIVOT_OBJ = new THREE.Vector3(-0.42, 0.90 - OBJ_SKID_GROUND_OFFSET_Y, -2.74);

export type HelicopterEngineState = 'off' | 'starting' | 'running' | 'stopping';

export interface HelicopterModelOptions {
  objText?: string;
  objUrl?: string;
  mtlText?: string;
}

const HELICOPTER_DYNAMICS: VehicleDynamicsProfile = {
  massKg: 1420,
  maxForwardSpeed: 48.0,
  maxReverseSpeed: 12.0,
  driveAccel: 0.0, // Stage 1 grounded; Stage 2 introduces flight dynamics
  reverseAccel: 0.0,
  drivetrainGrip: 1.0,
  maxClimbSlopeTan: 0.35,
  wheelBase: 3.6,
  trackHalf: 0.94,
  frontAxleZ: 1.8,
  rearAxleZ: -1.8,
  wheelRadius: 0.0,
  sillHeight: 0.78,
  intakeHeight: 2.4,
  roofHeight: 3.05,
  buoyancyFactor: 0.35,
};

interface FallbackPbrMaterials {
  byName: Record<string, THREE.Material>;
  glass: THREE.MeshPhysicalMaterial;
  dashboard: THREE.MeshStandardMaterial;
  noseSearch: THREE.MeshStandardMaterial;
  bellySearch: THREE.MeshStandardMaterial;
  navLeftRed: THREE.MeshStandardMaterial;
  navRightGreen: THREE.MeshStandardMaterial;
  tailStrobeWhite: THREE.MeshStandardMaterial;
  tailBeaconRed: THREE.MeshStandardMaterial;
  cockpitDomeWhite: THREE.MeshStandardMaterial;
  allMaterials: THREE.Material[];
}

function createMd07FallbackMaterials(): FallbackPbrMaterials {
  const allMaterials: THREE.Material[] = [];
  const track = <T extends THREE.Material>(m: T): T => {
    allMaterials.push(m);
    return m;
  };

  // Primary exterior & mechanical PBR materials mapped to exact OBJ usemtl names
  const fuselagePbr = track(
    new THREE.MeshPhysicalMaterial({
      name: 'Mat_Fuselage_PBR',
      color: 0xe8edf3,
      metalness: 0.32,
      roughness: 0.24,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    })
  );

  const navyPaint = track(
    new THREE.MeshPhysicalMaterial({
      name: 'Mat_Navy_Paint',
      color: 0x102548,
      metalness: 0.42,
      roughness: 0.25,
      clearcoat: 0.85,
      clearcoatRoughness: 0.08,
    })
  );

  const charcoalSkidsHub = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Charcoal_Skids_Hub',
      color: 0x22262f,
      metalness: 0.48,
      roughness: 0.52,
    })
  );

  const rotorCarbonMatte = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Rotor_Carbon_Matte',
      color: 0x181b21,
      metalness: 0.18,
      roughness: 0.72,
    })
  );

  const silverBrushed = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Silver_Brushed',
      color: 0xcbd5e1,
      metalness: 0.86,
      roughness: 0.28,
    })
  );

  const glass = track(
    new THREE.MeshPhysicalMaterial({
      name: 'Mat_Glass_Smoked_Tinted',
      color: 0x142233,
      metalness: 0.14,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
  );

  const interiorDarkGrey = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Interior_DarkGrey',
      color: 0x20252d,
      metalness: 0.08,
      roughness: 0.78,
    })
  );

  const interiorLeather = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Interior_Leather',
      color: 0x2c333f,
      metalness: 0.08,
      roughness: 0.58,
    })
  );

  const safetyOrange = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Safety_Orange',
      color: 0xf97316,
      metalness: 0.12,
      roughness: 0.34,
      emissive: 0x431407,
      emissiveIntensity: 0.15,
    })
  );

  const chromeHandlesMast = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Chrome_Handles_Mast',
      color: 0xf1f5f9,
      metalness: 0.94,
      roughness: 0.15,
    })
  );

  const dashboard = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_Dashboard',
      color: 0x0f172a,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.2,
      metalness: 0.2,
      roughness: 0.25,
    })
  );

  const pilotUniform = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Pilot_Navy_Uniform',
      color: 0x172554,
      metalness: 0.06,
      roughness: 0.76,
    })
  );

  const pilotHelmet = track(
    new THREE.MeshPhysicalMaterial({
      name: 'Mat_Pilot_Helmet',
      color: 0xf1f5f9,
      metalness: 0.22,
      roughness: 0.24,
      clearcoat: 0.85,
    })
  );

  // 7 Aviation & Search Light Emissive Materials
  const noseSearch = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Light_Nose_Search_White',
      color: 0xe2e8f0,
      emissive: 0xffffff,
      emissiveIntensity: 0.15,
      roughness: 0.12,
      metalness: 0.1,
    })
  );

  const bellySearch = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Light_Belly_Search_Orange',
      color: 0xfdba74,
      emissive: 0xff8c1a,
      emissiveIntensity: 0.15,
      roughness: 0.15,
      metalness: 0.1,
    })
  );

  const navLeftRed = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Light_Nav_Left_Red',
      color: 0x991b1b,
      emissive: 0xef4444,
      emissiveIntensity: 0.18,
      roughness: 0.16,
    })
  );

  const navRightGreen = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Light_Nav_Right_Green',
      color: 0x166534,
      emissive: 0x22c55e,
      emissiveIntensity: 0.18,
      roughness: 0.16,
    })
  );

  const tailStrobeWhite = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Light_Tail_Strobe_White',
      color: 0xe2e8f0,
      emissive: 0xf8fafc,
      emissiveIntensity: 0.1,
      roughness: 0.12,
    })
  );

  const tailBeaconRed = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Light_Tail_Beacon_Red',
      color: 0x991b1b,
      emissive: 0xdc2626,
      emissiveIntensity: 0.15,
      roughness: 0.16,
    })
  );

  const cockpitDomeWhite = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Light_Cockpit_Dome_White',
      color: 0xfef3c7,
      emissive: 0xffe4b5,
      emissiveIntensity: 0.12,
      roughness: 0.2,
    })
  );

  const byName: Record<string, THREE.Material> = {
    Mat_Fuselage_PBR: fuselagePbr,
    Mat_Navy_Paint: navyPaint,
    Mat_Charcoal_Skids_Hub: charcoalSkidsHub,
    Mat_Rotor_Carbon_Matte: rotorCarbonMatte,
    Mat_Silver_Brushed: silverBrushed,
    Mat_Glass_Smoked_Tinted: glass,
    Mat_Interior_DarkGrey: interiorDarkGrey,
    Mat_Interior_Leather: interiorLeather,
    Mat_Safety_Orange: safetyOrange,
    Mat_Chrome_Handles_Mast: chromeHandlesMast,
    Mat_Cockpit_Dashboard: dashboard,
    Mat_Pilot_Navy_Uniform: pilotUniform,
    Mat_Pilot_Helmet: pilotHelmet,
    Mat_Light_Nose_Search_White: noseSearch,
    Mat_Light_Belly_Search_Orange: bellySearch,
    Mat_Light_Nav_Left_Red: navLeftRed,
    Mat_Light_Nav_Right_Green: navRightGreen,
    Mat_Light_Tail_Strobe_White: tailStrobeWhite,
    Mat_Light_Tail_Beacon_Red: tailBeaconRed,
    Mat_Light_Cockpit_Dome_White: cockpitDomeWhite,
  };

  return {
    byName,
    glass,
    dashboard,
    noseSearch,
    bellySearch,
    navLeftRed,
    navRightGreen,
    tailStrobeWhite,
    tailBeaconRed,
    cockpitDomeWhite,
    allMaterials,
  };
}

export function computeRotorBlurOpacity(rotorRpm: number, speedMps: number): number {
  if (rotorRpm < 0.45) return 0;
  const rpmT = Math.min(1, (rotorRpm - 0.45) / 0.55);
  const speedBoost = Math.min(0.16, Math.max(0, Math.abs(speedMps)) * 0.0022);
  return Math.min(0.62, rpmT * 0.44 + speedBoost);
}

export function computeGroundShadowState(agl: number): {
  scale: number;
  opacity: number;
  visible: boolean;
} {
  const clampedAgl = Math.max(0, agl);
  if (clampedAgl >= 155) {
    return { scale: 3.4, opacity: 0, visible: false };
  }
  const scale = 1 + Math.min(clampedAgl, 120) * 0.02;
  const fade = Math.pow(Math.max(0, 1 - clampedAgl / 155), 1.25);
  const opacity = 0.72 * fade;
  return { scale, opacity, visible: opacity > 0.015 };
}

function createRotorBlurTexture(isTail = false): THREE.CanvasTexture {
  const size = isTail ? 128 : 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const rMax = size * 0.48;

  const radial = ctx.createRadialGradient(cx, cy, size * 0.06, cx, cy, rMax);
  radial.addColorStop(0.0, 'rgba(20, 26, 36, 0.0)');
  radial.addColorStop(0.16, 'rgba(22, 28, 38, 0.16)');
  radial.addColorStop(0.62, 'rgba(26, 34, 46, 0.24)');
  radial.addColorStop(0.88, 'rgba(34, 42, 54, 0.36)');
  radial.addColorStop(0.95, 'rgba(226, 234, 244, 0.38)');
  radial.addColorStop(1.0, 'rgba(20, 26, 36, 0.0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, size, size);

  // Subtle translucent swept motion streaks matching 4-blade / 2-blade disc symmetry
  const sectors = isTail ? 2 : 4;
  for (let i = 0; i < sectors; i++) {
    const a = (i / sectors) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.fillStyle = 'rgba(15, 20, 28, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, rMax * 0.96, -0.24, 0.24);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSearchlightBeamTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 64;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Vertical gradient: bright source at cone apex (top v=1 -> y=0) fading smoothly to zero at far tip
  const vGrad = ctx.createLinearGradient(0, 0, 0, h);
  vGrad.addColorStop(0.0, 'rgba(255, 250, 232, 0.72)');
  vGrad.addColorStop(0.18, 'rgba(240, 249, 255, 0.42)');
  vGrad.addColorStop(0.62, 'rgba(210, 236, 255, 0.14)');
  vGrad.addColorStop(1.0, 'rgba(200, 232, 255, 0.0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSkyWatchHelicopter(
  _mats: CityMaterialLibrary,
  options?: HelicopterModelOptions
): VehicleRig {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const chassisGroup = new THREE.Group();
  root.add(chassisGroup);

  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const texturesToDispose: THREE.Texture[] = [];
  const pbrMats = createMd07FallbackMaterials();
  const extraMatsToDispose: THREE.Material[] = [];

  // Dynamic world-anchored ground shadow decal (tracks terrain/bridge surface below skids)
  const shadowTex = createVehicleShadowTexture();
  texturesToDispose.push(shadowTex);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  extraMatsToDispose.push(shadowMat);
  const shadowGeo = new THREE.PlaneGeometry(2.85, 6.4);
  geometriesToDispose.push(shadowGeo);
  const groundShadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  groundShadowMesh.rotation.order = 'YXZ';
  groundShadowMesh.rotation.set(-Math.PI / 2, Math.PI, 0);
  groundShadowMesh.position.set(0, 0.025, -0.45);
  groundShadowMesh.frustumCulled = false;

  // OBJ wrapper aligned to Metro Drift vehicle coordinates (+Z forward, +X driver side, skids on y=0)
  const objWrapper = new THREE.Group();
  objWrapper.rotation.y = Math.PI;
  objWrapper.position.set(0, OBJ_SKID_GROUND_OFFSET_Y, 0);
  chassisGroup.add(objWrapper);

  // Sub-groups for authentic animation using ONLY original OBJ meshes + Stage 5 high-RPM motion discs
  const mainRotorPivot = new THREE.Group();
  mainRotorPivot.position.copy(MAIN_ROTOR_PIVOT_OBJ);
  objWrapper.add(mainRotorPivot);

  const mainBlurTex = createRotorBlurTexture(false);
  texturesToDispose.push(mainBlurTex);
  const mainBlurMat = new THREE.MeshBasicMaterial({
    map: mainBlurTex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    opacity: 0,
  });
  extraMatsToDispose.push(mainBlurMat);
  const mainBlurGeo = new THREE.CircleGeometry(5.36, 40);
  geometriesToDispose.push(mainBlurGeo);
  const mainBlurMesh = new THREE.Mesh(mainBlurGeo, mainBlurMat);
  mainBlurMesh.rotation.x = -Math.PI / 2;
  mainBlurMesh.position.y = 0.005;
  mainBlurMesh.visible = false;
  mainBlurMesh.castShadow = false;
  mainRotorPivot.add(mainBlurMesh);

  const tailRotorPivot = new THREE.Group();
  tailRotorPivot.position.copy(TAIL_ROTOR_PIVOT_OBJ);
  objWrapper.add(tailRotorPivot);

  const tailBlurTex = createRotorBlurTexture(true);
  texturesToDispose.push(tailBlurTex);
  const tailBlurMat = new THREE.MeshBasicMaterial({
    map: tailBlurTex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    opacity: 0,
  });
  extraMatsToDispose.push(tailBlurMat);
  const tailBlurGeo = new THREE.CircleGeometry(0.37, 24);
  geometriesToDispose.push(tailBlurGeo);
  const tailBlurMesh = new THREE.Mesh(tailBlurGeo, tailBlurMat);
  tailBlurMesh.rotation.y = Math.PI / 2;
  tailBlurMesh.position.x = -0.005;
  tailBlurMesh.visible = false;
  tailBlurMesh.castShadow = false;
  tailRotorPivot.add(tailBlurMesh);

  const leftFrontDoorPivot = new THREE.Group();
  leftFrontDoorPivot.position.copy(LEFT_FRONT_DOOR_HINGE_OBJ);
  objWrapper.add(leftFrontDoorPivot);

  const cyclicPivot = new THREE.Group();
  cyclicPivot.name = 'MD07_CyclicPivot';
  cyclicPivot.position.copy(CYCLIC_PIVOT_OBJ);
  objWrapper.add(cyclicPivot);

  const collectivePivot = new THREE.Group();
  collectivePivot.name = 'MD07_CollectivePivot';
  collectivePivot.position.copy(COLLECTIVE_PIVOT_OBJ);
  objWrapper.add(collectivePivot);

  const pedalPivot = new THREE.Group();
  pedalPivot.name = 'MD07_PedalPivot';
  pedalPivot.position.copy(PEDAL_PIVOT_OBJ);
  objWrapper.add(pedalPivot);

  const pilotGroup = new THREE.Group();
  objWrapper.add(pilotGroup);

  // Stage 3: Detailed ergonomic cockpit flight deck & center pedestal (static matrix, shadow-free)
  const cockpitInteriorGroup = new THREE.Group();
  cockpitInteriorGroup.name = 'MD07_CockpitInterior';
  chassisGroup.add(cockpitInteriorGroup);

  const matteDashMat = new THREE.MeshStandardMaterial({
    color: 0x161b23,
    metalness: 0.12,
    roughness: 0.78,
  });
  extraMatsToDispose.push(matteDashMat);

  const consoleMetalMat = new THREE.MeshStandardMaterial({
    color: 0x2a313c,
    metalness: 0.55,
    roughness: 0.42,
  });
  extraMatsToDispose.push(consoleMetalMat);

  const switchGlowMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: 0x22c55e,
    emissiveIntensity: 0.15,
    roughness: 0.3,
  });
  extraMatsToDispose.push(switchGlowMat);

  const sunVisorMat = new THREE.MeshStandardMaterial({
    color: 0x0b1523,
    metalness: 0.08,
    roughness: 0.32,
    transparent: true,
    opacity: 0.52,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  extraMatsToDispose.push(sunVisorMat);

  const addCockpitBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    rx = 0,
    ry = 0,
    rz = 0
  ) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    geometriesToDispose.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    cockpitInteriorGroup.add(mesh);
    return mesh;
  };

  // Antiglare hood cowl overhanging the dual glass screens
  addCockpitBox(1.24, 0.028, 0.16, 0, 1.515, 2.89, matteDashMat, 0.12);
  addCockpitBox(0.032, 0.42, 0.14, 0.61, 1.29, 2.88, matteDashMat, 0.18);
  addCockpitBox(0.032, 0.42, 0.14, -0.61, 1.29, 2.88, matteDashMat, 0.18);

  // Center pedestal avionics radio stack + guarded master/ignition switches on Dashboard_03
  addCockpitBox(0.21, 0.036, 0.54, 0, 1.258, 2.62, consoleMetalMat);
  addCockpitBox(0.17, 0.012, 0.14, 0, 1.28, 2.74, switchGlowMat);
  addCockpitBox(0.17, 0.012, 0.14, 0, 1.28, 2.52, switchGlowMat);
  // Dual radio tuner rotary knobs
  for (const kx of [-0.058, 0.058]) {
    const knobGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.022, 12);
    geometriesToDispose.push(knobGeo);
    const knob = new THREE.Mesh(knobGeo, consoleMetalMat);
    knob.position.set(kx, 1.286, 2.83);
    knob.castShadow = false;
    knob.receiveShadow = false;
    knob.updateMatrix();
    knob.matrixAutoUpdate = false;
    cockpitInteriorGroup.add(knob);
  }

  // Standby wet magnetic compass mounted on center windshield post (Fuselage_Body_09)
  addCockpitBox(0.068, 0.058, 0.064, 0, 1.92, 3.12, matteDashMat);
  const compassDialMat = new THREE.MeshStandardMaterial({
    color: 0x09131f,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });
  extraMatsToDispose.push(compassDialMat);
  addCockpitBox(0.048, 0.028, 0.008, 0, 1.92, 3.086, compassDialMat);

  // Overhead breaker & master lighting console bar forward of cockpit dome light
  addCockpitBox(0.46, 0.042, 0.38, 0, 2.31, 2.48, matteDashMat, 0.08);
  addCockpitBox(0.36, 0.01, 0.24, 0, 2.286, 2.48, switchGlowMat, 0.08);

  // Left/right interior A-pillar grab handles + subtle upper tinted sun-visor strip
  addCockpitBox(0.024, 0.24, 0.028, 0.695, 1.88, 3.11, consoleMetalMat, -0.45);
  addCockpitBox(0.024, 0.24, 0.028, -0.695, 1.88, 3.11, consoleMetalMat, -0.45);
  addCockpitBox(1.42, 0.14, 0.012, 0, 2.42, 2.86, sunVisorMat, 0.42);

  // Stage 4: Live Functional PFD + 10x10km GPS MFD Avionics System
  const avionics = createHelicopterAvionics(4);
  avionics.group.name = 'MD07_Avionics';
  chassisGroup.add(avionics.group);

  // Calibrated entry/seating anchors in chassisGroup coordinates (+Z forward, +X left/pilot side)
  const driverSeatAnchor = new THREE.Object3D();
  driverSeatAnchor.position.set(0.42, 1.08, 2.16);
  chassisGroup.add(driverSeatAnchor);

  const steeringWheelAnchor = new THREE.Object3D();
  steeringWheelAnchor.position.set(0.42, 1.27, 2.52);
  chassisGroup.add(steeringWheelAnchor);

  const driverEntryStandAnchor = new THREE.Object3D();
  driverEntryStandAnchor.position.set(1.72, 0.0, 1.18);
  chassisGroup.add(driverEntryStandAnchor);

  const driverHandleClosedAnchor = new THREE.Object3D();
  driverHandleClosedAnchor.position.set(1.005, 1.551, 1.039);
  chassisGroup.add(driverHandleClosedAnchor);

  const driverHandlePivotAnchor = new THREE.Object3D();
  driverHandlePivotAnchor.position.set(
    LEFT_FRONT_HANDLE_OBJ.x - LEFT_FRONT_DOOR_HINGE_OBJ.x,
    LEFT_FRONT_HANDLE_OBJ.y - LEFT_FRONT_DOOR_HINGE_OBJ.y,
    LEFT_FRONT_HANDLE_OBJ.z - LEFT_FRONT_DOOR_HINGE_OBJ.z
  );
  leftFrontDoorPivot.add(driverHandlePivotAnchor);

  // Tactical Nose Searchlight Rig (SpotLight + volumetric additive cone aimed forward & down)
  const searchlightGroup = new THREE.Group();
  searchlightGroup.name = 'MD07_SearchlightRig';
  searchlightGroup.position.set(0, 0.96, 3.85);
  chassisGroup.add(searchlightGroup);

  const searchlightTarget = new THREE.Object3D();
  searchlightTarget.position.set(0, -28, 72);
  searchlightGroup.add(searchlightTarget);

  const searchSpotLight = new THREE.SpotLight(0xfff6e5, 0, 170, Math.PI * 0.21, 0.48, 1.15);
  searchSpotLight.castShadow = false;
  searchSpotLight.target = searchlightTarget;
  searchSpotLight.visible = false;
  searchlightGroup.add(searchSpotLight);

  const beamTex = createSearchlightBeamTexture();
  if (beamTex) texturesToDispose.push(beamTex);
  const beamGeo = new THREE.ConeGeometry(8.8, 42, 24, 1, true);
  beamGeo.translate(0, -21, 0);
  beamGeo.rotateX(-Math.PI / 2);
  geometriesToDispose.push(beamGeo);

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xeef8ff,
    map: beamTex ?? undefined,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  extraMatsToDispose.push(beamMat);

  const searchBeamMesh = new THREE.Mesh(beamGeo, beamMat);
  searchBeamMesh.name = 'MD07_SearchlightBeam';
  searchBeamMesh.rotation.x = Math.atan2(28, 72);
  searchBeamMesh.castShadow = false;
  searchBeamMesh.receiveShadow = false;
  searchBeamMesh.visible = false;
  searchBeamMesh.renderOrder = 4;
  searchlightGroup.add(searchBeamMesh);

  let disposed = false;
  let modelLoaded = false;
  let pilotSeated = false;
  let doorsOpen = false;
  let forcedDoorProgress: number | null = null;
  let currentDoorOpen = 0;

  let engineState: HelicopterEngineState = 'off';
  let rotorRpm = 0;
  let lightClock = 0;
  let entryDoorTimer = 0;
  let searchlightOn = false;
  let allowDynamicLights = true;

  const setPilotSeated = (seated: boolean) => {
    pilotSeated = seated;
    pilotGroup.visible = !seated;
  };

  const setEngineRunning = (running: boolean) => {
    if (running) {
      if (engineState === 'off' || engineState === 'stopping') {
        engineState = rotorRpm >= 0.99 ? 'running' : 'starting';
      }
    } else {
      if (engineState === 'running' || engineState === 'starting') {
        engineState = rotorRpm <= 0.01 ? 'off' : 'stopping';
      }
    }
  };

  const toggleEngine = () => {
    if (engineState === 'off' || engineState === 'stopping') {
      setEngineRunning(true);
    } else {
      setEngineRunning(false);
    }
  };

  const mountParsedObj = (objText: string, mtlText?: string) => {
    if (disposed || modelLoaded) return;
    const loader = new OBJLoader();
    if (mtlText) {
      const mtlLoader = new MTLLoader();
      const creator = mtlLoader.parse(mtlText, '');
      creator.preload();
      loader.setMaterials(creator);
    }

    const parsed = loader.parse(objText);
    const meshes: THREE.Mesh[] = [];
    parsed.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        meshes.push(child as THREE.Mesh);
      }
    });

    for (const mesh of meshes) {
      geometriesToDispose.push(mesh.geometry);

      const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const matName = rawMat?.name || '';
      const fallbackMat = pbrMats.byName[matName];

      if (!mtlText && fallbackMat) {
        mesh.material = fallbackMat;
      } else if (rawMat) {
        extraMatsToDispose.push(rawMat);
      }

      const name = mesh.name || '';
      const isGlass = matName === 'Mat_Glass_Smoked_Tinted';
      const isLight = matName.startsWith('Mat_Light_');
      const isInteriorPart =
        name.startsWith('Cockpit_Interior_') ||
        name.startsWith('Dashboard_') ||
        name === 'Back_Bench_Seat';
      mesh.castShadow = !isGlass && !isLight && !isInteriorPart;
      mesh.receiveShadow = !isGlass && !isLight;

      if (name.startsWith('Main_Rotor_Group_')) {
        mesh.position.set(
          -MAIN_ROTOR_PIVOT_OBJ.x,
          -MAIN_ROTOR_PIVOT_OBJ.y,
          -MAIN_ROTOR_PIVOT_OBJ.z
        );
        mainRotorPivot.add(mesh);
      } else if (name.startsWith('Tail_Rotor_Group_')) {
        mesh.position.set(
          -TAIL_ROTOR_PIVOT_OBJ.x,
          -TAIL_ROTOR_PIVOT_OBJ.y,
          -TAIL_ROTOR_PIVOT_OBJ.z
        );
        tailRotorPivot.add(mesh);
      } else if (name.startsWith('Left_Front_Door_')) {
        mesh.position.set(
          -LEFT_FRONT_DOOR_HINGE_OBJ.x,
          -LEFT_FRONT_DOOR_HINGE_OBJ.y,
          -LEFT_FRONT_DOOR_HINGE_OBJ.z
        );
        leftFrontDoorPivot.add(mesh);
      } else if (
        name === 'Cyclic_Stick' ||
        name === 'Cockpit_Interior_10' ||
        name === 'Cockpit_Interior_11'
      ) {
        mesh.position.set(
          -CYCLIC_PIVOT_OBJ.x,
          -CYCLIC_PIVOT_OBJ.y,
          -CYCLIC_PIVOT_OBJ.z
        );
        cyclicPivot.add(mesh);
      } else if (name === 'Collective_Lever') {
        mesh.position.set(
          -COLLECTIVE_PIVOT_OBJ.x,
          -COLLECTIVE_PIVOT_OBJ.y,
          -COLLECTIVE_PIVOT_OBJ.z
        );
        collectivePivot.add(mesh);
      } else if (name === 'AntiTorque_Pedal') {
        mesh.position.set(
          -PEDAL_PIVOT_OBJ.x,
          -PEDAL_PIVOT_OBJ.y,
          -PEDAL_PIVOT_OBJ.z
        );
        pedalPivot.add(mesh);
      } else if (name.startsWith('Pilot_Character_')) {
        pilotGroup.add(mesh);
      } else {
        objWrapper.add(mesh);
      }
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
    }

    pilotGroup.visible = !pilotSeated;
    modelLoaded = true;
  };

  if (options?.objText) {
    mountParsedObj(options.objText, options.mtlText);
  } else if (typeof fetch === 'function') {
    const url = options?.objUrl ?? HELICOPTER_OBJ_URL;
    void fetch(url)
      .then((res) => (res.ok ? res.text() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((text) => {
        if (!disposed) {
          mountParsedObj(text, options?.mtlText);
        }
      })
      .catch((err) => {
        console.error('Failed to load MD-07 helicopter OBJ model:', err);
      });
  }

  const seatingProfile = {
    seatBodyOffset: { x: 0, y: -0.92, z: -0.02 },
    torsoReclineX: -0.22,
    headPitchX: 0.16,
    hipPitchX: -1.62,
    hipSplayY: 0.08,
    kneeBendX: 0.44,
    anklePitchX: -0.15,
    shoulderPitchX: -0.64,
    shoulderYawY: 0.1,
    shoulderRollOutZ: 0.14,
    elbowBendX: -0.56,
    elbowRollZ: 0.12,
    wristRollZ: -0.25,
    wheelTurnArmBias: 0.16,
  };

  const rig: VehicleRig = {
    id: 'skywatch_helicopter' as VehicleId,
    displayName: 'Police Helicopter MD-07',
    root,
    chassisGroup,
    driverSeatAnchor,
    steeringWheelAnchor,
    driverEntryStandAnchor,
    driverHandleClosedAnchor,
    driverHandlePivotAnchor,
    seatingProfile,
    dynamicsProfile: HELICOPTER_DYNAMICS,
    doorType: 'sedan',
    setDoorsOpen: (open: boolean) => {
      doorsOpen = open;
    },
    getDoorsOpen: () => doorsOpen,
    setDriverDoorProgress: (prog: number | null) => {
      forcedDoorProgress = prog;
    },
    getDriverDoorProgress: () => currentDoorOpen,
    triggerEntryDoorCycle: () => {
      entryDoorTimer = 0.85;
    },
    setPilotSeated,
    setEngineRunning,
    toggleEngine,
    getEngineState: () => engineState,
    getRotorRpm: () => rotorRpm,
    setSearchlightOn: (on: boolean) => {
      searchlightOn = on;
    },
    toggleSearchlight: () => {
      searchlightOn = !searchlightOn;
      return searchlightOn;
    },
    isSearchlightOn: () => searchlightOn,
    setAllowDynamicLights: (allow: boolean) => {
      allowDynamicLights = allow;
    },
    isModelReady: () => modelLoaded,
    groundShadowMesh,
    updateGroundShadow: (x, supportY, z, yaw, agl) => {
      const sh = computeGroundShadowState(agl);
      groundShadowMesh.visible = sh.visible;
      if (!sh.visible) return;
      shadowMat.opacity = sh.opacity;
      groundShadowMesh.position.set(
        x + Math.sin(yaw) * 0.45,
        supportY + 0.025,
        z + Math.cos(yaw) * 0.45
      );
      groundShadowMesh.rotation.set(-Math.PI / 2, yaw, 0);
      groundShadowMesh.scale.set(sh.scale, sh.scale, 1);
    },
    updateHelicopterCockpit: (telemetry: HelicopterCockpitTelemetry, dt: number) => {
      const safeDt = Math.max(0.001, Math.min(dt, 0.1));

      // Animate MD-07 physical flight controls in real time from pilot touch / key commands
      const targetCyclicPitch = telemetry.isPiloted
        ? THREE.MathUtils.clamp(-telemetry.cyclicPitchCmd, -1, 1) * 0.2
        : 0;
      const targetCyclicRoll = telemetry.isPiloted
        ? THREE.MathUtils.clamp(telemetry.cyclicRollCmd, -1, 1) * 0.2
        : 0;
      // Neutral airborne/idle collective sits slightly raised (~0.08 rad); +1 climb lifts to +0.22 rad
      const collectiveBias =
        telemetry.isPiloted && telemetry.engineState !== 'off' ? 0.08 : 0.0;
      const targetCollectiveX = telemetry.isPiloted
        ? collectiveBias + THREE.MathUtils.clamp(telemetry.collectiveCmd, -1, 1) * 0.14
        : 0;
      const targetPedalYaw = telemetry.isPiloted
        ? THREE.MathUtils.clamp(-telemetry.yawCmd, -1, 1) * 0.24
        : 0;

      cyclicPivot.rotation.x = THREE.MathUtils.damp(
        cyclicPivot.rotation.x,
        targetCyclicPitch,
        14,
        safeDt
      );
      cyclicPivot.rotation.z = THREE.MathUtils.damp(
        cyclicPivot.rotation.z,
        targetCyclicRoll,
        14,
        safeDt
      );
      collectivePivot.rotation.x = THREE.MathUtils.damp(
        collectivePivot.rotation.x,
        targetCollectiveX,
        12,
        safeDt
      );
      pedalPivot.rotation.y = THREE.MathUtils.damp(
        pedalPivot.rotation.y,
        targetPedalYaw,
        14,
        safeDt
      );

      const powered = telemetry.engineState !== 'off' || telemetry.rotorRpm > 0.04;
      switchGlowMat.emissiveIntensity = powered ? 0.95 : 0.12;
      compassDialMat.emissiveIntensity = powered ? 0.85 : 0.2;

      avionics.update(telemetry, safeDt);
    },
    updateVisuals: (
      speed,
      _steer,
      _brake,
      _rev,
      _pitch,
      _roll,
      suspensionHeave,
      dt,
      _wheelOffsets,
      collectiveLoad = 0
    ) => {
      // 1. Engine spool-up (~2.8s) / spool-down (~3.5s) state progression
      if (engineState === 'starting') {
        rotorRpm = Math.min(1, rotorRpm + dt / 2.8);
        if (rotorRpm >= 1) {
          engineState = 'running';
        }
      } else if (engineState === 'stopping') {
        rotorRpm = Math.max(0, rotorRpm - dt / 3.5);
        if (rotorRpm <= 0) {
          engineState = 'off';
        }
      }

      // 2. Main & Tail Rotor rotation strictly around exact MD-07 hub pivots + high-RPM blur disc blend
      // Scales visibly faster as aircraft speed climbs (capped safely below 60Hz aliasing reversal)
      if (rotorRpm > 0.001) {
        const speedAbs = Math.max(0, Math.abs(speed));
        const speedSpinBoost = 50.0 * (1 - Math.exp(-speedAbs / 75.0));
        const angularVel =
          rotorRpm * (24.0 + Math.max(0, collectiveLoad) * 4.0 + speedSpinBoost);
        mainRotorPivot.rotation.y = (mainRotorPivot.rotation.y + angularVel * dt) % (Math.PI * 2);
        tailRotorPivot.rotation.x =
          (tailRotorPivot.rotation.x + angularVel * 1.9 * dt) % (Math.PI * 2);
      }

      const blurOpacity = computeRotorBlurOpacity(rotorRpm, speed);
      mainBlurMesh.visible = blurOpacity > 0.01;
      tailBlurMesh.visible = blurOpacity > 0.01;
      if (blurOpacity > 0.01) {
        mainBlurMat.opacity = blurOpacity;
        tailBlurMat.opacity = blurOpacity * 0.92;
      }

      // 3. Subtle turbine idle vibration without sinking skids below terrain
      lightClock += dt;
      const idleVibration =
        rotorRpm > 0.15 ? Math.sin(lightClock * 42.0) * 0.0025 * rotorRpm : 0;
      chassisGroup.position.y = THREE.MathUtils.damp(
        chassisGroup.position.y,
        Math.max(0, suspensionHeave + idleVibration),
        16,
        dt
      );

      // 4. Aviation, Search & Anti-Collision Lights (zero-cost emissive modulation)
      const powered = engineState !== 'off' || rotorRpm > 0.04;
      const powerBlend = powered ? Math.min(1, 0.35 + rotorRpm * 0.65) : 0;
      const searchBeamActive = searchlightOn && powered;

      pbrMats.navLeftRed.emissiveIntensity = powered ? 2.1 : 0.18;
      pbrMats.navRightGreen.emissiveIntensity = powered ? 2.1 : 0.18;
      pbrMats.cockpitDomeWhite.emissiveIntensity = powered ? 1.35 : 0.12;
      pbrMats.dashboard.emissiveIntensity = powered ? 1.35 : 0.2;
      pbrMats.noseSearch.emissiveIntensity = searchBeamActive
        ? 4.4
        : powerBlend * 2.1 + (powered ? 0 : 0.15);
      pbrMats.bellySearch.emissiveIntensity = powerBlend * 2.0 + (powered ? 0 : 0.15);

      searchBeamMesh.visible = searchBeamActive;
      searchSpotLight.visible = searchBeamActive && allowDynamicLights;
      searchSpotLight.intensity = searchBeamActive && allowDynamicLights ? 85.0 * powerBlend : 0;
      beamMat.opacity = searchBeamActive ? (allowDynamicLights ? 0.16 : 0.22) * Math.max(0.45, powerBlend) : 0;

      if (powered) {
        const beaconWave = 0.5 + 0.5 * Math.sin(lightClock * 5.2);
        pbrMats.tailBeaconRed.emissiveIntensity = 0.3 + Math.pow(beaconWave, 2.2) * 2.7;

        const strobeCycle = lightClock % 1.4;
        const doubleFlash =
          strobeCycle < 0.07 || (strobeCycle > 0.15 && strobeCycle < 0.22);
        pbrMats.tailStrobeWhite.emissiveIntensity = doubleFlash ? 3.5 : 0.18;
      } else {
        pbrMats.tailBeaconRed.emissiveIntensity = 0.15;
        pbrMats.tailStrobeWhite.emissiveIntensity = 0.1;
      }

      // 5. Left Front Pilot Door swing around real OBJ front pillar hinge
      if (entryDoorTimer > 0) {
        entryDoorTimer = Math.max(0, entryDoorTimer - dt);
      }
      const targetDoor =
        forcedDoorProgress !== null
          ? forcedDoorProgress
          : doorsOpen
            ? 1.0
            : entryDoorTimer > 0
              ? Math.sin((entryDoorTimer / 0.85) * Math.PI)
              : 0.0;

      if (forcedDoorProgress !== null) {
        currentDoorOpen = forcedDoorProgress;
      } else {
        currentDoorOpen = THREE.MathUtils.damp(currentDoorOpen, targetDoor, 12, dt);
      }
      leftFrontDoorPivot.rotation.y = -currentDoorOpen * 0.85;
    },
    dispose: () => {
      disposed = true;
      avionics.dispose();
      geometriesToDispose.forEach((g) => g.dispose());
      pbrMats.allMaterials.forEach((m) => m.dispose());
      extraMatsToDispose.forEach((m) => m.dispose());
      texturesToDispose.forEach((t) => t.dispose());
    },
  };

  return rig;
}

export const createPoliceHelicopterMD07 = createSkyWatchHelicopter;
