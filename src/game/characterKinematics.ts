import * as THREE from 'three';
import {
  CharacterInteractionPose,
  CharacterMotionParams,
  CharacterMovementProfile,
  FullBodyPoseOverride,
  VehicleSeatingProfile,
} from './playerTypes';

export interface LimbChain {
  shoulder: THREE.Group;
  elbow: THREE.Group;
  wrist: THREE.Group;
}

export interface LegChain {
  hip: THREE.Group;
  knee: THREE.Group;
  ankle: THREE.Group;
}

export interface RigProportions {
  standingHeight: number;
  baseBodyScale: number;
  upperArmLen: number;
  forearmToPalmLen: number;
  shoulderRestOutZ: number;
  torsoTwistFactor: number;
  strideLenScale: number;
  movementProfile: CharacterMovementProfile;
  ponytailGroup?: THREE.Group;
}

export interface RigNodes {
  bodyGroup: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  headGroup: THREE.Group;
  leftArm: LimbChain;
  rightArm: LimbChain;
  leftLeg: LegChain;
  rightLeg: LegChain;
  shadowDisc: THREE.Mesh;
}

export const DEFAULT_SEATING_PROFILE: VehicleSeatingProfile = {
  seatBodyOffset: { x: 0, y: -0.90, z: -0.05 },
  torsoReclineX: -0.34,
  headPitchX: 0.24,
  hipPitchX: -1.72,
  hipSplayY: 0.08,
  kneeBendX: 0.56,
  anklePitchX: 0.34,
  shoulderPitchX: -1.16,
  shoulderYawY: 0.14,
  shoulderRollOutZ: 0.14,
  elbowBendX: -0.44,
  elbowRollZ: 0.14,
  wristRollZ: -0.32,
  wheelTurnArmBias: 0.26,
};

// Reusable zero-GC math scratch objects
const _torsoInvQuat = new THREE.Quaternion();
const _shoulderWorld = new THREE.Vector3();
const _dirTorsoLocal = new THREE.Vector3();

/**
 * Clamps arm angles so upper arm / forearm / hand never intersect torso or hips,
 * while permitting full overhead raise, forward/back swing, and outward spread.
 */
export function clampArmAngles(
  side: 1 | -1,
  sx: number,
  sy: number,
  sz: number,
  ex: number,
  ez: number,
  wx: number,
  wy: number,
  wz: number
) {
  const clampedSx = THREE.MathUtils.clamp(sx, -3.05, 0.95);
  const clampedSy = THREE.MathUtils.clamp(sy, -1.25, 1.25);

  // When arm hangs near torso (|sx| < 0.65), prevent inward adduction across the ribcage/hip.
  // When arm lifts forward/upward, allow gentle inward reach toward steering wheel or door handle.
  const forwardLiftFactor = THREE.MathUtils.clamp((-clampedSx - 0.35) / 0.85, 0, 1);
  const minOutward = THREE.MathUtils.lerp(0.085, -0.32, forwardLiftFactor);

  let clampedSz = sz;
  if (side === 1) {
    clampedSz = THREE.MathUtils.clamp(clampedSz, minOutward, 2.85);
  } else {
    clampedSz = THREE.MathUtils.clamp(clampedSz, -2.85, -minOutward);
  }

  const clampedEx = THREE.MathUtils.clamp(ex, -2.35, -0.03);
  const clampedEz = THREE.MathUtils.clamp(ez, -0.55, 0.55);
  const clampedWx = THREE.MathUtils.clamp(wx, -0.95, 0.95);
  const clampedWy = THREE.MathUtils.clamp(wy, -0.75, 0.75);
  const clampedWz = THREE.MathUtils.clamp(wz, -0.75, 0.75);

  return {
    sx: clampedSx,
    sy: clampedSy,
    sz: clampedSz,
    ex: clampedEx,
    ez: clampedEz,
    wx: clampedWx,
    wy: clampedWy,
    wz: clampedWz,
  };
}

/**
 * Clamps leg angles to human anatomical limits so thighs/knees never cross unnaturally
 * and knees never bend backward.
 */
export function clampLegAngles(
  side: 1 | -1,
  hx: number,
  hy: number,
  hz: number,
  kx: number,
  ax: number
) {
  const clampedHx = THREE.MathUtils.clamp(hx, -2.15, 0.85);
  const clampedHy = THREE.MathUtils.clamp(hy, -0.45, 0.45);
  const clampedHz =
    side === 1
      ? THREE.MathUtils.clamp(hz, -0.025, 0.85)
      : THREE.MathUtils.clamp(hz, -0.85, 0.025);
  const clampedKx = THREE.MathUtils.clamp(kx, 0.0, 2.35);
  const clampedAx = THREE.MathUtils.clamp(ax, -0.68, 0.78);
  return {
    hx: clampedHx,
    hy: clampedHy,
    hz: clampedHz,
    kx: clampedKx,
    ax: clampedAx,
  };
}

function solveShoulderReachFromWorld(
  shoulder: THREE.Group,
  torso: THREE.Group,
  targetWorld: THREE.Vector3,
  upperLen: number,
  forearmLen: number
): { sx: number; sy: number; sz: number; ex: number } {
  shoulder.getWorldPosition(_shoulderWorld);
  torso.getWorldQuaternion(_torsoInvQuat);
  _torsoInvQuat.invert();

  _dirTorsoLocal.copy(targetWorld).sub(_shoulderWorld).applyQuaternion(_torsoInvQuat);
  const dist = Math.max(0.12, Math.min(upperLen + forearmLen * 0.94, _dirTorsoLocal.length()));
  _dirTorsoLocal.normalize();

  // Exact inverse for Three.js XYZ Euler acting on hanging arm (0, -1, 0):
  // R_x(sx) * R_z(sz) * (0, -1, 0) = (sin(sz), -cos(sz)*cos(sx), -cos(sz)*sin(sx))
  const targetSz = Math.asin(THREE.MathUtils.clamp(_dirTorsoLocal.x, -0.94, 0.94));
  const targetSx = -Math.atan2(_dirTorsoLocal.z, -_dirTorsoLocal.y);

  // Law of cosines for natural elbow bend
  const cosElbow = THREE.MathUtils.clamp(
    (upperLen * upperLen + forearmLen * forearmLen - dist * dist) /
      Math.max(0.0001, 2 * upperLen * forearmLen),
    -0.96,
    0.96
  );
  const interiorAngle = Math.acos(cosElbow);
  const bend = Math.max(0.18, Math.min(1.42, Math.PI - interiorAngle));

  return {
    sx: targetSx + bend * 0.42,
    sy: 0,
    sz: targetSz,
    ex: -bend,
  };
}

function smoothstep01(t: number): number {
  const c = THREE.MathUtils.clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/** Smooth periodic raised-cosine pulse centered at `peakPhase` across 2*PI */
function gaitPulse(phase: number, peakPhase: number, sharpness: number): number {
  const v = 0.5 + 0.5 * Math.cos(phase - peakPhase);
  return Math.pow(Math.max(0, v), sharpness);
}

function evalLegKinematics(
  phase: number,
  runRatio: number,
  blendWeight: number,
  airBlend: number,
  landBlend: number,
  isLeft: boolean
): { hipX: number; kneeX: number; ankleX: number } {
  const s = Math.sin(phase);
  const c = Math.cos(phase);

  // WALK BIOMECHANICS (0 = mid-stance, PI/2 = push-off, PI = mid-swing, 3PI/2 = heel-strike)
  const walkHipX = 0.42 * s - 0.03 * c - 0.03;
  const walkKneeX =
    0.04 +
    0.72 * gaitPulse(phase, 0.88 * Math.PI, 1.85) +
    0.11 * gaitPulse(phase, 1.72 * Math.PI, 3.0);
  const walkAnkleX =
    0.27 * gaitPulse(phase, 0.48 * Math.PI, 2.2) -
    0.22 * gaitPulse(phase, 1.48 * Math.PI, 2.4) -
    0.13 * gaitPulse(phase, 1.0 * Math.PI, 2.5);

  // RUN BIOMECHANICS (forward thigh drive -> paw-back midfoot landing -> rear push-off -> high recovery fold)
  const runHipX = 0.64 * s + 0.18 * c - 0.11;
  const runKneeX =
    0.14 +
    1.38 * gaitPulse(phase, 1.04 * Math.PI, 2.8) +
    0.34 * gaitPulse(phase, 1.92 * Math.PI, 2.2);
  const runAnkleX =
    0.4 * gaitPulse(phase, 0.46 * Math.PI, 2.5) -
    0.18 * gaitPulse(phase, 1.15 * Math.PI, 2.4) -
    0.06 * gaitPulse(phase, 1.75 * Math.PI, 2.5);

  const locoHipX = THREE.MathUtils.lerp(walkHipX, runHipX, runRatio) * blendWeight;
  const locoKneeX = THREE.MathUtils.lerp(walkKneeX, runKneeX, runRatio) * blendWeight;
  const locoAnkleX = THREE.MathUtils.lerp(walkAnkleX, runAnkleX, runRatio) * blendWeight;

  const landKneeSquash = landBlend * 0.52 * (1 - airBlend);
  const landHipSquash = -landBlend * 0.28 * (1 - airBlend);
  const airHip = isLeft ? -0.38 : -0.14;
  const airKnee = isLeft ? 0.72 : 0.34;

  return {
    hipX: locoHipX + airHip * airBlend + landHipSquash,
    kneeX: locoKneeX + airKnee * airBlend + landKneeSquash,
    ankleX: locoAnkleX + 0.22 * airBlend - landKneeSquash * 0.45,
  };
}

export function createCharacterAnimator(nodes: RigNodes, props: RigProportions) {
  let gaitPhase = 0;
  let lastHalfCycle = 0;
  let blendWeight = 0;
  let smoothedRunRatio = 0;
  let airBlend = 0;
  let landBlend = 0;
  let idleTime = 0;
  let swimPhase = 0;
  let swimBlend = 0;
  let isSeated = false;
  let seatedSteerAngle = 0;
  let activeSeatingProfile: VehicleSeatingProfile = DEFAULT_SEATING_PROFILE;
  let interactionPose: CharacterInteractionPose | null = null;
  let customPose: FullBodyPoseOverride | null = null;

  const setSeatedPose = (
    seated: boolean,
    steerAngle = 0,
    profile?: VehicleSeatingProfile
  ) => {
    isSeated = seated;
    seatedSteerAngle = steerAngle;
    if (profile) {
      activeSeatingProfile = profile;
    }
    nodes.shadowDisc.visible = !seated;

    if (seated) {
      const p = activeSeatingProfile;
      // Scale Y offset relative to character height vs 1.78m baseline
      const heightRatio = props.standingHeight / 1.78;
      const pelvisLiftComp = (1 - heightRatio) * 0.85;

      nodes.bodyGroup.position.set(
        p.seatBodyOffset.x,
        p.seatBodyOffset.y + pelvisLiftComp,
        p.seatBodyOffset.z
      );
      nodes.bodyGroup.rotation.set(0, 0, 0);
      nodes.pelvis.position.x = 0;
      nodes.pelvis.rotation.set(0, 0, 0);
      nodes.torso.rotation.set(p.torsoReclineX, 0, 0);
      nodes.headGroup.rotation.set(p.headPitchX, 0, 0);

      if (props.ponytailGroup) {
        // Drape ponytail cleanly forward over right shoulder so it clears seatback & headrest
        props.ponytailGroup.rotation.set(0.34, -0.62, -0.26);
      }

      const lLeg = clampLegAngles(1, p.hipPitchX, p.hipSplayY, 0.05, p.kneeBendX, p.anklePitchX);
      const rLeg = clampLegAngles(-1, p.hipPitchX, -p.hipSplayY, -0.05, p.kneeBendX, p.anklePitchX);
      nodes.leftLeg.hip.rotation.set(lLeg.hx, lLeg.hy, lLeg.hz);
      nodes.rightLeg.hip.rotation.set(rLeg.hx, rLeg.hy, rLeg.hz);
      nodes.leftLeg.knee.rotation.set(lLeg.kx, 0, 0);
      nodes.rightLeg.knee.rotation.set(rLeg.kx, 0, 0);
      nodes.leftLeg.ankle.rotation.set(lLeg.ax, 0, 0);
      nodes.rightLeg.ankle.rotation.set(rLeg.ax, 0, 0);

      const bias = seatedSteerAngle * p.wheelTurnArmBias;
      const lArm = clampArmAngles(
        1,
        p.shoulderPitchX + bias,
        p.shoulderYawY,
        -p.shoulderRollOutZ, // slightly inward toward steering wheel rim
        p.elbowBendX,
        p.elbowRollZ,
        0,
        0,
        p.wristRollZ
      );
      const rArm = clampArmAngles(
        -1,
        p.shoulderPitchX - bias,
        -p.shoulderYawY,
        p.shoulderRollOutZ,
        p.elbowBendX,
        -p.elbowRollZ,
        0,
        0,
        -p.wristRollZ
      );

      nodes.leftArm.shoulder.rotation.set(lArm.sx, lArm.sy, lArm.sz);
      nodes.rightArm.shoulder.rotation.set(rArm.sx, rArm.sy, rArm.sz);
      nodes.leftArm.elbow.rotation.set(lArm.ex, 0, lArm.ez);
      nodes.rightArm.elbow.rotation.set(rArm.ex, 0, rArm.ez);
      nodes.leftArm.wrist.rotation.set(lArm.wx, lArm.wy, lArm.wz);
      nodes.rightArm.wrist.rotation.set(rArm.wx, rArm.wy, rArm.wz);
    } else {
      nodes.bodyGroup.position.set(0, 0, 0);
      nodes.bodyGroup.rotation.set(0, 0, 0);
      nodes.pelvis.position.x = 0;
      nodes.pelvis.rotation.set(0, 0, 0);
      nodes.torso.rotation.set(0, 0, 0);
      nodes.headGroup.rotation.set(0, 0, 0);
      if (props.ponytailGroup) {
        props.ponytailGroup.rotation.set(0, 0, 0);
      }
      nodes.leftLeg.hip.rotation.set(0, 0, 0.02);
      nodes.rightLeg.hip.rotation.set(0, 0, -0.02);
      nodes.leftLeg.knee.rotation.set(0, 0, 0);
      nodes.rightLeg.knee.rotation.set(0, 0, 0);
      nodes.leftLeg.ankle.rotation.set(0, 0, 0);
      nodes.rightLeg.ankle.rotation.set(0, 0, 0);
      nodes.leftArm.shoulder.rotation.set(0, 0, props.shoulderRestOutZ);
      nodes.rightArm.shoulder.rotation.set(0, 0, -props.shoulderRestOutZ);
      nodes.leftArm.elbow.rotation.set(-0.1, 0, 0);
      nodes.rightArm.elbow.rotation.set(-0.1, 0, 0);
      nodes.leftArm.wrist.rotation.set(0, 0, 0);
      nodes.rightArm.wrist.rotation.set(0, 0, 0);
    }
  };

  const setInteractionPose = (pose: CharacterInteractionPose | null) => {
    interactionPose = pose;
    if (pose?.seatingProfile) {
      activeSeatingProfile = pose.seatingProfile;
    }
  };

  const setCustomPose = (pose: FullBodyPoseOverride | null) => {
    customPose = pose;
  };

  const applyDamped = (obj: THREE.Object3D, rx: number, ry: number, rz: number, lambda: number, dt: number) => {
    if (dt <= 0) {
      obj.rotation.set(rx, ry, rz);
      return;
    }
    obj.rotation.x = THREE.MathUtils.damp(obj.rotation.x, rx, lambda, dt);
    obj.rotation.y = THREE.MathUtils.damp(obj.rotation.y, ry, lambda, dt);
    obj.rotation.z = THREE.MathUtils.damp(obj.rotation.z, rz, lambda, dt);
  };

  const updateAnimation = (
    horizontalSpeed: number,
    maxRunSpeed: number,
    verticalOffset: number,
    dt: number,
    motion?: CharacterMotionParams
  ): { footstepTriggered: boolean } => {
    idleTime += Math.max(dt, 0.001);

    // 1. Optional Custom Full-Body Override Pose (for explicit gesture / DOF tests)
    if (customPose) {
      const p = customPose;
      nodes.shadowDisc.visible = true;
      nodes.bodyGroup.position.set(0, verticalOffset + (p.bodyYOffset ?? 0), p.bodyZOffset ?? 0);
      nodes.pelvis.position.x = 0;
      nodes.pelvis.rotation.set(p.pelvis?.x ?? 0, p.pelvis?.y ?? 0, p.pelvis?.z ?? 0);
      nodes.torso.rotation.set(
        THREE.MathUtils.clamp(p.torso?.x ?? 0, -0.55, 0.55),
        THREE.MathUtils.clamp(p.torso?.y ?? 0, -0.85, 0.85),
        THREE.MathUtils.clamp(p.torso?.z ?? 0, -0.35, 0.35)
      );
      nodes.headGroup.rotation.set(
        THREE.MathUtils.clamp(p.head?.x ?? 0, -0.55, 0.55),
        THREE.MathUtils.clamp(p.head?.y ?? 0, -0.95, 0.95),
        THREE.MathUtils.clamp(p.head?.z ?? 0, -0.3, 0.3)
      );

      const la = clampArmAngles(
        1,
        p.leftShoulder?.x ?? 0,
        p.leftShoulder?.y ?? 0,
        p.leftShoulder?.z ?? props.shoulderRestOutZ,
        p.leftElbow?.x ?? -0.1,
        p.leftElbow?.z ?? 0,
        p.leftWrist?.x ?? 0,
        p.leftWrist?.y ?? 0,
        p.leftWrist?.z ?? 0
      );
      const ra = clampArmAngles(
        -1,
        p.rightShoulder?.x ?? 0,
        p.rightShoulder?.y ?? 0,
        p.rightShoulder?.z ?? -props.shoulderRestOutZ,
        p.rightElbow?.x ?? -0.1,
        p.rightElbow?.z ?? 0,
        p.rightWrist?.x ?? 0,
        p.rightWrist?.y ?? 0,
        p.rightWrist?.z ?? 0
      );
      nodes.leftArm.shoulder.rotation.set(la.sx, la.sy, la.sz);
      nodes.rightArm.shoulder.rotation.set(ra.sx, ra.sy, ra.sz);
      nodes.leftArm.elbow.rotation.set(la.ex, 0, la.ez);
      nodes.rightArm.elbow.rotation.set(ra.ex, 0, ra.ez);
      nodes.leftArm.wrist.rotation.set(la.wx, la.wy, la.wz);
      nodes.rightArm.wrist.rotation.set(ra.wx, ra.wy, ra.wz);

      const ll = clampLegAngles(
        1,
        p.leftHip?.x ?? 0,
        p.leftHip?.y ?? 0,
        p.leftHip?.z ?? 0.02,
        p.leftKnee?.x ?? 0,
        p.leftAnkle?.x ?? 0
      );
      const rl = clampLegAngles(
        -1,
        p.rightHip?.x ?? 0,
        p.rightHip?.y ?? 0,
        p.rightHip?.z ?? -0.02,
        p.rightKnee?.x ?? 0,
        p.rightAnkle?.x ?? 0
      );
      nodes.leftLeg.hip.rotation.set(ll.hx, ll.hy, ll.hz);
      nodes.rightLeg.hip.rotation.set(rl.hx, rl.hy, rl.hz);
      nodes.leftLeg.knee.rotation.set(ll.kx, 0, 0);
      nodes.rightLeg.knee.rotation.set(rl.kx, 0, 0);
      nodes.leftLeg.ankle.rotation.set(ll.ax, 0, 0);
      nodes.rightLeg.ankle.rotation.set(rl.ax, 0, 0);

      return { footstepTriggered: false };
    }

    // 2. Seated Pose Mode
    if (isSeated && !interactionPose) {
      return { footstepTriggered: false };
    }

    // 3. Vehicle Entry / Exit Interaction Sequence Poses
    if (interactionPose) {
      const { phase, progress, handleWorldPos } = interactionPose;
      const t = THREE.MathUtils.clamp(progress, 0, 1);
      const smoothT = t * t * (3 - 2 * t);

      if (phase === 'reach_handle' || phase === 'open_door') {
        nodes.shadowDisc.visible = true;
        nodes.bodyGroup.position.set(0, 0, 0);
        nodes.pelvis.position.x = 0;
        nodes.pelvis.rotation.set(0, phase === 'open_door' ? 0.14 * smoothT : 0.06 * smoothT, 0);
        nodes.torso.rotation.set(0.08 * smoothT, phase === 'open_door' ? 0.12 * smoothT : 0.08 * smoothT, 0);
        nodes.headGroup.rotation.set(0.1, -0.08 * smoothT, 0);

        const ll = clampLegAngles(1, -0.06, 0, 0.04, 0.1, -0.04);
        const rl = clampLegAngles(-1, 0.04, 0, -0.04, 0.06, -0.02);
        applyDamped(nodes.leftLeg.hip, ll.hx, ll.hy, ll.hz, 16, dt);
        applyDamped(nodes.rightLeg.hip, rl.hx, rl.hy, rl.hz, 16, dt);
        applyDamped(nodes.leftLeg.knee, ll.kx, 0, 0, 16, dt);
        applyDamped(nodes.rightLeg.knee, rl.kx, 0, 0, 16, dt);
        applyDamped(nodes.leftLeg.ankle, ll.ax, 0, 0, 16, dt);
        applyDamped(nodes.rightLeg.ankle, rl.ax, 0, 0, 16, dt);

        // Right arm reaches toward driver door handle (character faces inward toward door, handle slightly to front/right)
        let rTargetSx = -1.02;
        let rTargetSy = -0.12;
        let rTargetSz = -0.22;
        let rTargetEx = -0.35;
        if (handleWorldPos) {
          const solved = solveShoulderReachFromWorld(
            nodes.rightArm.shoulder,
            nodes.torso,
            handleWorldPos,
            props.upperArmLen,
            props.forearmToPalmLen
          );
          rTargetSx = solved.sx;
          rTargetSy = solved.sy;
          rTargetSz = solved.sz;
          rTargetEx = solved.ex;
        }
        const reachWeight = phase === 'reach_handle' ? smoothT : 1.0;
        const ra = clampArmAngles(
          -1,
          THREE.MathUtils.lerp(0, rTargetSx, reachWeight),
          THREE.MathUtils.lerp(0, rTargetSy, reachWeight),
          THREE.MathUtils.lerp(-props.shoulderRestOutZ, rTargetSz, reachWeight),
          THREE.MathUtils.lerp(-0.12, rTargetEx, reachWeight),
          0.12 * reachWeight,
          -0.18 * reachWeight,
          0,
          0.25 * reachWeight
        );
        const la = clampArmAngles(1, 0.06, 0, props.shoulderRestOutZ + 0.05, -0.18, 0, 0, 0, 0);

        applyDamped(nodes.rightArm.shoulder, ra.sx, ra.sy, ra.sz, 18, dt);
        applyDamped(nodes.rightArm.elbow, ra.ex, 0, ra.ez, 18, dt);
        applyDamped(nodes.rightArm.wrist, ra.wx, ra.wy, ra.wz, 18, dt);
        applyDamped(nodes.leftArm.shoulder, la.sx, la.sy, la.sz, 16, dt);
        applyDamped(nodes.leftArm.elbow, la.ex, 0, la.ez, 16, dt);
        applyDamped(nodes.leftArm.wrist, la.wx, la.wy, la.wz, 16, dt);
        return { footstepTriggered: false };
      }

      if (phase === 'enter_step' || phase === 'sit_settle') {
        const sp = activeSeatingProfile;
        // Blend from stepping-in ducking posture -> full seated driving pose
        const crouchDuck = phase === 'enter_step' ? Math.sin(smoothT * Math.PI) * 0.24 : 0;
        const sitT = phase === 'enter_step' ? smoothT * 0.72 : 0.72 + smoothT * 0.28;
        nodes.shadowDisc.visible = false;

        const heightRatio = props.standingHeight / 1.78;
        const pelvisLiftComp = (1 - heightRatio) * 0.52;
        const targetBodyY = (sp.seatBodyOffset.y + pelvisLiftComp) * sitT - crouchDuck * 0.14;
        const targetBodyZ = sp.seatBodyOffset.z * sitT;

        nodes.bodyGroup.position.set(sp.seatBodyOffset.x * sitT, targetBodyY, targetBodyZ);
        applyDamped(
          nodes.torso,
          THREE.MathUtils.lerp(0.24, sp.torsoReclineX, sitT),
          (1 - sitT) * 0.22,
          0,
          16,
          dt
        );
        applyDamped(
          nodes.headGroup,
          THREE.MathUtils.lerp(-0.18, sp.headPitchX, sitT),
          (1 - sitT) * -0.14,
          0,
          16,
          dt
        );
        if (props.ponytailGroup) {
          applyDamped(props.ponytailGroup, 0.34 * sitT, -0.62 * sitT, -0.26 * sitT, 14, dt);
        }

        // Right leg steps into footwell slightly before left leg
        const rLegT = THREE.MathUtils.clamp(sitT * 1.15, 0, 1);
        const lLegT = THREE.MathUtils.clamp((sitT - 0.12) / 0.88, 0, 1);

        const ll = clampLegAngles(
          1,
          THREE.MathUtils.lerp(-0.28, sp.hipPitchX, lLegT),
          sp.hipSplayY * lLegT,
          0.06,
          THREE.MathUtils.lerp(0.65, sp.kneeBendX, lLegT),
          sp.anklePitchX * lLegT
        );
        const rl = clampLegAngles(
          -1,
          THREE.MathUtils.lerp(-0.52, sp.hipPitchX, rLegT),
          -sp.hipSplayY * rLegT,
          -0.06,
          THREE.MathUtils.lerp(0.85, sp.kneeBendX, rLegT),
          sp.anklePitchX * rLegT
        );

        applyDamped(nodes.leftLeg.hip, ll.hx, ll.hy, ll.hz, 16, dt);
        applyDamped(nodes.rightLeg.hip, rl.hx, rl.hy, rl.hz, 16, dt);
        applyDamped(nodes.leftLeg.knee, ll.kx, 0, 0, 16, dt);
        applyDamped(nodes.rightLeg.knee, rl.kx, 0, 0, 16, dt);
        applyDamped(nodes.leftLeg.ankle, ll.ax, 0, 0, 16, dt);
        applyDamped(nodes.rightLeg.ankle, rl.ax, 0, 0, 16, dt);

        const armReach = THREE.MathUtils.clamp((sitT - 0.35) / 0.65, 0, 1);
        const la = clampArmAngles(
          1,
          THREE.MathUtils.lerp(-0.35, sp.shoulderPitchX, armReach),
          sp.shoulderYawY * armReach,
          THREE.MathUtils.lerp(0.18, -sp.shoulderRollOutZ, armReach),
          THREE.MathUtils.lerp(-0.55, sp.elbowBendX, armReach),
          sp.elbowRollZ * armReach,
          0,
          0,
          sp.wristRollZ * armReach
        );
        const ra = clampArmAngles(
          -1,
          THREE.MathUtils.lerp(-0.55, sp.shoulderPitchX, armReach),
          -sp.shoulderYawY * armReach,
          THREE.MathUtils.lerp(-0.18, sp.shoulderRollOutZ, armReach),
          THREE.MathUtils.lerp(-0.48, sp.elbowBendX, armReach),
          -sp.elbowRollZ * armReach,
          0,
          0,
          -sp.wristRollZ * armReach
        );

        applyDamped(nodes.leftArm.shoulder, la.sx, la.sy, la.sz, 16, dt);
        applyDamped(nodes.rightArm.shoulder, ra.sx, ra.sy, ra.sz, 16, dt);
        applyDamped(nodes.leftArm.elbow, la.ex, 0, la.ez, 16, dt);
        applyDamped(nodes.rightArm.elbow, ra.ex, 0, ra.ez, 16, dt);
        applyDamped(nodes.leftArm.wrist, la.wx, la.wy, la.wz, 16, dt);
        applyDamped(nodes.rightArm.wrist, ra.wx, ra.wy, ra.wz, 16, dt);
        return { footstepTriggered: false };
      }

      if (phase === 'exit_step' || phase === 'exit_stand') {
        const sp = activeSeatingProfile;
        const standT = phase === 'exit_step' ? smoothT * 0.78 : 0.78 + smoothT * 0.22;
        const sitLeft = 1 - standT;
        nodes.shadowDisc.visible = standT > 0.35;

        const heightRatio = props.standingHeight / 1.78;
        const pelvisLiftComp = (1 - heightRatio) * 0.52;
        const crouchDuck = phase === 'exit_step' ? Math.sin(smoothT * Math.PI) * 0.16 : 0;

        nodes.bodyGroup.position.set(
          sp.seatBodyOffset.x * sitLeft,
          (sp.seatBodyOffset.y + pelvisLiftComp) * sitLeft - crouchDuck * 0.1,
          sp.seatBodyOffset.z * sitLeft
        );
        applyDamped(nodes.torso, THREE.MathUtils.lerp(0.16, sp.torsoReclineX, sitLeft), -0.16 * sitLeft, 0, 16, dt);
        applyDamped(nodes.headGroup, THREE.MathUtils.lerp(0, sp.headPitchX, sitLeft), 0, 0, 16, dt);
        if (props.ponytailGroup) {
          applyDamped(props.ponytailGroup, 0.34 * sitLeft, -0.62 * sitLeft, -0.26 * sitLeft, 14, dt);
        }

        const ll = clampLegAngles(
          1,
          sp.hipPitchX * sitLeft - Math.sin(standT * Math.PI) * 0.35,
          sp.hipSplayY * sitLeft,
          0.03,
          sp.kneeBendX * sitLeft + Math.sin(standT * Math.PI) * 0.45,
          sp.anklePitchX * sitLeft
        );
        const rl = clampLegAngles(
          -1,
          sp.hipPitchX * sitLeft - Math.sin(standT * Math.PI) * 0.18,
          -sp.hipSplayY * sitLeft,
          -0.03,
          sp.kneeBendX * sitLeft + Math.sin(standT * Math.PI) * 0.25,
          sp.anklePitchX * sitLeft
        );
        applyDamped(nodes.leftLeg.hip, ll.hx, ll.hy, ll.hz, 16, dt);
        applyDamped(nodes.rightLeg.hip, rl.hx, rl.hy, rl.hz, 16, dt);
        applyDamped(nodes.leftLeg.knee, ll.kx, 0, 0, 16, dt);
        applyDamped(nodes.rightLeg.knee, rl.kx, 0, 0, 16, dt);
        applyDamped(nodes.leftLeg.ankle, ll.ax, 0, 0, 16, dt);
        applyDamped(nodes.rightLeg.ankle, rl.ax, 0, 0, 16, dt);

        const la = clampArmAngles(
          1,
          sp.shoulderPitchX * sitLeft,
          sp.shoulderYawY * sitLeft,
          THREE.MathUtils.lerp(props.shoulderRestOutZ, -sp.shoulderRollOutZ, sitLeft),
          THREE.MathUtils.lerp(-0.12, sp.elbowBendX, sitLeft),
          sp.elbowRollZ * sitLeft,
          0,
          0,
          sp.wristRollZ * sitLeft
        );
        const ra = clampArmAngles(
          -1,
          sp.shoulderPitchX * sitLeft,
          -sp.shoulderYawY * sitLeft,
          THREE.MathUtils.lerp(-props.shoulderRestOutZ, sp.shoulderRollOutZ, sitLeft),
          THREE.MathUtils.lerp(-0.12, sp.elbowBendX, sitLeft),
          -sp.elbowRollZ * sitLeft,
          0,
          0,
          -sp.wristRollZ * sitLeft
        );
        applyDamped(nodes.leftArm.shoulder, la.sx, la.sy, la.sz, 16, dt);
        applyDamped(nodes.rightArm.shoulder, ra.sx, ra.sy, ra.sz, 16, dt);
        applyDamped(nodes.leftArm.elbow, la.ex, 0, la.ez, 16, dt);
        applyDamped(nodes.rightArm.elbow, ra.ex, 0, ra.ez, 16, dt);
        applyDamped(nodes.leftArm.wrist, la.wx, la.wy, la.wz, 16, dt);
        applyDamped(nodes.rightArm.wrist, ra.wx, ra.wy, ra.wz, 16, dt);
        return { footstepTriggered: false };
      }
    }

    // 4. Normal On-Foot Locomotion & Surface Swimming (Idle <-> Walk <-> Run <-> Swim)
    const targetSwim = THREE.MathUtils.clamp(motion?.swimFactor ?? 0, 0, 1);
    swimBlend = THREE.MathUtils.damp(swimBlend, targetSwim, 9, dt);
    if (swimBlend < 0.005 && targetSwim === 0) swimBlend = 0;

    nodes.shadowDisc.visible = swimBlend < 0.35;
    let footstepTriggered = false;
    const mp = props.movementProfile;
    const effectiveRunSpeed = Math.max(maxRunSpeed, mp.runSpeed, mp.walkSpeed + 0.4);
    const walkRatio = THREE.MathUtils.clamp(horizontalSpeed / Math.max(mp.walkSpeed, 0.2), 0, 1);
    const targetRunRatio = smoothstep01(
      (horizontalSpeed - mp.walkSpeed * 1.06) /
        Math.max(0.35, effectiveRunSpeed - mp.walkSpeed * 1.06)
    );

    const isMoving = horizontalSpeed > 0.12;
    const isAirborne = verticalOffset > 0.05 && swimBlend < 0.25;
    const moveSign = motion?.moveSign ?? 1;
    const yawRate = motion?.yawRate ?? 0;
    const jumpPrep = motion?.jumpPrep ?? 0;
    const landingImpact = motion?.landingImpact ?? 0;
    const lookYaw = motion?.lookYawOffset ?? 0;
    const lookPitch = motion?.lookPitchOffset ?? 0;

    // Smoothly ramp locomotion intensity by both motion state and ground speed
    const targetLocoWeight = isMoving && !isAirborne && swimBlend < 0.85 ? Math.max(0.28, walkRatio) : 0;
    blendWeight = THREE.MathUtils.damp(blendWeight, targetLocoWeight, 12, dt);
    smoothedRunRatio = THREE.MathUtils.damp(smoothedRunRatio, targetRunRatio, 9, dt);
    airBlend = THREE.MathUtils.damp(airBlend, isAirborne ? 1 : 0, 15, dt);
    landBlend = THREE.MathUtils.damp(landBlend, Math.max(landingImpact, jumpPrep), 18, dt);

    if (isMoving && !isAirborne && swimBlend < 0.45) {
      // Exact ground-distance sync: 1 half-cycle (PI) == 1 step of length `stepLen` -> zero foot sliding
      const stepLen = THREE.MathUtils.lerp(mp.walkStepLength, mp.runStepLength, smoothedRunRatio);
      const stepsPerSec = horizontalSpeed / Math.max(0.35, stepLen);
      gaitPhase += dt * stepsPerSec * Math.PI * moveSign;
      const halfCycle = Math.floor(gaitPhase / Math.PI);
      if (halfCycle !== lastHalfCycle) {
        lastHalfCycle = halfCycle;
        footstepTriggered = true;
      }
    }

    if (swimBlend > 0.01) {
      const swimStrokeRate = isMoving ? 3.2 + Math.min(3.5, horizontalSpeed * 0.95) : 2.1;
      swimPhase += dt * swimStrokeRate;
    }

    const s = Math.sin(gaitPhase);
    const c = Math.cos(gaitPhase);

    // Legs (biomechanical heel-strike/push-off walk + drive/fold run with ground clearance)
    const lKine = evalLegKinematics(
      gaitPhase,
      smoothedRunRatio,
      blendWeight,
      airBlend,
      landBlend,
      true
    );
    const rKine = evalLegKinematics(
      gaitPhase + Math.PI,
      smoothedRunRatio,
      blendWeight,
      airBlend,
      landBlend,
      false
    );

    const hipOutBase = THREE.MathUtils.lerp(0.022, 0.028, smoothedRunRatio) + 0.03 * airBlend;
    let lHipX = lKine.hipX;
    let rHipX = rKine.hipX;
    let lKneeX = lKine.kneeX;
    let rKneeX = rKine.kneeX;
    let lAnkleX = lKine.ankleX;
    let rAnkleX = rKine.ankleX;

    // Arms: contraphase natural walk swing -> bent-elbow athletic run pump with strict chest/torso clearance
    const armOutSpread =
      props.shoulderRestOutZ +
      THREE.MathUtils.lerp(0.015, 0.078, smoothedRunRatio) * blendWeight +
      0.34 * airBlend;

    const walkArmAmp = 0.34 * mp.armSwingScale;
    const runArmAmp = 0.72 * mp.armSwingScale;
    const armSwingAmp = THREE.MathUtils.lerp(walkArmAmp, runArmAmp, smoothedRunRatio) * blendWeight;

    // Slight forward bias when pumping arms in a run + crisp ~90 deg elbow flexion
    const armForwardBias = THREE.MathUtils.lerp(-0.02, -0.1, smoothedRunRatio) * blendWeight;
    const walkElbowBase = -0.18 * blendWeight - 0.09;
    const runElbowBase = -1.36 * blendWeight - 0.09;
    const baseElbow = THREE.MathUtils.lerp(walkElbowBase, runElbowBase, smoothedRunRatio);
    const elbowPump = THREE.MathUtils.lerp(0.18, 0.32, smoothedRunRatio) * blendWeight;

    // Subtle inward cross-swing on forward upswing during run while staying clear of ribcage
    const lInwardReach = Math.max(0, -s) * 0.06 * smoothedRunRatio * blendWeight;
    const rInwardReach = Math.max(0, s) * 0.06 * smoothedRunRatio * blendWeight;

    let lSx = -s * armSwingAmp + armForwardBias - 0.48 * airBlend + landBlend * 0.22;
    let lSy = s * THREE.MathUtils.lerp(0.06, 0.15, smoothedRunRatio) * blendWeight;
    let lSz = armOutSpread - lInwardReach;
    let lEx = baseElbow - Math.max(0, -s) * elbowPump - 0.34 * airBlend;
    let lEz = 0.04;
    let lWx = s * THREE.MathUtils.lerp(0.06, 0.1, smoothedRunRatio) * blendWeight;

    let rSx = s * armSwingAmp + armForwardBias - 0.48 * airBlend + landBlend * 0.22;
    let rSy = -s * THREE.MathUtils.lerp(0.06, 0.15, smoothedRunRatio) * blendWeight;
    let rSz = -(armOutSpread - rInwardReach);
    let rEx = baseElbow - Math.max(0, s) * elbowPump - 0.34 * airBlend;
    let rEz = -0.04;
    let rWx = -s * THREE.MathUtils.lerp(0.06, 0.1, smoothedRunRatio) * blendWeight;

    // Pelvis weight shift & counter-rotation, torso lean, turning bank & head stabilization
    const forwardLean =
      THREE.MathUtils.lerp(mp.walkTorsoLean, mp.runTorsoLean, smoothedRunRatio) * blendWeight +
      0.08 * airBlend +
      landBlend * 0.14;
    const turnLeanZ =
      THREE.MathUtils.clamp(-yawRate * 0.04, -0.13, 0.13) * (0.35 + 0.65 * blendWeight);
    const turnHeadYaw = THREE.MathUtils.clamp(yawRate * 0.08 + lookYaw, -0.75, 0.75);
    const idleSwayY = Math.sin(idleTime * 1.15) * 0.04 * (1 - blendWeight) * (1 - airBlend);

    const pelvisLatShift =
      c * THREE.MathUtils.lerp(0.014, 0.007, smoothedRunRatio) * mp.pelvisSwayScale * blendWeight;
    const pelvisListRoll =
      c * THREE.MathUtils.lerp(0.03, 0.016, smoothedRunRatio) * mp.pelvisSwayScale * blendWeight;
    const pelvisYaw =
      s * THREE.MathUtils.lerp(0.042, 0.072, smoothedRunRatio) * blendWeight;
    const torsoTwist =
      -s * mp.torsoTwistFactor * THREE.MathUtils.lerp(0.85, 1.25, smoothedRunRatio) * blendWeight;

    let pelvisPosX = pelvisLatShift;
    let pelvisRotX = 0;
    let pelvisRotY = pelvisYaw;
    let pelvisRotZ = pelvisListRoll;
    let torsoRotX = THREE.MathUtils.clamp(forwardLean, -0.55, 0.55);
    let torsoRotY = THREE.MathUtils.clamp(torsoTwist, -0.85, 0.85);
    let torsoRotZ = turnLeanZ - pelvisListRoll * 0.65;
    let headRotX = THREE.MathUtils.clamp(-forwardLean * 0.62 + lookPitch, -0.5, 0.5);
    let headRotY = THREE.MathUtils.clamp(turnHeadYaw + idleSwayY - torsoTwist * 0.35, -0.85, 0.85);
    let headRotZ = -turnLeanZ * 0.45 - pelvisListRoll * 0.2;

    const walkBob = (Math.cos(gaitPhase * 2) * 0.5 - 0.5) * 0.022;
    const runBob = -Math.cos(2 * (gaitPhase - 0.22 * Math.PI)) * 0.026 + 0.006;
    const bob = THREE.MathUtils.lerp(walkBob, runBob, smoothedRunRatio) * blendWeight;
    const idleBreath = Math.sin(idleTime * 2.1) * 0.005 * (1 - blendWeight) * (1 - airBlend);
    const crouchDrop = -landBlend * 0.075 * (1 - airBlend);
    let bodyOffsetY = verticalOffset + bob + idleBreath + crouchDrop;

    // Surface swimming blend (smooth transition from shallow wading <-> swimming <-> climbing riverbank)
    if (swimBlend > 0.005) {
      const swimMoveRatio = THREE.MathUtils.clamp(horizontalSpeed / 2.2, 0, 1);
      const kickSin = Math.sin(swimPhase * 2.0);
      const lStroke = Math.cos(swimPhase);
      const rStroke = Math.cos(swimPhase + Math.PI);
      const lOut = Math.max(0, -Math.sin(swimPhase));
      const rOut = Math.max(0, -Math.sin(swimPhase + Math.PI));

      const swimPelvisX = THREE.MathUtils.lerp(0.18, 0.96, swimMoveRatio);
      const swimTorsoX = THREE.MathUtils.lerp(0.08, 0.2, swimMoveRatio);
      const swimTorsoY = (lStroke - rStroke) * 0.16 * swimMoveRatio;
      const swimHeadX = THREE.MathUtils.lerp(-0.14, -0.92, swimMoveRatio);
      const swimBodyBob =
        Math.sin(swimPhase * 2.0) * 0.024 + THREE.MathUtils.lerp(0.02, 0.16, swimMoveRatio);

      // Flutter kick while prone + light treading kick when idle
      const kickAmp = THREE.MathUtils.lerp(0.18, 0.34, swimMoveRatio);
      const sLHipX = kickSin * kickAmp - (1 - swimMoveRatio) * 0.22;
      const sRHipX = -kickSin * kickAmp - (1 - swimMoveRatio) * 0.22;
      const sLKneeX = 0.24 + Math.max(0, -kickSin) * 0.32 + (1 - swimMoveRatio) * 0.26;
      const sRKneeX = 0.24 + Math.max(0, kickSin) * 0.32 + (1 - swimMoveRatio) * 0.26;
      const sAnkleX = 0.42;

      // Freestyle crawl stroke when swimming forward, gentle sculling when treading water
      const treadWave = Math.sin(swimPhase);
      const sLSx = THREE.MathUtils.lerp(-0.72 + treadWave * 0.25, -1.45 + lStroke * 1.25, swimMoveRatio);
      const sRSx = THREE.MathUtils.lerp(-0.72 - treadWave * 0.25, -1.45 + rStroke * 1.25, swimMoveRatio);
      const sLSz = THREE.MathUtils.lerp(
        0.52 + Math.cos(swimPhase) * 0.18,
        0.3 + lOut * 0.38,
        swimMoveRatio
      );
      const sRSz = -THREE.MathUtils.lerp(
        0.52 - Math.cos(swimPhase) * 0.18,
        0.3 + rOut * 0.38,
        swimMoveRatio
      );
      const sLEx = THREE.MathUtils.lerp(-0.55, -0.25 - lOut * 0.55, swimMoveRatio);
      const sREx = THREE.MathUtils.lerp(-0.55, -0.25 - rOut * 0.55, swimMoveRatio);

      pelvisPosX = THREE.MathUtils.lerp(pelvisPosX, 0, swimBlend);
      pelvisRotX = THREE.MathUtils.lerp(pelvisRotX, swimPelvisX, swimBlend);
      pelvisRotY = THREE.MathUtils.lerp(pelvisRotY, 0, swimBlend);
      pelvisRotZ = THREE.MathUtils.lerp(pelvisRotZ, 0, swimBlend);
      torsoRotX = THREE.MathUtils.lerp(torsoRotX, swimTorsoX, swimBlend);
      torsoRotY = THREE.MathUtils.lerp(torsoRotY, swimTorsoY, swimBlend);
      torsoRotZ = THREE.MathUtils.lerp(torsoRotZ, turnLeanZ * 0.8, swimBlend);
      headRotX = THREE.MathUtils.lerp(headRotX, swimHeadX, swimBlend);
      headRotY = THREE.MathUtils.lerp(headRotY, THREE.MathUtils.clamp(turnHeadYaw * 0.65, -0.55, 0.55), swimBlend);
      headRotZ = THREE.MathUtils.lerp(headRotZ, 0, swimBlend);
      bodyOffsetY = THREE.MathUtils.lerp(bodyOffsetY, swimBodyBob, swimBlend);

      lHipX = THREE.MathUtils.lerp(lHipX, sLHipX, swimBlend);
      rHipX = THREE.MathUtils.lerp(rHipX, sRHipX, swimBlend);
      lKneeX = THREE.MathUtils.lerp(lKneeX, sLKneeX, swimBlend);
      rKneeX = THREE.MathUtils.lerp(rKneeX, sRKneeX, swimBlend);
      lAnkleX = THREE.MathUtils.lerp(lAnkleX, sAnkleX, swimBlend);
      rAnkleX = THREE.MathUtils.lerp(rAnkleX, sAnkleX, swimBlend);

      lSx = THREE.MathUtils.lerp(lSx, sLSx, swimBlend);
      rSx = THREE.MathUtils.lerp(rSx, sRSx, swimBlend);
      lSy = THREE.MathUtils.lerp(lSy, 0, swimBlend);
      rSy = THREE.MathUtils.lerp(rSy, 0, swimBlend);
      lSz = THREE.MathUtils.lerp(lSz, sLSz, swimBlend);
      rSz = THREE.MathUtils.lerp(rSz, sRSz, swimBlend);
      lEx = THREE.MathUtils.lerp(lEx, sLEx, swimBlend);
      rEx = THREE.MathUtils.lerp(rEx, sREx, swimBlend);
      lEz = THREE.MathUtils.lerp(lEz, 0.12, swimBlend);
      rEz = THREE.MathUtils.lerp(rEz, -0.12, swimBlend);
      lWx = THREE.MathUtils.lerp(lWx, 0, swimBlend);
      rWx = THREE.MathUtils.lerp(rWx, 0, swimBlend);
    }

    const lLeg = clampLegAngles(1, lHipX, 0, hipOutBase, lKneeX, lAnkleX);
    const rLeg = clampLegAngles(-1, rHipX, 0, -hipOutBase, rKneeX, rAnkleX);

    nodes.leftLeg.hip.rotation.set(lLeg.hx, lLeg.hy, lLeg.hz);
    nodes.rightLeg.hip.rotation.set(rLeg.hx, rLeg.hy, rLeg.hz);
    nodes.leftLeg.knee.rotation.set(lLeg.kx, 0, 0);
    nodes.rightLeg.knee.rotation.set(rLeg.kx, 0, 0);
    nodes.leftLeg.ankle.rotation.set(lLeg.ax, 0, 0);
    nodes.rightLeg.ankle.rotation.set(rLeg.ax, 0, 0);

    const lArm = clampArmAngles(1, lSx, lSy, lSz, lEx, lEz, lWx, 0, 0.06);
    const rArm = clampArmAngles(-1, rSx, rSy, rSz, rEx, rEz, rWx, 0, -0.06);

    nodes.leftArm.shoulder.rotation.set(lArm.sx, lArm.sy, lArm.sz);
    nodes.rightArm.shoulder.rotation.set(rArm.sx, rArm.sy, rArm.sz);
    nodes.leftArm.elbow.rotation.set(lArm.ex, 0, lArm.ez);
    nodes.rightArm.elbow.rotation.set(rArm.ex, 0, rArm.ez);
    nodes.leftArm.wrist.rotation.set(lArm.wx, lArm.wy, lArm.wz);
    nodes.rightArm.wrist.rotation.set(rArm.wx, rArm.wy, rArm.wz);

    nodes.pelvis.position.x = pelvisPosX;
    nodes.pelvis.rotation.set(pelvisRotX, pelvisRotY, pelvisRotZ);
    nodes.torso.rotation.set(torsoRotX, torsoRotY, torsoRotZ);
    nodes.headGroup.rotation.set(headRotX, headRotY, headRotZ);

    if (props.ponytailGroup) {
      props.ponytailGroup.rotation.x =
        -THREE.MathUtils.lerp(0.06, 0.24, smoothedRunRatio) * blendWeight * (1 - swimBlend) -
        Math.abs(Math.sin(gaitPhase)) * THREE.MathUtils.lerp(0.04, 0.14, smoothedRunRatio) * blendWeight * (1 - swimBlend) +
        0.28 * airBlend +
        0.18 * swimBlend;
      props.ponytailGroup.rotation.z =
        s * THREE.MathUtils.lerp(0.06, 0.13, smoothedRunRatio) * blendWeight * (1 - swimBlend) - turnLeanZ * 0.6;
    }

    nodes.bodyGroup.position.set(0, bodyOffsetY, 0);

    const shadowScale = Math.max(0.45, 1 - (verticalOffset + Math.max(0, bob)) * 0.35);
    nodes.shadowDisc.scale.set(shadowScale, shadowScale, 1);

    return { footstepTriggered };
  };

  return {
    setSeatedPose,
    setInteractionPose,
    setCustomPose,
    updateAnimation,
  };
}
