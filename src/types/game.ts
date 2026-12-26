import { PlayerCharacterId } from '../game/playerTypes';

export type GamePhase = 'title' | 'playing' | 'paused';

export type ControlMode = 'foot' | 'car' | 'helicopter';

export type HelicopterCameraMode = 'third_person' | 'cockpit' | 'aerial';

export type VehicleId = 'bmw_i8' | 'mercedes_sedan' | 'skywatch_helicopter';

export type InteractionAction =
  | { type: 'enter_car'; vehicleId: VehicleId; label: string }
  | { type: 'exit_car'; vehicleId: VehicleId; label: string }
  | { type: 'toggle_door'; label: string; isOpen: boolean }
  | null;

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
  height: number;
  label?: string;
  blocksCamera?: boolean;
  isDoor?: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: ControlMode;
  characterId: PlayerCharacterId;
  sunglassesDown: boolean;
  activeVehicleId: VehicleId;
  activeVehicleName: string;
  speedKmh: number;
  gear: 'N' | 'D' | 'R';
  canEnterCar: boolean;
  isSprinting: boolean;
  runMode: boolean;
  isVehicleTransition: boolean;
  isInsideHouse: boolean;
  houseDoorOpen: boolean;
  doorsOpen: boolean;
  interaction: InteractionAction;
  cameraZoomLabel: string;
  districtName: string;
  playerX: number;
  playerZ: number;
  heliEngineState?: 'off' | 'starting' | 'running' | 'stopping';
  heliRotorRpm?: number;
  heliCanExit?: boolean;
  heliCameraMode?: HelicopterCameraMode;
  heliAltitudeAgl?: number;
  heliVerticalSpeed?: number;
  heliHeadingDeg?: number;
  heliCeilingWarning?: 'none' | 'caution' | 'max';
  heliHighSinkWarning?: boolean;
  heliSearchlightOn?: boolean;
  isSwimming?: boolean;
  isUnderwater?: boolean;
}

export interface TouchInputState {
  moveX: number;
  moveY: number;
  sprint: boolean;
  jumpPressed: boolean;
  swimUp: boolean;
  swimDive: boolean;

  throttle: number;
  brakeReverse: number;
  steerLeft: boolean;
  steerRight: boolean;

  heliPitch: number;
  heliRoll: number;
  heliAscend: boolean;
  heliDescend: boolean;
  heliYawLeft: boolean;
  heliYawRight: boolean;

  lookDeltaX: number;
  lookDeltaY: number;
}

export type QualityTier = 'performance' | 'balanced' | 'high';

export type GraphicsQualityMode = 'auto' | QualityTier;

export type FpsCapMode = 30 | 60;

export interface GameSettings {
  characterId: PlayerCharacterId;
  muted: boolean;
  cameraSensitivity: number;
  cameraDistanceScale: number;
  touchControlsMode: 'auto' | 'always' | 'off';
  graphicsQuality: GraphicsQualityMode;
  fpsCap: FpsCapMode;
}
