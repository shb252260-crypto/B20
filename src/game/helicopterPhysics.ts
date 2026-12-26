import { PLAYABLE_WORLD_BOUNDS } from './terrainField';

export const HELI_TAKEOFF_RPM_THRESHOLD = 0.75;
export const HELI_SAFE_EXIT_MAX_AGL = 2.2;
export const HELI_MAX_AGL_M = 1500.0;
export const HELI_CEILING_CAUTION_AGL_M = 1450.0;
export const HELI_FIXED_DT = 1 / 60;

export interface FixedStepAccumulator {
  accumulator: number;
}

export function createFixedStepAccumulator(): FixedStepAccumulator {
  return { accumulator: 0 };
}

/**
 * Advances a deterministic 60 Hz fixed-timestep physics accumulator so 30 FPS
 * and 60 FPS render caps execute identical physics integration ticks.
 */
export function consumeFixedSteps(
  acc: FixedStepAccumulator,
  frameDt: number,
  fixedDt = HELI_FIXED_DT,
  maxSteps = 6
): number {
  const clamped = Math.min(Math.max(frameDt, 0), 0.1);
  acc.accumulator += clamped;
  let steps = 0;
  while (acc.accumulator + 1e-7 >= fixedDt && steps < maxSteps) {
    acc.accumulator = Math.max(0, acc.accumulator - fixedDt);
    steps++;
  }
  if (steps === maxSteps && acc.accumulator > fixedDt) {
    acc.accumulator = 0;
  }
  return steps;
}

const HELI_GRAVITY = 9.81;
const HELI_MAX_FWD_PITCH_RAD = 0.32; // ~18.3 deg nose-down for forward cruise
const HELI_MAX_BACK_PITCH_RAD = 0.24; // ~13.8 deg nose-up for reverse/braking
const HELI_MAX_ROLL_RAD = 0.31; // ~17.8 deg lateral cyclic bank
const HELI_THRUST_ACCEL = 38.0; // Base horizontal thrust scale from cyclic tilt
const HELI_FWD_BOOST_ACCEL = 8.5; // Sustained high-speed forward climb-out accel
const HELI_MAX_REVERSE_MPS = 18.0;
const HELI_MAX_CLIMB_MPS = 11.5;
const HELI_MAX_DESCENT_MPS = 9.0;
const HELI_MAX_YAW_RATE = 1.85; // rad/s smooth anti-torque yaw rate
const HELI_WORLD_MARGIN = 8.0;

export interface HelicopterFlightInput {
  /** +1 push forward (nose down), -1 pull backward (nose up / reverse) */
  pitch: number;
  /** +1 bank/strafe right, -1 bank/strafe left */
  roll: number;
  /** +1 yaw left (turn nose left), -1 yaw right (turn nose right) */
  yaw: number;
  /** +1 ascend (collective up), 0 hover hold, -1 descend (collective down) */
  collective: number;
}

export interface HelicopterFlightState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vy: number;
  vz: number;
  /** X-axis Euler tilt in YXZ order (>0 nose down, <0 nose up) */
  pitch: number;
  /** Z-axis Euler bank in YXZ order (>0 bank right, <0 bank left) */
  roll: number;
  yawRate: number;
  hoverTargetY: number;
  hoverHoldActive: boolean;
  wasCollectiveActive: boolean;
  airborne: boolean;
  agl: number;
  forwardSpeed: number;
  horizontalSpeed: number;
  totalSpeed: number;
  collectiveLoad: number;
  ceilingWarning: 'none' | 'caution' | 'max';
  highSinkWarning: boolean;
  lastImpactSpeed: number;
}

export function createHelicopterFlightState(
  x = 0,
  y = 0,
  z = 0,
  yaw = Math.PI
): HelicopterFlightState {
  return {
    x,
    y,
    z,
    yaw,
    vx: 0,
    vy: 0,
    vz: 0,
    pitch: 0,
    roll: 0,
    yawRate: 0,
    hoverTargetY: y,
    hoverHoldActive: false,
    wasCollectiveActive: false,
    airborne: false,
    agl: 0,
    forwardSpeed: 0,
    horizontalSpeed: 0,
    totalSpeed: 0,
    collectiveLoad: 0,
    ceilingWarning: 'none',
    highSinkWarning: false,
    lastImpactSpeed: 0,
  };
}

export function resetHelicopterFlightState(
  state: HelicopterFlightState,
  x: number,
  y: number,
  z: number,
  yaw: number
): void {
  state.x = x;
  state.y = y;
  state.z = z;
  state.yaw = yaw;
  state.vx = 0;
  state.vy = 0;
  state.vz = 0;
  state.pitch = 0;
  state.roll = 0;
  state.yawRate = 0;
  state.hoverTargetY = y;
  state.hoverHoldActive = false;
  state.wasCollectiveActive = false;
  state.airborne = false;
  state.agl = 0;
  state.forwardSpeed = 0;
  state.horizontalSpeed = 0;
  state.totalSpeed = 0;
  state.collectiveLoad = 0;
  state.ceilingWarning = 'none';
  state.highSinkWarning = false;
  state.lastImpactSpeed = 0;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

/**
 * Radial deadzone + smooth proportional response curve for virtual joystick input.
 * Keeps gentle thumb nudges fine near center while preserving full range at edge.
 */
export function shapeJoystickVector(
  rawRollX: number,
  rawPitchY: number,
  deadzone = 0.08
): { roll: number; pitch: number } {
  const mag = Math.hypot(rawRollX, rawPitchY);
  if (mag <= deadzone) {
    return { roll: 0, pitch: 0 };
  }
  const clampedMag = Math.min(1, mag);
  const normalized = (clampedMag - deadzone) / (1 - deadzone);
  const curved = Math.pow(normalized, 1.35);
  const scale = curved / mag;
  return {
    roll: clamp(rawRollX * scale, -1, 1),
    pitch: clamp(rawPitchY * scale, -1, 1),
  };
}

const _shapedCyclic = { roll: 0, pitch: 0 };

function shapeCyclicInPlace(rawRoll: number, rawPitch: number, deadzone = 0.08): void {
  const mag = Math.hypot(rawRoll, rawPitch);
  if (mag <= deadzone) {
    _shapedCyclic.roll = 0;
    _shapedCyclic.pitch = 0;
    return;
  }
  const clampedMag = Math.min(1, mag);
  const normalized = (clampedMag - deadzone) / (1 - deadzone);
  const curved = Math.pow(normalized, 1.35);
  const scale = curved / mag;
  _shapedCyclic.roll = clamp(rawRoll * scale, -1, 1);
  _shapedCyclic.pitch = clamp(rawPitch * scale, -1, 1);
}

export interface HelicopterCollisionStepState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  collided: boolean;
  impactSpeed: number;
}

export interface HelicopterStepContext {
  dt: number;
  rotorRpm: number;
  enginePowered: boolean;
  isPiloted: boolean;
  input: HelicopterFlightInput;
  sampleSupportElevation: (x: number, z: number, refY: number) => number;
  resolveObstacleCollision?: (
    stepState: HelicopterCollisionStepState,
    prevSubY: number
  ) => void;
  sweepObstacleCollision?: (
    startX: number,
    startY: number,
    startZ: number,
    stepState: HelicopterCollisionStepState
  ) => void;
  bounds?: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
}

const _subCollisionState: HelicopterCollisionStepState = {
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  collided: false,
  impactSpeed: 0,
};

/**
 * Advances MD-07 flight state for one simulation step without heap allocations.
 */
export function stepHelicopterFlight(
  state: HelicopterFlightState,
  ctx: HelicopterStepContext
): void {
  state.lastImpactSpeed = 0;
  const dt = Math.min(Math.max(ctx.dt, 0), 0.05);
  if (dt <= 0) return;

  const rpm = clamp(ctx.rotorRpm, 0, 1);
  const hasTakeoffAuthority = rpm >= HELI_TAKEOFF_RPM_THRESHOLD && ctx.enginePowered;

  const rawPitch = ctx.isPiloted ? clamp(ctx.input.pitch, -1, 1) : 0;
  const rawRoll = ctx.isPiloted ? clamp(ctx.input.roll, -1, 1) : 0;
  const yawIn = ctx.isPiloted ? clamp(ctx.input.yaw, -1, 1) : 0;
  const collectiveIn = ctx.isPiloted ? clamp(ctx.input.collective, -1, 1) : 0;

  shapeCyclicInPlace(rawRoll, rawPitch, 0.06);
  const cyclicPitch = _shapedCyclic.pitch;
  const cyclicRoll = _shapedCyclic.roll;

  const currentSupportY = ctx.sampleSupportElevation(state.x, state.z, state.y);
  const preAgl = Math.max(0, state.y - currentSupportY);
  const isAirborneNow = preAgl > 0.06 || state.vy > 0.08;

  // 1. Vertical lift, 75% RPM takeoff gate, 1500m AGL ceiling & emergency autorotation flare
  if (!hasTakeoffAuthority) {
    state.hoverHoldActive = false;
    state.wasCollectiveActive = false;

    const rpmNorm = rpm / HELI_TAKEOFF_RPM_THRESHOLD;
    const partialLift = HELI_GRAVITY * Math.pow(clamp(rpmNorm, 0, 1), 1.65) * 0.88;
    const netAccelY = partialLift - HELI_GRAVITY;

    if (preAgl > 0.0005 || state.vy > 0.08) {
      state.vy += netAccelY * dt;
      // Progressive autorotation ground-cushion flare below 9m AGL enables smooth emergency landings
      const flareT = preAgl < 9.0 ? clamp((9.0 - preAgl) / 7.5, 0, 1) : 0;
      const smoothFlare = flareT * flareT * (3 - 2 * flareT);
      const autoRotDamp = 0.48 + rpm * 0.85 + smoothFlare * 1.9;
      state.vy *= Math.exp(-autoRotDamp * dt);
      const maxEmergencySink = -10.5 + smoothFlare * 7.3;
      state.vy = Math.max(state.vy, maxEmergencySink);
    } else {
      state.vy = 0;
    }
    state.collectiveLoad = 0;
  } else {
    const authorityScale = clamp(
      0.86 + ((rpm - HELI_TAKEOFF_RPM_THRESHOLD) / (1 - HELI_TAKEOFF_RPM_THRESHOLD)) * 0.14,
      0.86,
      1.0
    );
    const atCeiling = preAgl >= HELI_MAX_AGL_M - 0.15;
    const effCollective = atCeiling && collectiveIn > 0 ? 0 : collectiveIn;
    const hasCollectiveCmd = Math.abs(effCollective) > 0.05;

    if (hasCollectiveCmd) {
      state.wasCollectiveActive = true;
      state.hoverHoldActive = false;
      const targetVy =
        effCollective > 0
          ? effCollective * HELI_MAX_CLIMB_MPS * authorityScale
          : effCollective * HELI_MAX_DESCENT_MPS;
      const respLambda = effCollective > 0 ? 4.4 : 5.0;
      state.vy = damp(state.vy, targetVy, respLambda, dt);
      state.hoverTargetY = Math.min(state.y, currentSupportY + HELI_MAX_AGL_M);
    } else if (isAirborneNow) {
      if (state.wasCollectiveActive) {
        state.vy = damp(state.vy, 0, 7.5, dt);
        state.hoverTargetY = Math.min(state.y + state.vy * 0.1, currentSupportY + HELI_MAX_AGL_M);
        if (Math.abs(state.vy) < 0.35) {
          state.wasCollectiveActive = false;
          state.hoverHoldActive = true;
          state.hoverTargetY = Math.min(state.y, currentSupportY + HELI_MAX_AGL_M);
        }
      } else {
        if (!state.hoverHoldActive) {
          state.hoverHoldActive = true;
          state.hoverTargetY = Math.min(state.y, currentSupportY + HELI_MAX_AGL_M);
        }
        const cappedTarget = Math.min(state.hoverTargetY, currentSupportY + HELI_MAX_AGL_M);
        const altErr = cappedTarget - state.y;
        const holdTargetVy = clamp(altErr * 3.4, -3.5, 3.5);
        state.vy = damp(state.vy, holdTargetVy, 7.2, dt);
      }
    } else {
      state.vy = preAgl > 0.0005 ? -1.0 : 0;
      state.hoverHoldActive = false;
      state.wasCollectiveActive = false;
      state.hoverTargetY = currentSupportY;
    }

    const climbLoad = effCollective > 0 ? effCollective * 0.65 : 0;
    const cyclicLoad = Math.hypot(cyclicPitch, cyclicRoll) * 0.35;
    state.collectiveLoad = clamp(climbLoad + cyclicLoad, 0, 1);
  }

  // 2. Yaw heading control
  const yawAuthority = isAirborneNow ? 1.0 : hasTakeoffAuthority ? 0.55 : 0.0;
  const targetYawRate = yawIn * HELI_MAX_YAW_RATE * yawAuthority;
  state.yawRate = damp(state.yawRate, targetYawRate, yawIn !== 0 ? 7.5 : 9.5, dt);
  state.yaw += state.yawRate * dt;

  if (state.yaw > Math.PI) state.yaw -= Math.PI * 2;
  else if (state.yaw < -Math.PI) state.yaw += Math.PI * 2;

  // 3. Cyclic pitch & roll attitude (auto-level to 0 deg when released or during ground flare)
  const cyclicAllowed = isAirborneNow && hasTakeoffAuthority;
  const targetPitch = cyclicAllowed
    ? cyclicPitch >= 0
      ? cyclicPitch * HELI_MAX_FWD_PITCH_RAD
      : cyclicPitch * HELI_MAX_BACK_PITCH_RAD
    : 0;
  const targetRoll = cyclicAllowed ? cyclicRoll * HELI_MAX_ROLL_RAD : 0;

  const attLambda = cyclicAllowed && (Math.abs(cyclicPitch) > 0.02 || Math.abs(cyclicRoll) > 0.02)
    ? 6.4
    : !hasTakeoffAuthority && preAgl < 6.5
      ? 8.2
      : 5.4;
  state.pitch = damp(state.pitch, targetPitch, attLambda, dt);
  state.roll = damp(state.roll, targetRoll, attLambda, dt);

  const sinYaw = Math.sin(state.yaw);
  const cosYaw = Math.cos(state.yaw);
  const rightX = -cosYaw;
  const rightZ = sinYaw;

  // 4. Horizontal thrust from actual tilt angles + uncapped forward flight
  if (isAirborneNow) {
    const rpmFactor = 0.4 + 0.6 * rpm;
    const baseFwdAccel = Math.sin(state.pitch) * HELI_THRUST_ACCEL * rpmFactor;
    const fwdBoost =
      hasTakeoffAuthority && cyclicPitch > 0.04
        ? cyclicPitch * HELI_FWD_BOOST_ACCEL * rpmFactor
        : 0;
    const fwdAccel = baseFwdAccel + fwdBoost;
    const latAccel = Math.sin(state.roll) * HELI_THRUST_ACCEL * rpmFactor;

    const ax = sinYaw * fwdAccel + rightX * latAccel;
    const az = cosYaw * fwdAccel + rightZ * latAccel;

    state.vx += ax * dt;
    state.vz += az * dt;

    let fwdVel = state.vx * sinYaw + state.vz * cosYaw;
    let latVel = state.vx * rightX + state.vz * rightZ;

    const pushingForward = hasTakeoffAuthority && cyclicPitch > 0.04 && fwdVel >= -0.5;
    const cyclicActive = Math.hypot(cyclicPitch, cyclicRoll) > 0.04;

    if (pushingForward) {
      const gentleDrag = Math.max(0, 1 - cyclicPitch * 1.45) * 0.25;
      if (gentleDrag > 0.001) {
        fwdVel *= Math.exp(-gentleDrag * dt);
      }
    } else if (fwdVel < 0) {
      fwdVel *= Math.exp(-(cyclicPitch < -0.04 ? 0.55 : 1.25) * dt);
      if (fwdVel < -HELI_MAX_REVERSE_MPS) fwdVel = -HELI_MAX_REVERSE_MPS;
    } else {
      const brakeDrag = cyclicPitch < -0.04 ? 1.45 : 1.18;
      fwdVel *= Math.exp(-(brakeDrag + 0.002 * Math.abs(fwdVel)) * dt);
    }

    const latDrag = Math.abs(cyclicRoll) > 0.04 ? 0.55 : 1.35;
    latVel *= Math.exp(-latDrag * dt);

    if (!cyclicActive && Math.hypot(fwdVel, latVel) < 0.05) {
      fwdVel = 0;
      latVel = 0;
    }

    state.vx = sinYaw * fwdVel + rightX * latVel;
    state.vz = cosYaw * fwdVel + rightZ * latVel;
  } else {
    const skidDamp = Math.exp(-9.0 * dt);
    state.vx *= skidDamp;
    state.vz *= skidDamp;
    if (Math.hypot(state.vx, state.vz) < 0.04) {
      state.vx = 0;
      state.vz = 0;
    }
  }

  // 5. Hybrid swept CCD + distance-proportional adaptive substepped 3D integration
  const bounds = ctx.bounds ?? PLAYABLE_WORLD_BOUNDS;
  const minX = bounds.minX + HELI_WORLD_MARGIN;
  const maxX = bounds.maxX - HELI_WORLD_MARGIN;
  const minZ = bounds.minZ + HELI_WORLD_MARGIN;
  const maxZ = bounds.maxZ - HELI_WORLD_MARGIN;

  const moveDist = Math.hypot(state.vx * dt, state.vy * dt, state.vz * dt);
  const rawSubsteps = Math.max(1, Math.ceil(moveDist / 1.15));
  const preTouchdownVy = state.vy;
  let maxImpact = 0;

  if (ctx.sweepObstacleCollision && rawSubsteps > 48) {
    const startX = state.x;
    const startY = state.y;
    const startZ = state.z;
    let endX = startX + state.vx * dt;
    let endY = startY + state.vy * dt;
    let endZ = startZ + state.vz * dt;

    if (endX < minX) {
      endX = minX;
      if (state.vx < 0) state.vx = 0;
    } else if (endX > maxX) {
      endX = maxX;
      if (state.vx > 0) state.vx = 0;
    }
    if (endZ < minZ) {
      endZ = minZ;
      if (state.vz < 0) state.vz = 0;
    } else if (endZ > maxZ) {
      endZ = maxZ;
      if (state.vz > 0) state.vz = 0;
    }

    _subCollisionState.x = endX;
    _subCollisionState.y = endY;
    _subCollisionState.z = endZ;
    _subCollisionState.vx = state.vx;
    _subCollisionState.vy = state.vy;
    _subCollisionState.vz = state.vz;
    _subCollisionState.collided = false;
    _subCollisionState.impactSpeed = 0;

    ctx.sweepObstacleCollision(startX, startY, startZ, _subCollisionState);

    state.x = clamp(_subCollisionState.x, minX, maxX);
    state.y = _subCollisionState.y;
    state.z = clamp(_subCollisionState.z, minZ, maxZ);
    state.vx = _subCollisionState.vx;
    state.vy = _subCollisionState.vy;
    state.vz = _subCollisionState.vz;
    maxImpact = _subCollisionState.impactSpeed;
  } else {
    const substeps = ctx.sweepObstacleCollision ? rawSubsteps : Math.min(256, rawSubsteps);
    const subDt = dt / substeps;

    for (let s = 0; s < substeps; s++) {
      const prevSubY = state.y;
      let nextSubX = state.x + state.vx * subDt;
      let nextSubY = state.y + state.vy * subDt;
      let nextSubZ = state.z + state.vz * subDt;

      if (nextSubX < minX) {
        nextSubX = minX;
        if (state.vx < 0) state.vx = 0;
      } else if (nextSubX > maxX) {
        nextSubX = maxX;
        if (state.vx > 0) state.vx = 0;
      }
      if (nextSubZ < minZ) {
        nextSubZ = minZ;
        if (state.vz < 0) state.vz = 0;
      } else if (nextSubZ > maxZ) {
        nextSubZ = maxZ;
        if (state.vz > 0) state.vz = 0;
      }

      if (ctx.resolveObstacleCollision) {
        _subCollisionState.x = nextSubX;
        _subCollisionState.y = nextSubY;
        _subCollisionState.z = nextSubZ;
        _subCollisionState.vx = state.vx;
        _subCollisionState.vy = state.vy;
        _subCollisionState.vz = state.vz;
        _subCollisionState.collided = false;
        _subCollisionState.impactSpeed = 0;

        ctx.resolveObstacleCollision(_subCollisionState, prevSubY);

        nextSubX = clamp(_subCollisionState.x, minX, maxX);
        nextSubY = _subCollisionState.y;
        nextSubZ = clamp(_subCollisionState.z, minZ, maxZ);
        state.vx = _subCollisionState.vx;
        state.vy = _subCollisionState.vy;
        state.vz = _subCollisionState.vz;
        if (_subCollisionState.impactSpeed > maxImpact) {
          maxImpact = _subCollisionState.impactSpeed;
        }
      }

      state.x = nextSubX;
      state.y = nextSubY;
      state.z = nextSubZ;
    }
  }

  // 6. Local-terrain 1500m AGL ceiling + safe/hard landing touchdown resolution
  const postSupportY = ctx.sampleSupportElevation(state.x, state.z, state.y);
  const maxAllowedY = postSupportY + HELI_MAX_AGL_M;

  if (state.y > maxAllowedY) {
    if (state.y - maxAllowedY <= 1.2) {
      state.y = maxAllowedY;
      if (state.vy > 0) state.vy = 0;
    } else {
      // Flying horizontally off a mountain ridge toward lower valley terrain: settle smoothly down
      state.y = Math.max(maxAllowedY, state.y - Math.min(24.0, (state.y - maxAllowedY) * 1.8) * dt);
      if (state.vy > 0) state.vy = 0;
    }
    if (state.hoverTargetY > maxAllowedY) {
      state.hoverTargetY = maxAllowedY;
    }
  }

  if (state.y <= postSupportY) {
    const sinkRate = -preTouchdownVy;
    if (isAirborneNow && sinkRate >= 3.6) {
      maxImpact = Math.max(maxImpact, sinkRate * 0.9);
    }
    state.y = postSupportY;
    if (state.vy < 0) {
      state.vy = 0;
    }
    state.hoverHoldActive = false;
    state.hoverTargetY = postSupportY;
    state.airborne = false;
    state.agl = 0;
  } else {
    state.airborne = state.y - postSupportY > 0.06;
    state.agl = state.y - postSupportY;
  }

  state.ceilingWarning =
    state.agl >= HELI_MAX_AGL_M - 1.5
      ? 'max'
      : state.agl >= HELI_CEILING_CAUTION_AGL_M
        ? 'caution'
        : 'none';
  state.highSinkWarning = state.airborne && state.agl < 22.0 && state.vy < -4.2;
  state.lastImpactSpeed = maxImpact;

  // 7. Derived speeds
  state.forwardSpeed = state.vx * sinYaw + state.vz * cosYaw;
  state.horizontalSpeed = Math.hypot(state.vx, state.vz);
  state.totalSpeed = Math.hypot(state.horizontalSpeed, state.vy);
}
