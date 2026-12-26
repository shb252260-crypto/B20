import * as THREE from 'three';
import { VehicleId } from '../types/game';
import { VehicleSeatingProfile } from './playerTypes';

export interface VehicleDynamicsProfile {
  massKg: number;
  maxForwardSpeed: number;
  maxReverseSpeed: number;
  driveAccel: number;
  reverseAccel: number;
  /** Tire/drivetrain hill & lateral traction multiplier (BMW i8 e-AWD > Mercedes RWD touring) */
  drivetrainGrip: number;
  /** Confirmed upper climb slope ceiling (tan(45°) = 1.0) */
  maxClimbSlopeTan: number;
  wheelBase: number;
  trackHalf: number;
  frontAxleZ: number;
  rearAxleZ: number;
  wheelRadius: number;
  sillHeight: number;
  intakeHeight: number;
  roofHeight: number;
  buoyancyFactor: number;
}

export interface HelicopterCockpitTelemetry {
  isCockpitView: boolean;
  isPiloted: boolean;
  airspeedMps: number;
  forwardSpeedMps: number;
  altitudeAgl: number;
  altitudeMsl: number;
  verticalSpeedMps: number;
  headingDeg: number;
  pitchRad: number;
  rollRad: number;
  rotorRpm: number;
  engineState: 'off' | 'starting' | 'running' | 'stopping';
  collectiveLoad: number;
  ceilingWarning: 'none' | 'caution' | 'max';
  highSinkWarning: boolean;
  worldX: number;
  worldZ: number;
  cyclicPitchCmd: number;
  cyclicRollCmd: number;
  collectiveCmd: number;
  yawCmd: number;
  searchlightOn?: boolean;
}

export interface VehicleRig {
  id: VehicleId;
  displayName: string;
  root: THREE.Group;
  chassisGroup: THREE.Group;
  driverSeatAnchor: THREE.Object3D;
  steeringWheelAnchor: THREE.Object3D;
  /** Safe outer ground standing anchor beside driver's door (outside door sweep) */
  driverEntryStandAnchor: THREE.Object3D;
  /** Exact closed-state door handle anchor in chassis space */
  driverHandleClosedAnchor: THREE.Object3D;
  /** Moving door handle anchor attached to the driver's door pivot */
  driverHandlePivotAnchor: THREE.Object3D;
  /** Calibrated seating pose tailored to this exact vehicle cockpit */
  seatingProfile: VehicleSeatingProfile;
  /** Physical vehicle dimensions, mass, traction, and immersion reference profile */
  dynamicsProfile: VehicleDynamicsProfile;
  /** Door swing type for kinematics & safety checks */
  doorType: 'butterfly' | 'sedan';
  setDoorsOpen: (open: boolean) => void;
  getDoorsOpen: () => boolean;
  /** Allows entry/exit controller to smoothly drive the driver door (0=closed, 1=open) */
  setDriverDoorProgress?: (progress: number | null) => void;
  getDriverDoorProgress?: () => number;
  triggerEntryDoorCycle: () => void;
  /** Optional helicopter-specific hooks */
  setPilotSeated?: (seated: boolean) => void;
  setEngineRunning?: (running: boolean) => void;
  toggleEngine?: () => void;
  getEngineState?: () => 'off' | 'starting' | 'running' | 'stopping';
  getRotorRpm?: () => number;
  setSearchlightOn?: (on: boolean) => void;
  toggleSearchlight?: () => boolean;
  isSearchlightOn?: () => boolean;
  setAllowDynamicLights?: (allow: boolean) => void;
  isModelReady?: () => boolean;
  groundShadowMesh?: THREE.Mesh;
  updateGroundShadow?: (
    x: number,
    supportY: number,
    z: number,
    yaw: number,
    agl: number
  ) => void;
  updateHelicopterCockpit?: (telemetry: HelicopterCockpitTelemetry, dt: number) => void;
  updateVisuals: (
    forwardSpeed: number,
    steerAngle: number,
    isBraking: boolean,
    isReversing: boolean,
    accelPitch: number,
    turnRoll: number,
    suspensionHeave: number,
    dt: number,
    wheelGroundOffsets?: readonly [number, number, number, number],
    collectiveLoad?: number
  ) => void;
  dispose: () => void;
}

export function createVehicleShadowTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(w / 2, h / 2, 12, w / 2, h / 2, w * 0.56);
  grad.addColorStop(0, 'rgba(6, 10, 18, 0.72)');
  grad.addColorStop(0.62, 'rgba(6, 10, 18, 0.34)');
  grad.addColorStop(1, 'rgba(6, 10, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPlateTexture(text: string, bandColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = bandColor;
  ctx.fillRect(0, 0, 24, 64);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 34px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 140, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a single rounded rubber tire + multi-spoke alloy wheel inside a strict
 * (SteeringPivot -> SpinGroup) hierarchy so steering never displaces the wheel.
 */
export function buildWheelAssembly(opts: {
  radius: number;
  width: number;
  spokeCount: number;
  isLeft: boolean;
  tireMat: THREE.Material;
  barrelMat: THREE.Material;
  spokeMat: THREE.Material;
  hubAccentMat: THREE.Material;
  rotorMat: THREE.Material;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
}): { pivot: THREE.Group; spinGroup: THREE.Group } {
  const {
    radius,
    width,
    spokeCount,
    isLeft,
    tireMat,
    barrelMat,
    spokeMat,
    hubAccentMat,
    rotorMat,
    trackGeo,
  } = opts;

  const pivot = new THREE.Group();
  const spinGroup = new THREE.Group();
  pivot.add(spinGroup);

  // Rounded tire profile via LatheGeometry (gives realistic sidewall shoulder!)
  const hw = width * 0.5;
  const rimR = radius * 0.67;
  const pts = [
    new THREE.Vector2(rimR, -hw * 0.92),
    new THREE.Vector2(radius * 0.94, -hw),
    new THREE.Vector2(radius, -hw * 0.72),
    new THREE.Vector2(radius, hw * 0.72),
    new THREE.Vector2(radius * 0.94, hw),
    new THREE.Vector2(rimR, hw * 0.92),
    new THREE.Vector2(rimR, -hw * 0.92),
  ];
  const tireGeo = trackGeo(new THREE.LatheGeometry(pts, 26));
  tireGeo.rotateZ(Math.PI / 2);
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = true;
  spinGroup.add(tireMesh);

  // Inner dark alloy rim barrel
  const barrelGeo = trackGeo(
    new THREE.CylinderGeometry(rimR * 1.01, rimR * 1.01, width * 0.86, 22, 1, true)
  );
  barrelGeo.rotateZ(Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeo, barrelMat);
  spinGroup.add(barrel);

  // Outer machined rim lip ring
  const lipGeo = trackGeo(new THREE.TorusGeometry(rimR * 0.97, 0.014, 8, 24));
  lipGeo.rotateY(Math.PI / 2);
  const outerLip = new THREE.Mesh(lipGeo, spokeMat);
  outerLip.position.x = isLeft ? hw * 0.84 : -hw * 0.84;
  spinGroup.add(outerLip);

  // Spokes arranged radially on outer face
  const spokeLen = rimR * 0.94;
  const spokeGeo = trackGeo(new THREE.BoxGeometry(0.024, spokeLen, 0.024));
  for (let i = 0; i < spokeCount; i++) {
    const angle = (i / spokeCount) * Math.PI * 2;
    const spoke = new THREE.Mesh(spokeGeo, spokeMat);
    spoke.position.set(
      isLeft ? hw * 0.78 : -hw * 0.78,
      Math.cos(angle) * (spokeLen * 0.5),
      Math.sin(angle) * (spokeLen * 0.5)
    );
    spoke.rotation.x = angle;
    spinGroup.add(spoke);
  }

  // Center hub & accent cap
  const hubGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 14));
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, hubAccentMat);
  hub.position.x = isLeft ? hw * 0.82 : -hw * 0.82;
  spinGroup.add(hub);

  // Brake disc rotor inside wheel barrel
  const rotorGeo = trackGeo(new THREE.CylinderGeometry(rimR * 0.76, rimR * 0.76, 0.028, 18));
  rotorGeo.rotateZ(Math.PI / 2);
  const rotor = new THREE.Mesh(rotorGeo, rotorMat);
  rotor.position.x = isLeft ? hw * 0.15 : -hw * 0.15;
  spinGroup.add(rotor);

  return { pivot, spinGroup };
}
