import { ColliderBox } from '../types/game';
import { evaluateBridgeDeckY, type BridgeSpec, type OrientedBarrier } from './bridges';
import { HOUSE_BOUNDS } from './houseBuilder';
import { PARK_TERRACE_HEIGHT } from './worldBuilder';
import {
  getTerrainHeight,
  getTerrainRegionName,
  getWaterSurfaceElevation,
  WorldBounds,
} from './terrainField';
import type { VegetationObstacle } from './vegetationSystem';

export type { WorldBounds };

const SIDEWALK_HEIGHT = 0.14;
const ROAD_CENTERS = [-48, 0, 48];
const ROAD_HALF = 6.0;

/** Confirmed user maximum driveable mountain slope: 45 degrees (tan(45°) = 1.0) */
export const MAX_VEHICLE_CLIMB_SLOPE_TAN = 1.0;

export type RenderedTerrainSampler = (x: number, z: number) => number | null;
export type BridgeDeckSampler = (x: number, z: number, refY?: number) => number | null;
export type VegetationObstacleQuery = (
  x: number,
  z: number,
  radius: number,
  out: VegetationObstacle[]
) => void;

let activeRenderedTerrainSampler: RenderedTerrainSampler | null = null;
let activeBridgeDeckSampler: BridgeDeckSampler | null = null;
let activeOrientedBarriers: OrientedBarrier[] = [];
let activeBridgeSpecs: BridgeSpec[] = [];

export function setRenderedTerrainSampler(sampler: RenderedTerrainSampler | null): void {
  activeRenderedTerrainSampler = sampler;
}

export function setBridgePhysicsIntegration(
  sampler: BridgeDeckSampler | null,
  barriers: OrientedBarrier[] = [],
  bridges: BridgeSpec[] = []
): void {
  activeBridgeDeckSampler = sampler;
  activeOrientedBarriers = barriers;
  activeBridgeSpecs = bridges;
}

export function getSynchronizedTerrainHeight(x: number, z: number): number {
  if (activeRenderedTerrainSampler) {
    const meshY = activeRenderedTerrainSampler(x, z);
    if (meshY !== null) {
      return meshY;
    }
  }
  return getTerrainHeight(x, z);
}

function normalizeWorldBounds(limit: number | WorldBounds): WorldBounds {
  if (typeof limit === 'number') {
    return { minX: -limit, maxX: limit, minZ: -limit, maxZ: limit };
  }
  return limit;
}

/**
 * Checks whether (x, z) is inside the furnished Modern House interior.
 */
export function isPointInsideHouse(x: number, z: number): boolean {
  return (
    x >= HOUSE_BOUNDS.minX + 0.15 &&
    x <= HOUSE_BOUNDS.maxX - 0.15 &&
    z >= HOUSE_BOUNDS.minZ + 0.1 &&
    z <= HOUSE_BOUNDS.maxZ - 0.15
  );
}

/**
 * Returns exact ground Y elevation at (x, z) so player shoes and car tires
 * sit flush on Test Town roads (0.0), sidewalks (0.14), park terrace (0.46),
 * house floor (0.28), bridge decks (when refY is above underside), and 10km terrain.
 */
export function getGroundElevation(x: number, z: number, refY?: number): number {
  if (
    x >= HOUSE_BOUNDS.minX &&
    x <= HOUSE_BOUNDS.maxX &&
    z >= HOUSE_BOUNDS.minZ &&
    z <= HOUSE_BOUNDS.maxZ
  ) {
    return HOUSE_BOUNDS.floorY;
  }

  if (
    x >= HOUSE_BOUNDS.porchMinX &&
    x <= HOUSE_BOUNDS.porchMaxX &&
    z >= HOUSE_BOUNDS.porchMinZ &&
    z <= HOUSE_BOUNDS.porchMaxZ
  ) {
    return HOUSE_BOUNDS.porchY;
  }

  // Civic Park Elevated Terrace (x: 9.5..38.5, z: -38.5..-9.5) + 4 Cardinal Stairways
  const parkCx = 24;
  const parkCz = -24;
  const parkHalf = 14.5;
  if (
    x >= parkCx - parkHalf &&
    x <= parkCx + parkHalf &&
    z >= parkCz - parkHalf &&
    z <= parkCz + parkHalf
  ) {
    return PARK_TERRACE_HEIGHT;
  }
  const stairDepth = 1.65;
  const stairHalfW = 2.1;
  // North & South stairs
  if (Math.abs(x - parkCx) <= stairHalfW) {
    if (z >= parkCz - parkHalf - stairDepth && z < parkCz - parkHalf) {
      const t = (z - (parkCz - parkHalf - stairDepth)) / stairDepth;
      return SIDEWALK_HEIGHT + t * (PARK_TERRACE_HEIGHT - SIDEWALK_HEIGHT);
    }
    if (z > parkCz + parkHalf && z <= parkCz + parkHalf + stairDepth) {
      const t = (parkCz + parkHalf + stairDepth - z) / stairDepth;
      return SIDEWALK_HEIGHT + t * (PARK_TERRACE_HEIGHT - SIDEWALK_HEIGHT);
    }
  }
  // West & East stairs
  if (Math.abs(z - parkCz) <= stairHalfW) {
    if (x >= parkCx - parkHalf - stairDepth && x < parkCx - parkHalf) {
      const t = (x - (parkCx - parkHalf - stairDepth)) / stairDepth;
      return SIDEWALK_HEIGHT + t * (PARK_TERRACE_HEIGHT - SIDEWALK_HEIGHT);
    }
    if (x > parkCx + parkHalf && x <= parkCx + parkHalf + stairDepth) {
      const t = (parkCx + parkHalf + stairDepth - x) / stairDepth;
      return SIDEWALK_HEIGHT + t * (PARK_TERRACE_HEIGHT - SIDEWALK_HEIGHT);
    }
  }

  // Outside the Test Town asphalt deck ([-112..+112]): query rendered 10km terrain + bridges
  if (Math.abs(x) > 112 || Math.abs(z) > 112) {
    const terrainY = getSynchronizedTerrainHeight(x, z);
    if (activeBridgeDeckSampler) {
      const bridgeY = activeBridgeDeckSampler(x, z, refY);
      if (bridgeY !== null) {
        return Math.max(terrainY, bridgeY);
      }
    }
    return terrainY;
  }

  // Outer perimeter grass apron between sidewalk blocks (106) and edge of town slab (112)
  if (Math.abs(x) > 106 || Math.abs(z) > 106) {
    for (const rc of ROAD_CENTERS) {
      if (Math.abs(x - rc) <= ROAD_HALF || Math.abs(z - rc) <= ROAD_HALF) {
        return 0.0;
      }
    }
    return -0.05;
  }

  for (const rc of ROAD_CENTERS) {
    if (Math.abs(x - rc) <= ROAD_HALF || Math.abs(z - rc) <= ROAD_HALF) {
      return 0.0;
    }
  }

  // Open corner parking lot in SE block
  if (x >= 10.5 && x <= 29 && z >= 10.5 && z <= 42) {
    return 0.0;
  }

  return SIDEWALK_HEIGHT;
}

/**
 * Returns human-readable neighborhood or geographical region name based on position.
 */
export function getDistrictName(x: number, z: number): string {
  if (Math.abs(x) <= 114 && Math.abs(z) <= 114) {
    if (isPointInsideHouse(x, z)) return 'Modern Villa (Interior)';
    if (x >= 14 && x <= 34 && z >= 58 && z <= 86) return 'Modern Villa';
    if (z > 95) return 'Harbor Promenade';
    if (x >= 6 && x <= 44 && z >= -44 && z <= -6) return 'Civic Fountain Park';
    if (x >= 6 && x <= 44 && z >= 6 && z <= 44) return 'Southside Plaza';
    if (x < -6 && z < -6) return 'Financial Core';
    if (x < -6 && z >= 6) return 'Tech Loft District';
    return 'Test Town Avenue';
  }
  return getTerrainRegionName(x, z);
}

/**
 * Computes rendered-surface slope tangent & gradient at (x, z) so collision and climbing
 * match the exact rendered triangles.
 */
export function getGroundSlope(
  x: number,
  z: number,
  step = 1.25,
  refY?: number
): { slopeTan: number; gradX: number; gradZ: number } {
  const hL = getGroundElevation(x - step, z, refY);
  const hR = getGroundElevation(x + step, z, refY);
  const hD = getGroundElevation(x, z - step, refY);
  const hU = getGroundElevation(x, z + step, refY);
  const gradX = (hR - hL) / (2 * step);
  const gradZ = (hU - hD) / (2 * step);
  return {
    slopeTan: Math.hypot(gradX, gradZ),
    gradX,
    gradZ,
  };
}

/**
 * Geometry-driven player movement resolver over 10km terrain, bridges, shallow water,
 * deep swim water, and riverbank/shoreline climbing.
 */
export function resolvePlayerTerrainMovement(
  prevX: number,
  prevZ: number,
  nextX: number,
  nextZ: number,
  isInWaterOrShore: boolean,
  refY?: number
): { x: number; z: number; blocked: boolean; waterDepth: number; waterSurfaceY: number | null } {
  const nextY = getGroundElevation(nextX, nextZ, refY);
  const waterSurfaceY = getWaterSurfaceElevation(nextX, nextZ, nextY);
  const waterDepth = waterSurfaceY !== null ? Math.max(0, waterSurfaceY - nextY) : 0;

  if (Math.abs(nextX) <= 112 && Math.abs(nextZ) <= 112) {
    return { x: nextX, z: nextZ, blocked: false, waterDepth, waterSurfaceY };
  }

  const prevY = getGroundElevation(prevX, prevZ, refY);
  const { slopeTan, gradX, gradZ } = getGroundSlope(nextX, nextZ, 1.0, refY);

  // Near shorelines / riverbanks, allow climbing out cleanly up to sheer vertical faces (~58 deg);
  // on high inland mountains, naturally limit sheer rock cliffs (> ~48 deg) with tangential slide.
  const climbLimitTan = isInWaterOrShore || waterDepth > 0 ? 1.6 : 1.12;
  if (slopeTan > climbLimitTan && nextY > prevY + 0.03) {
    const moveX = nextX - prevX;
    const moveZ = nextZ - prevZ;
    const gradLen = Math.hypot(gradX, gradZ) || 1;
    const nx = gradX / gradLen;
    const nz = gradZ / gradLen;
    const dot = moveX * nx + moveZ * nz;
    if (dot > 0) {
      const slidX = prevX + (moveX - nx * dot);
      const slidZ = prevZ + (moveZ - nz * dot);
      const slidSlope = getGroundSlope(slidX, slidZ, 1.0, refY).slopeTan;
      const slidY = getGroundElevation(slidX, slidZ, refY);
      if (slidSlope <= climbLimitTan * 1.15 || slidY <= prevY + 0.04) {
        const slidWater = getWaterSurfaceElevation(slidX, slidZ, slidY);
        return {
          x: slidX,
          z: slidZ,
          blocked: true,
          waterDepth: slidWater !== null ? Math.max(0, slidWater - slidY) : 0,
          waterSurfaceY: slidWater,
        };
      }
      const prevWater = getWaterSurfaceElevation(prevX, prevZ, prevY);
      return {
        x: prevX,
        z: prevZ,
        blocked: true,
        waterDepth: prevWater !== null ? Math.max(0, prevWater - prevY) : 0,
        waterSurfaceY: prevWater,
      };
    }
  }

  return { x: nextX, z: nextZ, blocked: false, waterDepth, waterSurfaceY };
}

/**
 * Resolves vehicle cliff deflection ONLY above the confirmed 45-degree mountain limit (slopeTan > 1.0)
 * using smooth tangential sliding & downhill pushback—never blocking water entry or <=45° climbs.
 */
export function resolveVehicleTerrainCliff(
  prevX: number,
  prevZ: number,
  nextX: number,
  nextZ: number,
  maxClimbSlopeTan = MAX_VEHICLE_CLIMB_SLOPE_TAN,
  refY?: number
): { x: number; z: number; deflected: boolean; slopeTan: number; gradX: number; gradZ: number } {
  if (Math.abs(nextX) <= 112 && Math.abs(nextZ) <= 112) {
    return { x: nextX, z: nextZ, deflected: false, slopeTan: 0, gradX: 0, gradZ: 0 };
  }

  const prevY = getGroundElevation(prevX, prevZ, refY);
  const nextY = getGroundElevation(nextX, nextZ, refY);
  const { slopeTan, gradX, gradZ } = getGroundSlope(nextX, nextZ, 1.45, refY);

  if (slopeTan > maxClimbSlopeTan + 0.06 && nextY > prevY + 0.015) {
    const moveX = nextX - prevX;
    const moveZ = nextZ - prevZ;
    const gradLen = Math.hypot(gradX, gradZ) || 1;
    const nx = gradX / gradLen;
    const nz = gradZ / gradLen;
    const uphillDot = moveX * nx + moveZ * nz;
    if (uphillDot > 0) {
      // Project motion tangentially along the cliff contour and allow slight downhill yield
      const overFactor = Math.min(1, (slopeTan - maxClimbSlopeTan) / 0.35);
      const slidX = prevX + (moveX - nx * uphillDot * (0.85 + 0.15 * overFactor));
      const slidZ = prevZ + (moveZ - nz * uphillDot * (0.85 + 0.15 * overFactor));
      const slidY = getGroundElevation(slidX, slidZ, refY);
      const slidSlope = getGroundSlope(slidX, slidZ, 1.45, refY).slopeTan;
      if (slidSlope <= maxClimbSlopeTan + 0.12 || slidY <= prevY + 0.02) {
        return { x: slidX, z: slidZ, deflected: true, slopeTan, gradX, gradZ };
      }
      return { x: prevX, z: prevZ, deflected: true, slopeTan, gradX, gradZ };
    }
  }

  return { x: nextX, z: nextZ, deflected: false, slopeTan, gradX, gradZ };
}

/**
 * Resolves a 2D circle against AABB building/wall/furniture colliders, oriented bridge
 * guardrails/piers (respecting actorY height), and the asymmetric 10km world perimeter.
 */
export function resolveCircleColliders(
  x: number,
  z: number,
  radius: number,
  colliders: ColliderBox[],
  worldLimit: number | WorldBounds,
  houseDoorOpen = false,
  actorY?: number
): { x: number; z: number; collided: boolean } {
  const bounds = normalizeWorldBounds(worldLimit);
  let nx = Math.max(bounds.minX, Math.min(bounds.maxX, x));
  let nz = Math.max(bounds.minZ, Math.min(bounds.maxZ, z));
  let collided = nx !== x || nz !== z;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (b.isDoor && houseDoorOpen) continue;

      const closestX = Math.max(b.minX, Math.min(nx, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(nz, b.maxZ));

      const dx = nx - closestX;
      const dz = nz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        collided = true;
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          nx += (dx / dist) * overlap;
          nz += (dz / dist) * overlap;
        } else {
          const penLeft = Math.abs(nx - b.minX);
          const penRight = Math.abs(b.maxX - nx);
          const penTop = Math.abs(nz - b.minZ);
          const penBot = Math.abs(b.maxZ - nz);
          const minPen = Math.min(penLeft, penRight, penTop, penBot);
          if (minPen === penLeft) nx = b.minX - radius;
          else if (minPen === penRight) nx = b.maxX + radius;
          else if (minPen === penTop) nz = b.minZ - radius;
          else nz = b.maxZ + radius;
        }
      }
    }

    for (let i = 0; i < activeOrientedBarriers.length; i++) {
      const ob = activeOrientedBarriers[i];
      if (actorY !== undefined && (actorY + 1.55 < ob.minY || actorY > ob.maxY)) {
        continue;
      }

      const cos = Math.cos(ob.yaw);
      const sin = Math.sin(ob.yaw);
      const relX = nx - ob.cx;
      const relZ = nz - ob.cz;
      const localX = relX * cos - relZ * sin;
      const localZ = relX * sin + relZ * cos;

      const closestX = Math.max(-ob.halfW, Math.min(localX, ob.halfW));
      const closestZ = Math.max(-ob.halfL, Math.min(localZ, ob.halfL));
      const ldx = localX - closestX;
      const ldz = localZ - closestZ;
      const distSq = ldx * ldx + ldz * ldz;

      if (distSq < radius * radius) {
        collided = true;
        let fixedX = localX;
        let fixedZ = localZ;
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          fixedX += (ldx / dist) * push;
          fixedZ += (ldz / dist) * push;
        } else {
          const penX = ob.halfW - Math.abs(localX);
          const penZ = ob.halfL - Math.abs(localZ);
          if (penX < penZ) {
            fixedX = localX >= 0 ? ob.halfW + radius : -(ob.halfW + radius);
          } else {
            fixedZ = localZ >= 0 ? ob.halfL + radius : -(ob.halfL + radius);
          }
        }
        nx = ob.cx + fixedX * cos + fixedZ * sin;
        nz = ob.cz - fixedX * sin + fixedZ * cos;
      }
    }
  }

  return { x: nx, z: nz, collided };
}

/**
 * Fast analytical ray-vs-AABB camera obstruction resolver so the third-person camera
 * never clips through buildings or house walls.
 */
export function resolveCameraObstruction(
  originX: number,
  originY: number,
  originZ: number,
  desiredX: number,
  desiredY: number,
  desiredZ: number,
  colliders: ColliderBox[],
  houseDoorOpen: boolean
): { x: number; y: number; z: number } {
  const dx = desiredX - originX;
  const dy = desiredY - originY;
  const dz = desiredZ - originZ;

  let bestT = 1.0;

  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (!b.blocksCamera) continue;
    if (b.isDoor && houseDoorOpen) continue;

    const minY = b.minY ?? 0;
    const maxY = b.maxY ?? b.height;

    let tMin = 0.0;
    let tMax = 1.0;

    if (Math.abs(dx) < 1e-6) {
      if (originX < b.minX || originX > b.maxX) continue;
    } else {
      const inv = 1 / dx;
      let t1 = (b.minX - originX) * inv;
      let t2 = (b.maxX - originX) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }

    if (Math.abs(dy) < 1e-6) {
      if (originY < minY || originY > maxY) continue;
    } else {
      const inv = 1 / dy;
      let t1 = (minY - originY) * inv;
      let t2 = (maxY - originY) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }

    if (Math.abs(dz) < 1e-6) {
      if (originZ < b.minZ || originZ > b.maxZ) continue;
    } else {
      const inv = 1 / dz;
      let t1 = (b.minZ - originZ) * inv;
      let t2 = (b.maxZ - originZ) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }

    if (tMin > 0.02 && tMin < bestT) {
      bestT = tMin;
    }
  }

  const safeT = bestT < 1.0 ? Math.max(0.22, bestT - 0.08) : 1.0;

  return {
    x: originX + dx * safeT,
    y: originY + dy * safeT,
    z: originZ + dz * safeT,
  };
}

/**
 * Pushes on-foot player cleanly outside a vehicle's oriented bounding box.
 */
export function resolvePlayerVsCar(
  px: number,
  pz: number,
  pRadius: number,
  carX: number,
  carZ: number,
  carYaw: number
): { x: number; z: number } {
  const dx = px - carX;
  const dz = pz - carZ;
  const cos = Math.cos(carYaw);
  const sin = Math.sin(carYaw);

  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;

  const halfW = 1.02;
  const halfL = 2.38;

  const closestX = Math.max(-halfW, Math.min(localX, halfW));
  const closestZ = Math.max(-halfL, Math.min(localZ, halfL));

  const ldx = localX - closestX;
  const ldz = localZ - closestZ;
  const distSq = ldx * ldx + ldz * ldz;

  if (distSq >= pRadius * pRadius) {
    return { x: px, z: pz };
  }

  let fixedLocalX = localX;
  let fixedLocalZ = localZ;
  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    const push = pRadius - dist;
    fixedLocalX += (ldx / dist) * push;
    fixedLocalZ += (ldz / dist) * push;
  } else {
    fixedLocalX = localX >= 0 ? halfW + pRadius : -(halfW + pRadius);
  }

  return {
    x: carX + fixedLocalX * cos + fixedLocalZ * sin,
    z: carZ - fixedLocalX * sin + fixedLocalZ * cos,
  };
}

/**
 * Separates two vehicles using dual-circle hull approximation along each car's front/rear axles.
 */
export function resolveCarVsCar(
  ax: number,
  az: number,
  aYaw: number,
  bx: number,
  bz: number,
  bYaw: number
): { x: number; z: number; collided: boolean } {
  let nx = ax;
  let nz = az;
  let collided = false;

  const hullRadius = 1.08;
  const axleOff = 1.25;
  const aSin = Math.sin(aYaw);
  const aCos = Math.cos(aYaw);
  const bSin = Math.sin(bYaw);
  const bCos = Math.cos(bYaw);

  for (const sa of [-axleOff, axleOff]) {
    const acx = nx + aSin * sa;
    const acz = nz + aCos * sa;
    for (const sb of [-axleOff, axleOff]) {
      const bcx = bx + bSin * sb;
      const bcz = bz + bCos * sb;
      const dx = acx - bcx;
      const dz = acz - bcz;
      const distSq = dx * dx + dz * dz;
      const minDist = hullRadius * 2;
      if (distSq < minDist * minDist) {
        collided = true;
        const dist = Math.max(0.01, Math.sqrt(distSq));
        const push = minDist - dist;
        nx += (dx / dist) * push;
        nz += (dz / dist) * push;
      }
    }
  }

  return { x: nx, z: nz, collided };
}

/**
 * Finds a collision-free exit position immediately adjacent to the car (never teleporting far away).
 * Evaluates driver door, passenger door, rear, front, and near-door offsets, preferring dry or
 * shallow walkable ground & gentler bank slopes when available right next to the vehicle.
 */
export function findSafeExitPosition(
  carX: number,
  carZ: number,
  carYaw: number,
  colliders: ColliderBox[],
  otherCars: Array<{ x: number; z: number; yaw: number }>,
  worldLimit: number | WorldBounds,
  houseDoorOpen = false,
  carY?: number
): { x: number; z: number } {
  const cos = Math.cos(carYaw);
  const sin = Math.sin(carYaw);
  const candidates: Array<[number, number, number]> = [
    [1.82, 0.1, 0],     // Driver door (top priority when unobstructed & dry/shallow)
    [-1.82, 0.1, 0.25], // Passenger side
    [2.35, -0.45, 0.5], // Step slightly clear of butterfly/sedan door edge
    [-2.35, -0.45, 0.7],
    [0, -3.2, 0.9],     // Behind car
    [0, 3.2, 1.0],      // In front of car
    [2.85, 0.8, 1.3],
    [-2.85, 0.8, 1.4],
  ];

  let bestPos: { x: number; z: number } | null = null;
  let bestScore = Infinity;

  for (const [lx, lz, orderPenalty] of candidates) {
    const wx = carX + lx * cos + lz * sin;
    const wz = carZ - lx * sin + lz * cos;
    const check = resolveCircleColliders(wx, wz, 0.48, colliders, worldLimit, houseDoorOpen, carY);
    if (check.collided) continue;

    let blockedByOtherCar = false;
    for (const oc of otherCars) {
      const resolvedCar = resolvePlayerVsCar(wx, wz, 0.48, oc.x, oc.z, oc.yaw);
      if (Math.hypot(resolvedCar.x - wx, resolvedCar.z - wz) > 0.02) {
        blockedByOtherCar = true;
        break;
      }
    }
    if (blockedByOtherCar) continue;

    const gy = getGroundElevation(wx, wz, carY);
    const waterY = getWaterSurfaceElevation(wx, wz, gy);
    const waterDepth = waterY !== null ? Math.max(0, waterY - gy) : 0;
    const { slopeTan } = getGroundSlope(wx, wz, 1.0, carY);

    // Prefer dry -> shallow walkable -> surface swim (always stay right beside the vehicle!)
    let score = orderPenalty;
    if (waterDepth > 0.78) {
      score += 4.5 + Math.min(waterDepth, 4.0) * 0.15;
    } else if (waterDepth > 0.05) {
      score += 1.2 + waterDepth;
    }
    if (slopeTan > 1.2) {
      score += (slopeTan - 1.2) * 2.0;
    }

    if (score < bestScore) {
      bestScore = score;
      bestPos = { x: wx, z: wz };
    }
  }

  if (bestPos) {
    return bestPos;
  }
  return resolveCircleColliders(carX + 1.85, carZ, 0.45, colliders, worldLimit, houseDoorOpen, carY);
}

export interface HelicopterObstacleMutableState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  collided: boolean;
  impactSpeed: number;
}

const _heliVegScratch: VegetationObstacle[] = [];

function deflectVelocityHoriz(
  state: HelicopterObstacleMutableState,
  nx: number,
  nz: number
): void {
  const vn = state.vx * nx + state.vz * nz;
  if (vn < 0) {
    const impact = -vn;
    if (impact > state.impactSpeed) {
      state.impactSpeed = impact;
    }
    // Smooth bounce + tangential slide along wall/tree/bridge surface
    state.vx -= 1.18 * vn * nx;
    state.vz -= 1.18 * vn * nz;
    state.vx *= 0.72;
    state.vz *= 0.72;
  }
}

/**
 * Resolves 3D MD-07 fuselage & rotor envelope collisions against Test Town buildings/trees,
 * 3D bridges (supporting clean under-arch flight between piers), instanced trees/boulders,
 * and steep mountain terrain cliffs with smooth deflect-slide and speed loss.
 */
export function resolveHelicopterObstacles(
  state: HelicopterObstacleMutableState,
  prevSubY: number,
  colliders: ColliderBox[],
  houseDoorOpen: boolean,
  queryVegetation?: VegetationObstacleQuery,
  bridgesOverride?: BridgeSpec[]
): void {
  const heliBottom = state.y + 0.08;
  const heliTop = state.y + 3.02;
  const rotorBottom = state.y + 2.05;
  const fuselageRadius = 1.48;
  const rotorRadius = 3.35;

  // 1. Test Town Buildings, Modern Villa Walls, Civic Fountain, Seawall & City Trees
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (b.isDoor && houseDoorOpen) continue;

    const minY = b.minY ?? 0;
    const maxY = b.maxY ?? b.height;
    if (heliTop <= minY || heliBottom >= maxY) continue;

    // Rooftop top-face grazing deflection so descending onto building roofs glides smoothly off
    if (
      prevSubY + 0.08 >= maxY - 0.35 &&
      state.x >= b.minX - fuselageRadius * 0.85 &&
      state.x <= b.maxX + fuselageRadius * 0.85 &&
      state.z >= b.minZ - fuselageRadius * 0.85 &&
      state.z <= b.maxZ + fuselageRadius * 0.85 &&
      maxY >= 2.5
    ) {
      state.collided = true;
      if (state.vy < 0) {
        const impact = -state.vy;
        if (impact > state.impactSpeed) state.impactSpeed = impact;
        state.vy = Math.max(1.8, -state.vy * 0.28);
      }
      state.y = Math.max(state.y, maxY - 0.02);
      state.vx *= 0.82;
      state.vz *= 0.82;
      continue;
    }

    // Use full rotor radius whenever the obstacle reaches rotor height [y+2.05, y+3.02],
    // otherwise use compact fuselage/skid radius so blades fly cleanly over low curbs/walls.
    const hitsRotorDisc = maxY > rotorBottom && minY < heliTop;
    const checkRadius = hitsRotorDisc ? rotorRadius : fuselageRadius;
    const closestX = Math.max(b.minX, Math.min(state.x, b.maxX));
    const closestZ = Math.max(b.minZ, Math.min(state.z, b.maxZ));
    const dx = state.x - closestX;
    const dz = state.z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < checkRadius * checkRadius) {
      state.collided = true;
      let nx = 0;
      let nz = 0;
      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const overlap = checkRadius - dist;
        nx = dx / dist;
        nz = dz / dist;
        state.x += nx * overlap;
        state.z += nz * overlap;
      } else {
        const penLeft = Math.abs(state.x - b.minX);
        const penRight = Math.abs(b.maxX - state.x);
        const penTop = Math.abs(state.z - b.minZ);
        const penBot = Math.abs(b.maxZ - state.z);
        const minPen = Math.min(penLeft, penRight, penTop, penBot);
        if (minPen === penLeft) {
          state.x = b.minX - checkRadius;
          nx = -1;
        } else if (minPen === penRight) {
          state.x = b.maxX + checkRadius;
          nx = 1;
        } else if (minPen === penTop) {
          state.z = b.minZ - checkRadius;
          nz = -1;
        } else {
          state.z = b.maxZ + checkRadius;
          nz = 1;
        }
      }
      deflectVelocityHoriz(state, nx, nz);
    }
  }

  // 2. 3D Bridge Girder Soffits, Side Parapets, Streetlamps & Piers (allows clean under-arch flight!)
  const bridges = bridgesOverride ?? activeBridgeSpecs;
  for (let i = 0; i < bridges.length; i++) {
    const spec = bridges[i];
    const bdx = state.x - spec.cx;
    const bdz = state.z - spec.cz;
    const broadR = spec.halfTotalLen + 14;
    if (bdx * bdx + bdz * bdz > broadR * broadR) continue;

    const cos = Math.cos(spec.yaw);
    const sin = Math.sin(spec.yaw);
    const lx = bdx * cos - bdz * sin;
    const lz = bdx * sin + bdz * cos;

    if (Math.abs(lz) > spec.halfTotalLen + 4) continue;

    const deckY = evaluateBridgeDeckY(spec, lz);
    const totalHalfW = spec.roadHalfWidth + spec.sidewalkWidth;
    const girderMinY = deckY - 1.42;
    const girderMaxY = deckY + 0.14;

    // 2a. Underside soffit & girder edge collision when flying under bridge too high
    const girderHalfW = totalHalfW + 0.85;
    if (Math.abs(lx) < girderHalfW + rotorRadius && heliTop > girderMinY && heliBottom < girderMaxY) {
      if (prevSubY + 2.95 <= girderMinY + 0.45 && Math.abs(lx) <= girderHalfW + 1.4) {
        state.collided = true;
        if (state.vy > 0) {
          if (state.vy > state.impactSpeed) state.impactSpeed = state.vy;
          state.vy = Math.min(-1.5, -state.vy * 0.25);
        }
        state.y = Math.min(state.y, girderMinY - 3.06);
        state.vx *= 0.82;
        state.vz *= 0.82;
      } else if (heliBottom < deckY - 0.25) {
        const edgeRadius = girderMaxY > rotorBottom ? rotorRadius : fuselageRadius;
        const sideSign = lx >= 0 ? 1 : -1;
        const pushX = sideSign * (girderHalfW + edgeRadius);
        if (Math.abs(lx) < girderHalfW + edgeRadius) {
          state.collided = true;
          state.x = spec.cx + pushX * cos + lz * sin;
          state.z = spec.cz - pushX * sin + lz * cos;
          const wnx = sideSign * cos;
          const wnz = -sideSign * sin;
          deflectVelocityHoriz(state, wnx, wnz);
        }
      }
    }

    // 2b. Bridge Guardrails & Elevated Lamp Poles
    const railLimit = spec.halfSpan + spec.rampLength * 0.52;
    if (Math.abs(lz) <= railLimit && heliTop > deckY - 0.05 && heliBottom < deckY + 1.35) {
      for (const side of [-1, 1]) {
        const railLx = side * (totalHalfW - 0.08);
        const rdx = lx - railLx;
        const r = deckY + 1.35 > rotorBottom ? rotorRadius : fuselageRadius;
        if (Math.abs(rdx) < r + 0.32) {
          state.collided = true;
          const dir = rdx >= 0 ? 1 : -1;
          const fixedLx = railLx + dir * (r + 0.32);
          state.x = spec.cx + fixedLx * cos + lz * sin;
          state.z = spec.cz - fixedLx * sin + lz * cos;
          const wnx = dir * cos;
          const wnz = -dir * sin;
          deflectVelocityHoriz(state, wnx, wnz);
        }
      }
    }

    // Bridge Streetlamps (every 34m along span, rising to deckY + 5.6m)
    const lampSpan = spec.halfSpan * 0.85;
    if (heliTop > deckY && heliBottom < deckY + 5.65 && Math.abs(lz) <= lampSpan + 4) {
      for (let lampZ = -lampSpan; lampZ <= lampSpan; lampZ += 34) {
        if (Math.abs(lz - lampZ) > rotorRadius + 0.6) continue;
        const lampDeckY = evaluateBridgeDeckY(spec, lampZ);
        if (heliBottom >= lampDeckY + 5.65) continue;
        const lampHitR = lampDeckY + 5.65 > rotorBottom ? rotorRadius : fuselageRadius;
        for (const side of [-1, 1]) {
          const lampLx = side * (totalHalfW - 0.45);
          const ldx = lx - lampLx;
          const ldz = lz - lampZ;
          const dSq = ldx * ldx + ldz * ldz;
          const minD = 0.45 + lampHitR;
          if (dSq < minD * minD) {
            state.collided = true;
            const d = Math.max(0.01, Math.sqrt(dSq));
            const push = minD - d;
            const nLx = ldx / d;
            const nLz = ldz / d;
            const fixedLx = lx + nLx * push;
            const fixedLz = lz + nLz * push;
            state.x = spec.cx + fixedLx * cos + fixedLz * sin;
            state.z = spec.cz - fixedLx * sin + fixedLz * cos;
            const wnx = nLx * cos + nLz * sin;
            const wnz = -nLx * sin + nLz * cos;
            deflectVelocityHoriz(state, wnx, wnz);
          }
        }
      }
    }

    // 2c. Concrete Bridge Piers below deck
    for (let p = 0; p < spec.pierOffsetsZ.length; p++) {
      const pierLz = spec.pierOffsetsZ[p];
      if (Math.abs(lz - pierLz) > rotorRadius + 2.0) continue;
      const pierDeckY = evaluateBridgeDeckY(spec, pierLz);
      if (heliBottom >= pierDeckY - 0.45) continue;
      const pierHitR = pierDeckY - 0.45 > rotorBottom ? rotorRadius : fuselageRadius;
      for (const pierLx of [-4.2, 4.2]) {
        const pdx = lx - pierLx;
        const pdz = lz - pierLz;
        const dSq = pdx * pdx + pdz * pdz;
        const minD = 1.25 + pierHitR;
        if (dSq < minD * minD) {
          state.collided = true;
          const d = Math.max(0.01, Math.sqrt(dSq));
          const push = minD - d;
          const nLx = pdx / d;
          const nLz = pdz / d;
          const fixedLx = lx + nLx * push;
          const fixedLz = lz + nLz * push;
          state.x = spec.cx + fixedLx * cos + fixedLz * sin;
          state.z = spec.cz - fixedLx * sin + fixedLz * cos;
          const wnx = nLx * cos + nLz * sin;
          const wnz = -nLx * sin + nLz * cos;
          deflectVelocityHoriz(state, wnx, wnz);
        }
      }
    }
  }

  // 3. Instanced Open-World Trees & Mountain Boulders
  if (queryVegetation) {
    queryVegetation(state.x, state.z, 12.0, _heliVegScratch);
    for (let i = 0; i < _heliVegScratch.length; i++) {
      const obs = _heliVegScratch[i];
      if (heliTop <= obs.baseY || heliBottom >= obs.topY) continue;
      const bodyR = obs.topY > rotorBottom ? rotorRadius * 0.92 : fuselageRadius;
      const minD = obs.radius + bodyR;
      const dx = state.x - obs.x;
      const dz = state.z - obs.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < minD * minD) {
        state.collided = true;
        const dist = Math.max(0.01, Math.sqrt(distSq));
        const push = minD - dist;
        const nx = dx / dist;
        const nz = dz / dist;
        state.x += nx * push;
        state.z += nz * push;
        deflectVelocityHoriz(state, nx, nz);
      }
    }
  }

  // 4. Steep Mountain & Terrain Cliff Contact Deflection
  const groundY = getGroundElevation(state.x, state.z, state.y);
  if (state.y < groundY && (Math.abs(state.x) > 112 || Math.abs(state.z) > 112)) {
    const slope = getGroundSlope(state.x, state.z, 1.6, state.y);
    const cliffStep = groundY - prevSubY;
    // Steep mountain/ridge flank struck horizontally -> 3D normal deflect-slide
    if (slope.slopeTan > 0.42 && cliffStep > 0.12 && Math.hypot(state.vx, state.vz) > 2.5) {
      const nLen = Math.hypot(-slope.gradX, 1, -slope.gradZ) || 1;
      const nx = -slope.gradX / nLen;
      const ny = 1 / nLen;
      const nz = -slope.gradZ / nLen;
      const vn = state.vx * nx + state.vy * ny + state.vz * nz;
      state.collided = true;
      state.y = groundY + 0.05;
      if (vn < 0) {
        if (-vn > state.impactSpeed) state.impactSpeed = -vn;
        state.vx -= 1.24 * vn * nx;
        state.vy -= 1.24 * vn * ny;
        state.vz -= 1.24 * vn * nz;
        state.vx *= 0.74;
        state.vz *= 0.74;
      }
    }
  }
}

function intersectSegmentAabb3D(
  x0: number,
  y0: number,
  z0: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number
): number | null {
  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-8) {
    if (x0 < minX || x0 > maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - x0) * inv;
    let t2 = (maxX - x0) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (Math.abs(dy) < 1e-8) {
    if (y0 < minY || y0 > maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - y0) * inv;
    let t2 = (maxY - y0) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (Math.abs(dz) < 1e-8) {
    if (z0 < minZ || z0 > maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - z0) * inv;
    let t2 = (maxZ - z0) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  return tMin <= tMax ? tMin : null;
}

function intersectSegmentVerticalCylinder(
  x0: number,
  y0: number,
  z0: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cz: number,
  minY: number,
  maxY: number,
  rad: number
): number | null {
  let tY0 = 0;
  let tY1 = 1;
  if (Math.abs(dy) < 1e-8) {
    if (y0 < minY || y0 > maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - y0) * inv;
    let t2 = (maxY - y0) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tY0 = Math.max(0, t1);
    tY1 = Math.min(1, t2);
    if (tY0 > tY1) return null;
  }

  const ox = x0 - cx;
  const oz = z0 - cz;
  const a = dx * dx + dz * dz;
  const rSq = rad * rad;
  if (a < 1e-8) {
    return ox * ox + oz * oz <= rSq ? tY0 : null;
  }
  const b = 2 * (ox * dx + oz * dz);
  const c = ox * ox + oz * oz - rSq;
  if (c <= 0) return tY0;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const tEnter = (-b - sqrtD) / (2 * a);
  const tExit = (-b + sqrtD) / (2 * a);
  if (tExit < tY0 || tEnter > tY1) return null;
  const tHit = Math.max(tY0, tEnter);
  return tHit <= tY1 ? tHit : null;
}

function findEarliestSweptCollisionT(
  x0: number,
  y0: number,
  z0: number,
  dx: number,
  dy: number,
  dz: number,
  colliders: ColliderBox[],
  houseDoorOpen: boolean,
  queryVegetation?: VegetationObstacleQuery,
  bridgesOverride?: BridgeSpec[]
): number | null {
  let earliestT: number | null = null;
  const rotorRadius = 3.35;
  const fuselageRadius = 1.48;
  const segLen = Math.hypot(dx, dy, dz);
  if (segLen < 1e-6) return null;

  const recordHit = (t: number | null) => {
    if (t === null) return;
    if (earliestT === null || t < earliestT) {
      earliestT = t;
    }
  };

  // 1. Continuous segment vs city buildings, villa, fountain, seawall & town trees
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (b.isDoor && houseDoorOpen) continue;
    const minY = b.minY ?? 0;
    const maxY = b.maxY ?? b.height;
    const tBox = intersectSegmentAabb3D(
      x0,
      y0,
      z0,
      dx,
      dy,
      dz,
      b.minX - rotorRadius,
      b.maxX + rotorRadius,
      minY - 3.02,
      maxY - 0.08,
      b.minZ - rotorRadius,
      b.maxZ + rotorRadius
    );
    if (tBox !== null) {
      // Refine tight fuselage envelope if obstacle stays strictly below rotor disc along tBox
      const yAt = y0 + dy * tBox;
      if (maxY <= yAt + 2.05) {
        const tTight = intersectSegmentAabb3D(
          x0,
          y0,
          z0,
          dx,
          dy,
          dz,
          b.minX - fuselageRadius,
          b.maxX + fuselageRadius,
          minY - 3.02,
          maxY - 0.08,
          b.minZ - fuselageRadius,
          b.maxZ + fuselageRadius
        );
        recordHit(tTight);
      } else {
        recordHit(tBox);
      }
    }
  }

  // 2. Continuous segment broadphase vs 3D bridges (preserves under-arch clearance!)
  const bridges = bridgesOverride ?? activeBridgeSpecs;
  for (let i = 0; i < bridges.length; i++) {
    const spec = bridges[i];
    const broadR = spec.halfTotalLen + 18;
    const tBroad = intersectSegmentVerticalCylinder(
      x0,
      y0,
      z0,
      dx,
      dy,
      dz,
      spec.cx,
      spec.cz,
      -20,
      80,
      broadR
    );
    if (tBroad === null) continue;

    // Sample bridge hull cleanly across broad-phase window at ~1.0m resolution
    const cos = Math.cos(spec.yaw);
    const sin = Math.sin(spec.yaw);
    const totalHalfW = spec.roadHalfWidth + spec.sidewalkWidth;
    const girderHalfW = totalHalfW + 0.85;
    const steps = Math.max(2, Math.ceil((segLen * (1 - tBroad)) / 1.0));
    const dt = (1 - tBroad) / steps;
    for (let s = 0; s <= steps; s++) {
      const t = Math.min(1, tBroad + s * dt);
      if (earliestT !== null && t >= earliestT) break;
      const sx = x0 + dx * t;
      const sy = y0 + dy * t;
      const sz = z0 + dz * t;
      const lx = (sx - spec.cx) * cos - (sz - spec.cz) * sin;
      const lz = (sx - spec.cx) * sin + (sz - spec.cz) * cos;
      if (Math.abs(lz) > spec.halfTotalLen + 4) continue;
      const deckY = evaluateBridgeDeckY(spec, lz);
      const heliBottom = sy + 0.08;
      const heliTop = sy + 3.02;
      const hitsGirder =
        Math.abs(lx) < girderHalfW + rotorRadius &&
        heliTop > deckY - 1.42 &&
        heliBottom < deckY + 1.35;
      if (hitsGirder) {
        recordHit(t);
        break;
      }
      // Concrete piers below deck (leaving open under-arch center span untouched!)
      for (let p = 0; p < spec.pierOffsetsZ.length; p++) {
        const pierLz = spec.pierOffsetsZ[p];
        if (Math.abs(lz - pierLz) > rotorRadius + 1.5) continue;
        const pierDeckY = evaluateBridgeDeckY(spec, pierLz);
        if (heliBottom >= pierDeckY - 0.45) continue;
        if (
          Math.abs(lx - 4.2) < rotorRadius + 1.25 ||
          Math.abs(lx + 4.2) < rotorRadius + 1.25
        ) {
          recordHit(t);
          break;
        }
      }
    }
  }

  // 3. Spatial-grid sweep for instanced trees & mountain boulders along traversed cells
  if (queryVegetation) {
    const cellSteps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 48));
    for (let c = 0; c <= cellSteps; c++) {
      const tMid = c / cellSteps;
      if (earliestT !== null && tMid - 48 / Math.max(segLen, 1) > earliestT) break;
      queryVegetation(x0 + dx * tMid, z0 + dz * tMid, 42.0, _heliVegScratch);
      for (let i = 0; i < _heliVegScratch.length; i++) {
        const obs = _heliVegScratch[i];
        const tObs = intersectSegmentVerticalCylinder(
          x0,
          y0,
          z0,
          dx,
          dy,
          dz,
          obs.x,
          obs.z,
          obs.baseY - 3.02,
          obs.topY - 0.08,
          obs.radius + rotorRadius * 0.92
        );
        recordHit(tObs);
      }
    }
  }

  // 4. Swept terrain / steep mountain cliff ray march outside Test Town
  const cliffSteps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 2.8));
  for (let s = 1; s <= cliffSteps; s++) {
    const t = s / cliffSteps;
    if (earliestT !== null && t >= earliestT) break;
    const sx = x0 + dx * t;
    const sy = y0 + dy * t;
    const sz = z0 + dz * t;
    if (Math.abs(sx) <= 112 && Math.abs(sz) <= 112) continue;
    const gy = getGroundElevation(sx, sz, sy);
    if (sy < gy) {
      const slope = getGroundSlope(sx, sz, 1.6, sy);
      if (slope.slopeTan > 0.42) {
        recordHit(Math.max(0, (s - 0.5) / cliffSteps));
        break;
      }
    }
  }

  return earliestT;
}

/**
 * Continuous Swept Collision Detection (CCD) + deflect-slide resolution for extreme
 * uncapped forward helicopter velocities where single-tick travel exceeds adaptive substeps.
 */
export function sweepHelicopterObstacles(
  startX: number,
  startY: number,
  startZ: number,
  state: HelicopterObstacleMutableState,
  colliders: ColliderBox[],
  houseDoorOpen: boolean,
  queryVegetation?: VegetationObstacleQuery,
  bridgesOverride?: BridgeSpec[]
): void {
  let curX = startX;
  let curY = startY;
  let curZ = startZ;
  let remDx = state.x - startX;
  let remDy = state.y - startY;
  let remDz = state.z - startZ;

  for (let pass = 0; pass < 3; pass++) {
    const remLen = Math.hypot(remDx, remDy, remDz);
    if (remLen < 1e-4) break;

    const tHit = findEarliestSweptCollisionT(
      curX,
      curY,
      curZ,
      remDx,
      remDy,
      remDz,
      colliders,
      houseDoorOpen,
      queryVegetation,
      bridgesOverride
    );

    if (tHit === null) {
      state.x = curX + remDx;
      state.y = curY + remDy;
      state.z = curZ + remDz;
      resolveHelicopterObstacles(
        state,
        curY,
        colliders,
        houseDoorOpen,
        queryVegetation,
        bridgesOverride
      );
      break;
    }

    // Advance cleanly just inside the detected contact point so normal solver pushes out & deflects
    const advanceT = Math.min(1, tHit + Math.min(0.02, 0.45 / Math.max(remLen, 1)));
    const prevY = curY + remDy * Math.max(0, tHit - 0.01);
    state.x = curX + remDx * advanceT;
    state.y = curY + remDy * advanceT;
    state.z = curZ + remDz * advanceT;

    const preVx = state.vx;
    const preVy = state.vy;
    const preVz = state.vz;
    resolveHelicopterObstacles(
      state,
      prevY,
      colliders,
      houseDoorOpen,
      queryVegetation,
      bridgesOverride
    );

    const remRatio = Math.max(0, 1 - advanceT);
    if (remRatio <= 0.02) break;

    // Project remaining travel along the deflected velocity direction
    const preSpeed = Math.hypot(preVx, preVy, preVz);
    const postSpeed = Math.hypot(state.vx, state.vy, state.vz);
    if (postSpeed < 0.5 || preSpeed < 0.5) break;

    const remainingDist = remLen * remRatio * Math.min(1, postSpeed / preSpeed);
    curX = state.x;
    curY = state.y;
    curZ = state.z;
    remDx = (state.vx / postSpeed) * remainingDist;
    remDy = (state.vy / postSpeed) * remainingDist;
    remDz = (state.vz / postSpeed) * remainingDist;
  }
}

