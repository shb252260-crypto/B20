import * as THREE from 'three';

export type PlayerCharacterId = 'male_suit' | 'riley_kano';

export interface JointEulerAngles {
  x: number;
  y: number;
  z: number;
}

export interface FullBodyPoseOverride {
  bodyYOffset?: number;
  bodyZOffset?: number;
  pelvis?: Partial<JointEulerAngles>;
  torso?: Partial<JointEulerAngles>;
  head?: Partial<JointEulerAngles>;
  leftShoulder?: Partial<JointEulerAngles>;
  rightShoulder?: Partial<JointEulerAngles>;
  leftElbow?: Partial<JointEulerAngles>;
  rightElbow?: Partial<JointEulerAngles>;
  leftWrist?: Partial<JointEulerAngles>;
  rightWrist?: Partial<JointEulerAngles>;
  leftHip?: Partial<JointEulerAngles>;
  rightHip?: Partial<JointEulerAngles>;
  leftKnee?: Partial<JointEulerAngles>;
  rightKnee?: Partial<JointEulerAngles>;
  leftAnkle?: Partial<JointEulerAngles>;
  rightAnkle?: Partial<JointEulerAngles>;
}

export interface VehicleSeatingProfile {
  /** Offset of character bodyGroup relative to driverSeatAnchor when seated */
  seatBodyOffset: { x: number; y: number; z: number };
  /** Torso backward recline angle (negative X = recline backward) */
  torsoReclineX: number;
  /** Head counter-tilt so driver looks straight ahead */
  headPitchX: number;
  /** Hip pitch (negative X = lift thigh forward) and splay */
  hipPitchX: number;
  hipSplayY: number;
  /** Knee bend (positive X = bend shin downward toward floor/pedals) */
  kneeBendX: number;
  anklePitchX: number;
  /** Shoulder reach angles to align palms onto steering wheel rim */
  shoulderPitchX: number;
  shoulderYawY: number;
  shoulderRollOutZ: number;
  elbowBendX: number;
  elbowRollZ: number;
  wristRollZ: number;
  /** Steering wheel pitch bias multiplier when turning wheel */
  wheelTurnArmBias: number;
}

export interface CharacterMotionParams {
  yawRate?: number;
  isRunningMode?: boolean;
  jumpPrep?: number;
  landingImpact?: number;
  lookYawOffset?: number;
  lookPitchOffset?: number;
  /** Optional smooth move direction relative to character facing (+1 forward, -1 backward) */
  moveSign?: number;
  /** 0 = on land / wading, 1 = surface swimming */
  swimFactor?: number;
}

export type InteractionPosePhase =
  | 'reach_handle'
  | 'open_door'
  | 'enter_step'
  | 'sit_settle'
  | 'exit_step'
  | 'exit_stand';

export interface CharacterInteractionPose {
  phase: InteractionPosePhase;
  /** 0..1 progress within the current phase */
  progress: number;
  /** World-space position of the door handle target (used to aim reaching hand) */
  handleWorldPos?: THREE.Vector3;
  /** Optional vehicle seating profile for enter/exit transitions */
  seatingProfile?: VehicleSeatingProfile;
}

export interface CharacterRigSnapshot {
  characterId: PlayerCharacterId;
  standingHeight: number;
  pelvis: THREE.Object3D;
  torso: THREE.Object3D;
  headGroup: THREE.Object3D;
  leftShoulder: THREE.Object3D;
  rightShoulder: THREE.Object3D;
  leftElbow: THREE.Object3D;
  rightElbow: THREE.Object3D;
  leftWrist: THREE.Object3D;
  rightWrist: THREE.Object3D;
  leftHip: THREE.Object3D;
  rightHip: THREE.Object3D;
  leftKnee: THREE.Object3D;
  rightKnee: THREE.Object3D;
  leftAnkle: THREE.Object3D;
  rightAnkle: THREE.Object3D;
}

export interface CharacterMovementProfile {
  /** Natural brisk walking speed in m/s */
  walkSpeed: number;
  /** Sustained athletic running speed in m/s */
  runSpeed: number;
  /** Single step length (one heel-strike to opposite heel-strike) while walking (m) */
  walkStepLength: number;
  /** Single step length while running (m) */
  runStepLength: number;
  /** Arm swing intensity multiplier */
  armSwingScale: number;
  /** Forward torso lean (radians) while walking */
  walkTorsoLean: number;
  /** Forward torso lean (radians) while running */
  runTorsoLean: number;
  /** Pelvis lateral hip sway / roll factor */
  pelvisSwayScale: number;
  /** Upper torso counter-twist amplitude */
  torsoTwistFactor: number;
}

export interface PlayerRig {
  characterId: PlayerCharacterId;
  root: THREE.Group;
  movementProfile: CharacterMovementProfile;
  setSeatedPose: (
    seated: boolean,
    steerAngle?: number,
    profile?: VehicleSeatingProfile
  ) => void;
  setInteractionPose?: (pose: CharacterInteractionPose | null) => void;
  setCustomPose?: (pose: FullBodyPoseOverride | null) => void;
  setSunglassesDown?: (down: boolean) => void;
  getSunglassesDown?: () => boolean;
  getRigSnapshot?: () => CharacterRigSnapshot;
  updateAnimation: (
    horizontalSpeed: number,
    maxRunSpeed: number,
    verticalOffset: number,
    dt: number,
    motion?: CharacterMotionParams
  ) => { footstepTriggered: boolean };
  dispose: () => void;
}

