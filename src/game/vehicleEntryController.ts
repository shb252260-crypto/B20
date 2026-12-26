import * as THREE from 'three';
import { ColliderBox } from '../types/game';
import { PlayerRig } from './playerTypes';
import { VehicleRig } from './vehicleTypes';
import {
  findSafeExitPosition,
  getGroundElevation,
  resolveCircleColliders,
  resolvePlayerVsCar,
  WorldBounds,
} from './physics';
import { getWaterSurfaceElevation } from './terrainField';

function getFootOrSwimElevation(
  x: number,
  z: number,
  refY?: number
): { y: number; inDeepWater: boolean } {
  const groundY = getGroundElevation(x, z, refY);
  const waterY = getWaterSurfaceElevation(x, z, groundY);
  const waterDepth = waterY !== null ? Math.max(0, waterY - groundY) : 0;
  if (waterY !== null && waterDepth > 0.78) {
    return { y: Math.max(groundY, waterY - 1.18), inDeepWater: true };
  }
  return { y: groundY, inDeepWater: false };
}

export type VehicleTransitionState =
  | { kind: 'idle' }
  | {
      kind: 'entering';
      step:
        | 'approach'
        | 'position'
        | 'reach_handle'
        | 'open_door'
        | 'enter_vehicle'
        | 'sit_align'
        | 'close_door';
      vehicleIndex: number;
      timer: number;
      duration: number;
      waypoints: Array<{ x: number; z: number }>;
      waypointIndex: number;
      startX: number;
      startY: number;
      startZ: number;
      startYaw: number;
      standX: number;
      standY: number;
      standZ: number;
      standYaw: number;
      seatWorldPos: THREE.Vector3;
      doorSoundPlayed: boolean;
    }
  | {
      kind: 'exiting';
      step:
        | 'stop_car'
        | 'open_door'
        | 'exit_vehicle'
        | 'stand_ground'
        | 'close_door';
      vehicleIndex: number;
      timer: number;
      duration: number;
      seatWorldPos: THREE.Vector3;
      exitX: number;
      exitY: number;
      exitZ: number;
      exitYaw: number;
      doorSoundPlayed: boolean;
    };

export interface EntryVehicleProxy {
  rig: VehicleRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  steerAngle: number;
}

export interface EntryPlayerState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  velX: number;
  velZ: number;
  jumpOffset: number;
  jumpVelY: number;
}

const _tmpStandWorld = new THREE.Vector3();
const _tmpSeatWorld = new THREE.Vector3();
const _tmpHandleWorld = new THREE.Vector3();

function shortestAngleDiff(from: number, to: number): number {
  let diff = to - from;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function smoothstep(t: number): number {
  const c = THREE.MathUtils.clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * Generates collision-free waypoints around the target vehicle so the player
 * walks smoothly around the hood/trunk instead of clipping through the car body.
 */
function buildApproachWaypoints(
  px: number,
  pz: number,
  car: EntryVehicleProxy,
  standX: number,
  standZ: number,
  colliders: ColliderBox[],
  worldLimit: number | WorldBounds,
  houseDoorOpen: boolean
): Array<{ x: number; z: number }> {
  const cos = Math.cos(car.yaw);
  const sin = Math.sin(car.yaw);
  const dx = px - car.x;
  const dz = pz - car.z;
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;

  const toWorld = (lx: number, lz: number) => {
    const rawX = car.x + lx * cos + lz * sin;
    const rawZ = car.z - lx * sin + lz * cos;
    const res = resolveCircleColliders(rawX, rawZ, 0.38, colliders, worldLimit, houseDoorOpen);
    return { x: res.x, z: res.z };
  };

  // Already on driver side with clear line of sight
  if (localX >= 0.92 && Math.abs(localZ) < 2.9) {
    return [{ x: standX, z: standZ }];
  }

  const waypoints: Array<{ x: number; z: number }> = [];
  // Route cleanly around whichever end (front +Z or rear -Z) is closer
  const goRear = localZ <= 0.15;
  const endZ = goRear ? -2.95 : 2.95;

  if (localX < 0.0) {
    const sideX = localX < -1.1 ? Math.max(localX, -1.75) : -1.55;
    waypoints.push(toWorld(sideX, endZ));
  }
  waypoints.push(toWorld(1.65, endZ));
  waypoints.push({ x: standX, z: standZ });
  return waypoints;
}

export class VehicleEntryController {
  private state: VehicleTransitionState = { kind: 'idle' };

  public isActive(): boolean {
    return this.state.kind !== 'idle';
  }

  public getState(): VehicleTransitionState {
    return this.state;
  }

  public cancel(scene: THREE.Scene, playerRig: PlayerRig, vehicles: EntryVehicleProxy[]): void {
    if (this.state.kind === 'idle') return;
    const v = vehicles[this.state.vehicleIndex];
    if (v) {
      v.rig.setDriverDoorProgress?.(null);
      v.rig.setDoorsOpen(false);
    }
    playerRig.setInteractionPose?.(null);
    if (playerRig.root.parent !== scene) {
      scene.add(playerRig.root);
    }
    this.state = { kind: 'idle' };
  }

  public startEntry(
    vehicleIndex: number,
    vehicles: EntryVehicleProxy[],
    player: EntryPlayerState,
    colliders: ColliderBox[],
    worldLimit: number | WorldBounds,
    houseDoorOpen: boolean
  ): boolean {
    if (this.state.kind !== 'idle') return false;
    const car = vehicles[vehicleIndex];
    if (!car) return false;

    car.rig.root.updateMatrixWorld(true);
    car.rig.driverEntryStandAnchor.getWorldPosition(_tmpStandWorld);
    car.rig.driverSeatAnchor.getWorldPosition(_tmpSeatWorld);

    // Ensure standing position beside driver door clears nearby static walls/trees/bridge rails
    const safeStand = resolveCircleColliders(
      _tmpStandWorld.x,
      _tmpStandWorld.z,
      0.32,
      colliders,
      worldLimit,
      houseDoorOpen,
      car.y
    );
    const standY = getFootOrSwimElevation(safeStand.x, safeStand.z, car.y).y;
    // Face inward & slightly forward toward the driver door handle
    const standYaw = car.yaw - Math.PI * 0.42;

    const waypoints = buildApproachWaypoints(
      player.x,
      player.z,
      car,
      safeStand.x,
      safeStand.z,
      colliders,
      worldLimit,
      houseDoorOpen
    );

    // Keep vehicle stationary while boarding
    car.speed = 0;
    car.rig.setDoorsOpen(false);
    car.rig.setDriverDoorProgress?.(0);

    player.jumpOffset = 0;
    player.jumpVelY = 0;

    this.state = {
      kind: 'entering',
      step: 'approach',
      vehicleIndex,
      timer: 0,
      duration: 2.2,
      waypoints,
      waypointIndex: 0,
      startX: player.x,
      startY: player.y,
      startZ: player.z,
      startYaw: player.yaw,
      standX: safeStand.x,
      standY,
      standZ: safeStand.z,
      standYaw,
      seatWorldPos: _tmpSeatWorld.clone(),
      doorSoundPlayed: false,
    };
    return true;
  }

  public startExit(
    vehicleIndex: number,
    vehicles: EntryVehicleProxy[],
    colliders: ColliderBox[],
    worldLimit: number | WorldBounds,
    houseDoorOpen: boolean
  ): boolean {
    if (this.state.kind !== 'idle') return false;
    const car = vehicles[vehicleIndex];
    if (!car) return false;

    car.rig.root.updateMatrixWorld(true);
    car.rig.driverSeatAnchor.getWorldPosition(_tmpSeatWorld);
    car.rig.driverEntryStandAnchor.getWorldPosition(_tmpStandWorld);

    // Prefer standing cleanly beside the driver's door if unobstructed; otherwise use safe fallback
    const otherCars = vehicles
      .filter((_, idx) => idx !== vehicleIndex)
      .map((other) => ({ x: other.x, z: other.z, yaw: other.yaw }));

    const standCheck = resolveCircleColliders(
      _tmpStandWorld.x,
      _tmpStandWorld.z,
      0.42,
      colliders,
      worldLimit,
      houseDoorOpen,
      car.y
    );
    let blockedByCar = false;
    for (const oc of otherCars) {
      const vs = resolvePlayerVsCar(standCheck.x, standCheck.z, 0.42, oc.x, oc.z, oc.yaw);
      if (Math.hypot(vs.x - standCheck.x, vs.z - standCheck.z) > 0.02) {
        blockedByCar = true;
        break;
      }
    }

    const exitPos =
      !standCheck.collided && !blockedByCar
        ? { x: standCheck.x, z: standCheck.z }
        : findSafeExitPosition(
            car.x,
            car.z,
            car.yaw,
            colliders,
            otherCars,
            worldLimit,
            houseDoorOpen,
            car.y
          );

    const exitSurface = getFootOrSwimElevation(exitPos.x, exitPos.z, car.y);
    const exitY = exitSurface.y;

    this.state = {
      kind: 'exiting',
      step: Math.abs(car.speed) > 1.2 ? 'stop_car' : 'open_door',
      vehicleIndex,
      timer: 0,
      duration: Math.abs(car.speed) > 1.2 ? 0.6 : 0.42,
      seatWorldPos: _tmpSeatWorld.clone(),
      exitX: exitPos.x,
      exitY,
      exitZ: exitPos.z,
      exitYaw: car.yaw,
      doorSoundPlayed: false,
    };
    return true;
  }

  public update(
    dt: number,
    scene: THREE.Scene,
    playerRig: PlayerRig,
    player: EntryPlayerState,
    vehicles: EntryVehicleProxy[],
    callbacks: {
      onFootstep: () => void;
      onDoorSound: (opening: boolean) => void;
      onEnteredCar: (vehicleIndex: number) => void;
      onExitedCar: () => void;
    }
  ): void {
    if (this.state.kind === 'idle') return;

    if (this.state.kind === 'entering') {
      const s = this.state;
      const car = vehicles[s.vehicleIndex];
      if (!car) {
        this.cancel(scene, playerRig, vehicles);
        return;
      }

      // Refresh world anchors in case vehicle settled slightly on suspension
      car.speed = 0;
      car.rig.root.updateMatrixWorld(true);
      car.rig.driverSeatAnchor.getWorldPosition(s.seatWorldPos);

      if (s.step === 'approach') {
        s.timer += dt;
        const target = s.waypoints[s.waypointIndex] ?? { x: s.standX, z: s.standZ };
        const dx = target.x - player.x;
        const dz = target.z - player.z;
        const dist = Math.hypot(dx, dz);

        const walkSpeed = playerRig.movementProfile.walkSpeed * 1.35;
        if (dist <= 0.1 || s.timer > 5.5) {
          if (s.waypointIndex < s.waypoints.length - 1 && s.timer <= 5.5) {
            s.waypointIndex++;
          } else {
            player.x = s.standX;
            player.z = s.standZ;
            const nextSurf = getFootOrSwimElevation(player.x, player.z, car.y);
            player.y = nextSurf.y;
            player.velX = 0;
            player.velZ = 0;
            s.step = 'position';
            s.timer = 0;
            s.duration = 0.2;
            s.startYaw = player.yaw;
          }
        } else {
          const stepDist = Math.min(dist, walkSpeed * dt);
          const vx = (dx / dist) * walkSpeed;
          const vz = (dz / dist) * walkSpeed;
          player.x += (dx / dist) * stepDist;
          player.z += (dz / dist) * stepDist;
          const surf = getFootOrSwimElevation(player.x, player.z, player.y);
          player.y = THREE.MathUtils.damp(
            player.y,
            surf.y,
            20,
            dt
          );
          player.velX = vx;
          player.velZ = vz;

          const moveYaw = Math.atan2(dx, dz);
          const diff = shortestAngleDiff(player.yaw, moveYaw);
          player.yaw += diff * (1 - Math.exp(-15 * dt));

          const anim = playerRig.updateAnimation(walkSpeed, playerRig.movementProfile.runSpeed, 0, dt, {
            yawRate: diff / Math.max(dt, 0.001),
            swimFactor: surf.inDeepWater ? 1 : 0,
          });
          if (anim.footstepTriggered && !surf.inDeepWater) callbacks.onFootstep();
        }
        return;
      }

      if (s.step === 'position') {
        s.timer += dt;
        const t = smoothstep(s.timer / s.duration);
        const diff = shortestAngleDiff(s.startYaw, s.standYaw);
        player.yaw = s.startYaw + diff * t;
        player.x = THREE.MathUtils.damp(player.x, s.standX, 18, dt);
        player.z = THREE.MathUtils.damp(player.z, s.standZ, 18, dt);
        player.y = THREE.MathUtils.damp(player.y, s.standY, 22, dt);
        playerRig.updateAnimation(0, playerRig.movementProfile.runSpeed, 0, dt);

        if (s.timer >= s.duration) {
          player.yaw = s.standYaw;
          s.step = 'reach_handle';
          s.timer = 0;
          s.duration = 0.24;
        }
        return;
      }

      if (s.step === 'reach_handle') {
        s.timer += dt;
        const t = THREE.MathUtils.clamp(s.timer / s.duration, 0, 1);
        car.rig.driverHandleClosedAnchor.getWorldPosition(_tmpHandleWorld);
        playerRig.setInteractionPose?.({
          phase: 'reach_handle',
          progress: t,
          handleWorldPos: _tmpHandleWorld,
          seatingProfile: car.rig.seatingProfile,
        });
        playerRig.updateAnimation(0, playerRig.movementProfile.runSpeed, 0, dt);

        if (s.timer >= s.duration) {
          s.step = 'open_door';
          s.timer = 0;
          s.duration = 0.44;
          s.doorSoundPlayed = false;
        }
        return;
      }

      if (s.step === 'open_door') {
        s.timer += dt;
        const rawT = THREE.MathUtils.clamp(s.timer / s.duration, 0, 1);
        const t = smoothstep(rawT);

        if (!s.doorSoundPlayed) {
          s.doorSoundPlayed = true;
          callbacks.onDoorSound(true);
        }

        car.rig.setDriverDoorProgress?.(t);
        car.rig.driverHandlePivotAnchor.getWorldPosition(_tmpHandleWorld);
        playerRig.setInteractionPose?.({
          phase: 'open_door',
          progress: t,
          handleWorldPos: _tmpHandleWorld,
          seatingProfile: car.rig.seatingProfile,
        });
        playerRig.updateAnimation(0, playerRig.movementProfile.runSpeed, 0, dt);

        if (s.timer >= s.duration) {
          car.rig.setDriverDoorProgress?.(1);
          s.step = 'enter_vehicle';
          s.timer = 0;
          s.duration = 0.46;
          s.startX = player.x;
          s.startY = player.y;
          s.startZ = player.z;
          s.startYaw = player.yaw;
        }
        return;
      }

      if (s.step === 'enter_vehicle') {
        s.timer += dt;
        const t = smoothstep(s.timer / s.duration);
        car.rig.setDriverDoorProgress?.(1);

        // Smooth arc moving into open doorway toward driver seat + aligning yaw with car forward
        const arcOut = Math.sin(t * Math.PI) * 0.08;
        player.x = THREE.MathUtils.lerp(s.startX, s.seatWorldPos.x, t);
        player.y = THREE.MathUtils.lerp(s.startY, s.seatWorldPos.y, t) + arcOut * 0.4;
        player.z = THREE.MathUtils.lerp(s.startZ, s.seatWorldPos.z, t);
        player.yaw = s.startYaw + shortestAngleDiff(s.startYaw, car.yaw) * t;

        playerRig.setInteractionPose?.({
          phase: 'enter_step',
          progress: t,
          seatingProfile: car.rig.seatingProfile,
        });
        playerRig.updateAnimation(0, playerRig.movementProfile.runSpeed, 0, dt);

        if (s.timer >= s.duration) {
          // Attach cleanly to vehicle's calibrated driverSeatAnchor
          car.rig.driverSeatAnchor.add(playerRig.root);
          playerRig.root.position.set(0, 0, 0);
          playerRig.root.rotation.set(0, 0, 0);
          s.step = 'sit_align';
          s.timer = 0;
          s.duration = 0.24;
        }
        return;
      }

      if (s.step === 'sit_align') {
        s.timer += dt;
        const t = smoothstep(s.timer / s.duration);
        car.rig.setDriverDoorProgress?.(1);
        playerRig.setInteractionPose?.({
          phase: 'sit_settle',
          progress: t,
          seatingProfile: car.rig.seatingProfile,
        });
        playerRig.updateAnimation(0, playerRig.movementProfile.runSpeed, 0, dt);

        if (s.timer >= s.duration) {
          playerRig.setInteractionPose?.(null);
          playerRig.setSeatedPose(true, car.steerAngle, car.rig.seatingProfile);
          s.step = 'close_door';
          s.timer = 0;
          s.duration = 0.36;
          s.doorSoundPlayed = false;
        }
        return;
      }

      if (s.step === 'close_door') {
        s.timer += dt;
        const t = smoothstep(s.timer / s.duration);
        if (!s.doorSoundPlayed) {
          s.doorSoundPlayed = true;
          callbacks.onDoorSound(false);
        }
        car.rig.setDriverDoorProgress?.(1 - t);
        playerRig.setSeatedPose(true, car.steerAngle, car.rig.seatingProfile);

        if (s.timer >= s.duration) {
          car.rig.setDriverDoorProgress?.(null);
          car.rig.setDoorsOpen(false);
          const idx = s.vehicleIndex;
          this.state = { kind: 'idle' };
          callbacks.onEnteredCar(idx);
        }
        return;
      }
    }

    // EXITING SEQUENCE
    if (this.state.kind === 'exiting') {
      const s = this.state;
      const car = vehicles[s.vehicleIndex];
      if (!car) {
        this.cancel(scene, playerRig, vehicles);
        return;
      }

      car.rig.root.updateMatrixWorld(true);
      car.rig.driverSeatAnchor.getWorldPosition(s.seatWorldPos);

      if (s.step === 'stop_car') {
        s.timer += dt;
        car.speed *= Math.exp(-9 * dt);
        if (Math.abs(car.speed) < 0.25 || s.timer >= s.duration) {
          car.speed = 0;
          s.step = 'open_door';
          s.timer = 0;
          s.duration = 0.4;
          s.doorSoundPlayed = false;
        }
        playerRig.setSeatedPose(true, car.steerAngle, car.rig.seatingProfile);
        return;
      }

      if (s.step === 'open_door') {
        s.timer += dt;
        const t = smoothstep(s.timer / s.duration);
        car.speed = 0;
        if (!s.doorSoundPlayed) {
          s.doorSoundPlayed = true;
          callbacks.onDoorSound(true);
        }
        car.rig.setDriverDoorProgress?.(t);
        playerRig.setSeatedPose(true, car.steerAngle, car.rig.seatingProfile);

        if (s.timer >= s.duration) {
          car.rig.setDriverDoorProgress?.(1);
          // Detach back to world scene cleanly from exact seat world coordinates
          scene.add(playerRig.root);
          player.x = s.seatWorldPos.x;
          player.y = s.seatWorldPos.y;
          player.z = s.seatWorldPos.z;
          player.yaw = car.yaw;
          playerRig.root.position.set(player.x, player.y, player.z);
          playerRig.root.rotation.set(0, player.yaw, 0);
          playerRig.setSeatedPose(false);
          s.step = 'exit_vehicle';
          s.timer = 0;
          s.duration = 0.44;
        }
        return;
      }

      if (s.step === 'exit_vehicle') {
        s.timer += dt;
        const t = smoothstep(s.timer / s.duration);
        car.speed = 0;
        car.rig.setDriverDoorProgress?.(1);

        player.x = THREE.MathUtils.lerp(s.seatWorldPos.x, s.exitX, t);
        player.y = THREE.MathUtils.lerp(s.seatWorldPos.y, s.exitY, t);
        player.z = THREE.MathUtils.lerp(s.seatWorldPos.z, s.exitZ, t);
        player.yaw = car.yaw + shortestAngleDiff(car.yaw, s.exitYaw) * t;

        playerRig.setInteractionPose?.({
          phase: 'exit_step',
          progress: t,
          seatingProfile: car.rig.seatingProfile,
        });
        playerRig.updateAnimation(0, playerRig.movementProfile.runSpeed, 0, dt);

        if (s.timer >= s.duration) {
          s.step = 'stand_ground';
          s.timer = 0;
          s.duration = 0.2;
        }
        return;
      }

      if (s.step === 'stand_ground') {
        s.timer += dt;
        const t = smoothstep(s.timer / s.duration);
        player.x = s.exitX;
        player.y = s.exitY;
        player.z = s.exitZ;
        player.yaw = s.exitYaw;

        const exitSurf = getFootOrSwimElevation(s.exitX, s.exitZ, s.exitY);
        playerRig.setInteractionPose?.({
          phase: 'exit_stand',
          progress: t,
          seatingProfile: car.rig.seatingProfile,
        });
        playerRig.updateAnimation(0, playerRig.movementProfile.runSpeed, 0, dt, {
          swimFactor: exitSurf.inDeepWater ? t : 0,
        });

        if (s.timer >= s.duration) {
          playerRig.setInteractionPose?.(null);
          playerRig.setSeatedPose(false);
          s.step = 'close_door';
          s.timer = 0;
          s.duration = 0.38;
          s.doorSoundPlayed = false;
        }
        return;
      }

      if (s.step === 'close_door') {
        s.timer += dt;
        const t = smoothstep(s.timer / s.duration);
        if (!s.doorSoundPlayed) {
          s.doorSoundPlayed = true;
          callbacks.onDoorSound(false);
        }
        car.rig.setDriverDoorProgress?.(1 - t);
        const exitSurf = getFootOrSwimElevation(s.exitX, s.exitZ, s.exitY);
        playerRig.updateAnimation(0, playerRig.movementProfile.runSpeed, 0, dt, {
          swimFactor: exitSurf.inDeepWater ? 1 : 0,
        });

        if (s.timer >= s.duration) {
          car.rig.setDriverDoorProgress?.(null);
          car.rig.setDoorsOpen(false);
          player.velX = 0;
          player.velZ = 0;
          player.jumpOffset = 0;
          player.jumpVelY = 0;
          this.state = { kind: 'idle' };
          callbacks.onExitedCar();
        }
        return;
      }
    }
  }
}
