import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ColliderBox,
  ControlMode,
  FpsCapMode,
  GamePhase,
  GraphicsQualityMode,
  HelicopterCameraMode,
  HudSnapshot,
  InteractionAction,
  TouchInputState,
} from '../types/game';
import { createCityMaterials } from './materials';
import { buildCityWorld } from './worldBuilder';
import { HOUSE_BOUNDS, ModernHouseResult } from './houseBuilder';
import { createSkyAndClouds, SkySystem } from './sky';
import { createPlayerCharacter } from './playerModel';
import { PlayerCharacterId } from './playerTypes';
import { createDrivableCar } from './carModel';
import { createMercedesSedan } from './mercedesModel';
import { createSkyWatchHelicopter } from './helicopterModel';
import {
  consumeFixedSteps,
  createFixedStepAccumulator,
  createHelicopterFlightState,
  FixedStepAccumulator,
  HELI_FIXED_DT,
  HELI_SAFE_EXIT_MAX_AGL,
  HelicopterFlightInput,
  HelicopterFlightState,
  resetHelicopterFlightState,
  stepHelicopterFlight,
} from './helicopterPhysics';
import { HelicopterCockpitTelemetry, VehicleRig } from './vehicleTypes';
import { EntryPlayerState, VehicleEntryController } from './vehicleEntryController';
import {
  getDistrictName,
  getGroundElevation,
  getGroundSlope,
  isPointInsideHouse,
  resolveCameraObstruction,
  resolveCarVsCar,
  resolveCircleColliders,
  resolveHelicopterObstacles,
  resolvePlayerTerrainMovement,
  resolvePlayerVsCar,
  resolveVehicleTerrainCliff,
  setBridgePhysicsIntegration,
  setRenderedTerrainSampler,
  sweepHelicopterObstacles,
} from './physics';
import { AdaptiveQualityGovernor, QualityTierProfile } from './qualityGovernor';
import {
  getWaterFlowVectorAt,
  getWaterSurfaceElevation,
  PLAYABLE_WORLD_BOUNDS,
} from './terrainField';
import { createWorldTerrain, WorldTerrainSystem } from './worldTerrain';
import { createInlandWaterSystem, InlandWaterSystem } from './inlandWater';
import { BridgeSystem, createBridgesSystem } from './bridges';
import { createVegetationSystem, VegetationSystem } from './vegetationSystem';
import { createUnderwaterSystem, UnderwaterSystem } from './underwaterSystem';
import { GameAudio } from './audio';

// Module-scope reusable math helpers (zero per-frame GC allocations)
const _camDesiredPos = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _cockpitCraftQuat = new THREE.Quaternion();
const _cockpitCraftEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _cockpitHeadEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _cockpitLocalOffset = new THREE.Vector3();
const _cockpitFwdDir = new THREE.Vector3();
const _cockpitUpDir = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _heliTelemetryBuffer: HelicopterCockpitTelemetry = {
  isCockpitView: false,
  isPiloted: false,
  airspeedMps: 0,
  forwardSpeedMps: 0,
  altitudeAgl: 0,
  altitudeMsl: 0,
  verticalSpeedMps: 0,
  headingDeg: 0,
  pitchRad: 0,
  rollRad: 0,
  rotorRpm: 0,
  engineState: 'off',
  collectiveLoad: 0,
  ceilingWarning: 'none',
  highSinkWarning: false,
  worldX: 0,
  worldZ: 0,
  cyclicPitchCmd: 0,
  cyclicRollCmd: 0,
  collectiveCmd: 0,
  yawCmd: 0,
  searchlightOn: false,
};

const CAR_WORLD_BOUNDS = {
  minX: PLAYABLE_WORLD_BOUNDS.minX + 1.5,
  maxX: PLAYABLE_WORLD_BOUNDS.maxX - 1.5,
  minZ: PLAYABLE_WORLD_BOUNDS.minZ + 1.5,
  maxZ: PLAYABLE_WORLD_BOUNDS.maxZ - 1.5,
};
const CAR_MAX_FORWARD = 30.0; // ~108 km/h
const CAR_BRAKE_DECEL = 28.0;
const CAR_ENTER_RADIUS = 4.3;
const DOOR_INTERACT_RADIUS = 2.9;

interface VehicleTerrainSupport {
  frontY: number;
  rearY: number;
  leftY: number;
  rightY: number;
  bedSupportY: number;
  targetPitch: number;
  targetRoll: number;
  fwdSlopeTan: number;
}

const _supportOut: VehicleTerrainSupport = {
  frontY: 0,
  rearY: 0,
  leftY: 0,
  rightY: 0,
  bedSupportY: 0,
  targetPitch: 0,
  targetRoll: 0,
  fwdSlopeTan: 0,
};

interface VehicleInstance {
  rig: VehicleRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  steerAngle: number;
  suspensionHeave: number;
  prevGroundY: number;
  terrainPitch: number;
  terrainRoll: number;
  verticalVel: number;
  engineStalled: boolean;
  totalWaterDepth: number;
  immersionRatio: number;
  wheelOffsets: [number, number, number, number];
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class GameEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onContextLostChange?: (lost: boolean) => void;

  private isSoftwareGl: boolean;
  private qualityGovernor: AdaptiveQualityGovernor;
  private fpsCap: FpsCapMode = 60;
  private activeMaxDpr = 2;
  private appliedShadowTierEnabled = true;
  private contextLost = false;
  private lastRenderAtMs = 0;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private envTexture: THREE.Texture;

  private colliders: ColliderBox[];
  private house: ModernHouseResult;
  private skySystem: SkySystem;
  private worldTerrain: WorldTerrainSystem;
  private inlandWater: InlandWaterSystem;
  private bridges: BridgeSystem;
  private vegetation: VegetationSystem;
  private underwaterSystem: UnderwaterSystem;
  private disposeWorld: () => void;
  private disposeMaterials: () => void;
  private characterId: PlayerCharacterId = 'male_suit';
  private playerRig = createPlayerCharacter('male_suit');
  private vehicles: VehicleInstance[];
  private activeVehicleIndex = 0;
  public audio = new GameAudio();

  // Simulation state
  private phase: GamePhase = 'title';
  private mode: ControlMode = 'foot';
  private runMode = false;
  private cameraSensitivity = 1.0;
  private cameraDistanceScale = 1.0;
  private houseDoorOpen = false;
  private heliFlight: HelicopterFlightState = createHelicopterFlightState(
    19.75,
    0,
    32.0,
    Math.PI
  );
  private heliInputBuffer: HelicopterFlightInput = {
    pitch: 0,
    roll: 0,
    yaw: 0,
    collective: 0,
  };
  private heliAccumulator: FixedStepAccumulator = createFixedStepAccumulator();
  private entryController = new VehicleEntryController();
  private entryPlayerBuffer: EntryPlayerState = {
    x: 17.0,
    y: 0.0,
    z: 11.8,
    yaw: 0.05,
    velX: 0,
    velZ: 0,
    jumpOffset: 0,
    jumpVelY: 0,
  };

  // Player state (centered cleanly in Southside Plaza facing BMW i8 & Mercedes Sedan)
  private playerX = 17.0;
  private playerY = 0.0;
  private playerZ = 11.8;
  private playerYaw = 0.05;
  private prevPlayerYaw = 0.05;
  private playerVelX = 0;
  private playerVelZ = 0;
  private playerJumpVelY = 0;
  private playerJumpOffset = 0;
  private jumpPrepTimer = 0;
  private landingImpact = 0;
  private wasAirborne = false;
  private playerWaterDepth = 0;
  private playerSwimBlend = 0;
  private playerDiveDepth = 0;
  private cameraUnderwater = false;
  private activeFogDensity = 0.00022;
  private skyHorizonColor = new THREE.Color(0xdbe9f6);
  private underwaterColor = new THREE.Color(0x0b4c63);

  // Third-person, cockpit & aerial camera state
  private heliCameraMode: HelicopterCameraMode = 'third_person';
  private cockpitLookYaw = 0;
  private cockpitLookPitch = -0.15;
  private camYaw = Math.PI * 0.92;
  private camPitch = 0.3;
  private camPosCurrent = new THREE.Vector3(14, 4.5, 6);
  private camLookCurrent = new THREE.Vector3(17, 1.4, 14);
  private timeSinceManualCam = 5.0;
  private cameraShake = 0;
  private titleOrbitAngle = 0.55;

  // Input state
  private heldKeys: Record<string, boolean> = {};
  private pointerDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  public touchInput: TouchInputState = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    jumpPressed: false,
    swimUp: false,
    swimDive: false,
    throttle: 0,
    brakeReverse: 0,
    steerLeft: false,
    steerRight: false,
    heliPitch: 0,
    heliRoll: 0,
    heliAscend: false,
    heliDescend: false,
    heliYawLeft: false,
    heliYawRight: false,
    lookDeltaX: 0,
    lookDeltaY: 0,
  };

  // Loop & lifecycle
  private timer = new THREE.Timer();
  private frameId = 0;
  private disposed = false;
  private hudAccumulator = 0;
  private impactCooldown = 0;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onContextLostChange?: (lost: boolean) => void
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onContextLostChange = onContextLostChange;

    this.isSoftwareGl = detectSoftwareGl();
    const isMobileTouch =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window ||
        navigator.maxTouchPoints > 0 ||
        window.matchMedia?.('(pointer: coarse)')?.matches);
    this.qualityGovernor = new AdaptiveQualityGovernor({
      isSoftwareGl: this.isSoftwareGl,
      isMobileTouch,
    });
    const initialProfile = this.qualityGovernor.getProfile();
    this.activeMaxDpr = initialProfile.maxDpr;
    this.appliedShadowTierEnabled = !this.isSoftwareGl && initialProfile.shadowsEnabled;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, this.activeMaxDpr)
    );
    this.renderer.shadowMap.enabled = this.appliedShadowTierEnabled;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Scene & horizon-matched atmospheric fog calibrated for 10km terrain & ocean horizon
    this.scene = new THREE.Scene();
    const skyHorizon = new THREE.Color(0xdbe9f6);
    this.scene.background = skyHorizon;
    this.scene.fog = new THREE.FogExp2(0xdbe9f6, 0.00028);

    // Procedural studio IBL environment map
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    const aspect =
      (container.clientWidth || window.innerWidth) /
      Math.max(container.clientHeight || window.innerHeight, 1);
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.25, 10500);

    // Sunny daytime 3-point outdoor daylight rig (crisp directional sun shadows)
    const hemi = new THREE.HemisphereLight(0xaad6ff, 0x475569, 0.92);
    this.scene.add(hemi);

    const sunDir = new THREE.Vector3(46, 66, 32);
    this.sunLight = new THREE.DirectionalLight(0xfff2d8, 2.35);
    this.sunLight.position.copy(sunDir);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 165;
    const d = 42;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.022;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rimLight = new THREE.DirectionalLight(0xb8ddff, 0.48);
    rimLight.position.set(-42, 26, -36);
    this.scene.add(rimLight);

    // Sky Dome + Drifting Clouds
    this.skySystem = createSkyAndClouds(sunDir);
    this.scene.add(this.skySystem.group);

    // 10km x 10km Phase 01A World Terrain + Coastal Ocean + Islands
    this.worldTerrain = createWorldTerrain(this.isSoftwareGl);
    this.scene.add(this.worldTerrain.group);
    setRenderedTerrainSampler((x, z) => this.worldTerrain.sampleSurfaceHeight(x, z));

    // Preserved Test Town + Civic Park + Modern Villa + Character + Dual Vehicles
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const cityMats = createCityMaterials(maxAniso, this.isSoftwareGl);
    this.disposeMaterials = () => {
      cityMats.texturesToDispose.forEach((t) => t.dispose());
      cityMats.materialsToDispose.forEach((m) => m.dispose());
    };

    // Phase 01B: Inland River, Two Lakes, Waterfall Cascade + Primary River Bridges
    this.inlandWater = createInlandWaterSystem(this.isSoftwareGl);
    this.scene.add(this.inlandWater.group);
    this.bridges = createBridgesSystem(cityMats, this.isSoftwareGl);
    this.scene.add(this.bridges.group);
    setBridgePhysicsIntegration(
      this.bridges.getDeckElevationAt,
      this.bridges.barriers,
      this.bridges.bridges
    );

    // Phase 01C: Biome-Specific Instanced Forests, Boulders & Rural Vegetation
    this.vegetation = createVegetationSystem(cityMats, this.isSoftwareGl);
    this.scene.add(this.vegetation.group);

    // Underwater Reef Boulders, Coral Clusters & Swaying Ocean Kelp
    this.underwaterSystem = createUnderwaterSystem(this.isSoftwareGl);
    this.scene.add(this.underwaterSystem.group);

    const world = buildCityWorld(cityMats);
    this.colliders = world.colliders;
    this.house = world.house;
    this.disposeWorld = world.dispose;
    this.scene.add(world.group);

    const bmwRig = createDrivableCar();
    const mercedesRig = createMercedesSedan();
    const skywatchRig = createSkyWatchHelicopter(cityMats);
    this.vehicles = [
      {
        rig: bmwRig,
        x: 13.5,
        y: 0,
        z: 18.0,
        yaw: Math.PI,
        speed: 0,
        steerAngle: 0,
        suspensionHeave: 0,
        prevGroundY: 0,
        terrainPitch: 0,
        terrainRoll: 0,
        verticalVel: 0,
        engineStalled: false,
        totalWaterDepth: 0,
        immersionRatio: 0,
        wheelOffsets: [0, 0, 0, 0],
        spawnX: 13.5,
        spawnZ: 18.0,
        spawnYaw: Math.PI,
      },
      {
        rig: mercedesRig,
        x: 20.5,
        y: 0,
        z: 18.0,
        yaw: Math.PI,
        speed: 0,
        steerAngle: 0,
        suspensionHeave: 0,
        prevGroundY: 0,
        terrainPitch: 0,
        terrainRoll: 0,
        verticalVel: 0,
        engineStalled: false,
        totalWaterDepth: 0,
        immersionRatio: 0,
        wheelOffsets: [0, 0, 0, 0],
        spawnX: 20.5,
        spawnZ: 18.0,
        spawnYaw: Math.PI,
      },
      {
        rig: skywatchRig,
        x: 19.75,
        y: 0,
        z: 32.0,
        yaw: Math.PI,
        speed: 0,
        steerAngle: 0,
        suspensionHeave: 0,
        prevGroundY: 0,
        terrainPitch: 0,
        terrainRoll: 0,
        verticalVel: 0,
        engineStalled: false,
        totalWaterDepth: 0,
        immersionRatio: 0,
        wheelOffsets: [0, 0, 0, 0],
        spawnX: 19.75,
        spawnZ: 32.0,
        spawnYaw: Math.PI,
      },
    ];

    this.scene.add(this.playerRig.root);
    for (const v of this.vehicles) {
      this.scene.add(v.rig.root);
      if (v.rig.groundShadowMesh) {
        this.scene.add(v.rig.groundShadowMesh);
      }
    }

    this.applyQualityProfile(initialProfile);

    this.playerY = getGroundElevation(this.playerX, this.playerZ);
    const heliSpawnY = getGroundElevation(19.75, 32.0);
    resetHelicopterFlightState(this.heliFlight, 19.75, heliSpawnY, 32.0, Math.PI);
    this.heliAccumulator.accumulator = 0;
    this.syncActorTransforms();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.pushHudSnapshot();
    if (typeof document !== 'undefined') {
      this.timer.connect(document);
    }
    this.timer.reset();
    this.tick();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.setPhase('paused');
    } else if (this.phase === 'paused') {
      this.setPhase('playing');
    }
  }

  public setPhase(phase: GamePhase): void {
    this.phase = phase;
    if (phase === 'playing') {
      this.audio.unlock();
    } else {
      this.audio.updateEngine(false, 0, false);
      this.audio.updateHelicopter(false, 0);
      this.clearHeldInputs();
    }
    this.pushHudSnapshot();
  }

  public setCameraSensitivity(val: number): void {
    this.cameraSensitivity = val;
  }

  public setCameraDistanceScale(val: number): void {
    this.cameraDistanceScale = THREE.MathUtils.clamp(val, 0.72, 1.38);
    this.pushHudSnapshot();
  }

  public cycleCameraDistance(): void {
    if (this.cameraDistanceScale < 0.9) this.cameraDistanceScale = 1.0;
    else if (this.cameraDistanceScale < 1.15) this.cameraDistanceScale = 1.28;
    else this.cameraDistanceScale = 0.78;
    this.pushHudSnapshot();
  }

  public setGraphicsQuality(mode: GraphicsQualityMode): void {
    this.qualityGovernor.setMode(mode);
    this.applyQualityProfile(this.qualityGovernor.getProfile());
  }

  public setFpsCap(cap: FpsCapMode): void {
    this.fpsCap = cap;
    this.lastRenderAtMs = 0;
    this.qualityGovernor.setFpsCap(cap);
  }

  private applyQualityProfile(profile: QualityTierProfile): void {
    this.activeMaxDpr = profile.maxDpr;
    this.activeFogDensity = profile.fogDensity;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, this.activeMaxDpr)
    );
    if (this.camera.far !== profile.cameraFar) {
      this.camera.far = profile.cameraFar;
      this.camera.updateProjectionMatrix();
    }
    if (this.scene.fog instanceof THREE.FogExp2 && !this.cameraUnderwater) {
      this.scene.fog.density = profile.fogDensity;
    }
    this.worldTerrain.setOceanClearcoat(profile.oceanClearcoat);

    const allowDynamicLights = profile.tier !== 'performance' && !this.isSoftwareGl;
    for (const v of this.vehicles) {
      v.rig.setAllowDynamicLights?.(allowDynamicLights);
    }

    this.appliedShadowTierEnabled = !this.isSoftwareGl && profile.shadowsEnabled;
    if (this.sunLight.shadow.mapSize.x !== profile.shadowMapSize) {
      this.sunLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
    this.renderer.shadowMap.enabled = this.appliedShadowTierEnabled;
    this.sunLight.castShadow = this.appliedShadowTierEnabled;
  }

  public setCharacter(characterId: PlayerCharacterId): void {
    if (this.characterId === characterId) return;
    if (this.entryController.isActive()) {
      this.entryController.cancel(this.scene, this.playerRig, this.vehicles);
    }
    this.characterId = characterId;

    const prevRig = this.playerRig;
    const prevParent = prevRig.root.parent;
    if (prevParent) {
      prevParent.remove(prevRig.root);
    }
    prevRig.dispose();

    const nextRig = createPlayerCharacter(characterId);
    this.playerRig = nextRig;

    if (this.mode === 'car' || this.mode === 'helicopter') {
      const v = this.vehicles[this.activeVehicleIndex];
      v.rig.driverSeatAnchor.add(nextRig.root);
      nextRig.root.position.set(0, 0, 0);
      nextRig.root.rotation.set(0, 0, 0);
      nextRig.setSeatedPose(true, v.steerAngle, v.rig.seatingProfile);
      v.rig.setPilotSeated?.(true);
      nextRig.root.visible = !(this.mode === 'helicopter' && this.heliCameraMode === 'cockpit');
    } else {
      this.scene.add(nextRig.root);
      nextRig.setSeatedPose(false);
      nextRig.root.position.set(this.playerX, this.playerY, this.playerZ);
      nextRig.root.rotation.y = this.playerYaw;
      nextRig.root.visible = true;
    }

    this.pushHudSnapshot();
  }

  public toggleRunMode(): void {
    this.runMode = !this.runMode;
    this.touchInput.sprint = this.runMode;
    this.pushHudSnapshot();
  }

  public getRunMode(): boolean {
    return this.runMode;
  }

  public toggleSunglasses(): void {
    if (!this.playerRig.setSunglassesDown || !this.playerRig.getSunglassesDown) return;
    this.playerRig.setSunglassesDown(!this.playerRig.getSunglassesDown());
    this.pushHudSnapshot();
  }

  private getNearestVehicleIndex(): { index: number; dist: number } {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const d = Math.hypot(this.playerX - v.x, this.playerZ - v.z);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return { index: bestIdx, dist: bestDist };
  }

  public respawn(): void {
    this.entryController.cancel(this.scene, this.playerRig, this.vehicles);
    // Ensure character is detached back to scene root
    if (this.playerRig.root.parent !== this.scene) {
      this.scene.add(this.playerRig.root);
    }
    this.playerRig.setInteractionPose?.(null);
    this.playerRig.setSeatedPose(false);
    this.playerRig.root.visible = true;

    this.mode = 'foot';
    this.activeVehicleIndex = 0;
    this.playerX = 17.0;
    this.playerZ = 11.8;
    this.playerY = getGroundElevation(this.playerX, this.playerZ);
    this.playerYaw = 0.05;
    this.prevPlayerYaw = 0.05;
    this.playerVelX = 0;
    this.playerVelZ = 0;
    this.playerJumpVelY = 0;
    this.playerJumpOffset = 0;
    this.jumpPrepTimer = 0;
    this.landingImpact = 0;
    this.wasAirborne = false;
    this.playerWaterDepth = 0;
    this.playerSwimBlend = 0;
    this.playerDiveDepth = 0;
    this.cameraUnderwater = false;
    this.scene.background = this.skyHorizonColor;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.skyHorizonColor);
      this.scene.fog.density = this.activeFogDensity;
    }

    for (const v of this.vehicles) {
      v.x = v.spawnX;
      v.z = v.spawnZ;
      v.y = getGroundElevation(v.x, v.z);
      v.yaw = v.spawnYaw;
      v.speed = 0;
      v.steerAngle = 0;
      v.suspensionHeave = 0;
      v.prevGroundY = v.y;
      v.terrainPitch = 0;
      v.terrainRoll = 0;
      v.verticalVel = 0;
      v.engineStalled = false;
      v.totalWaterDepth = 0;
      v.immersionRatio = 0;
      v.wheelOffsets[0] = 0;
      v.wheelOffsets[1] = 0;
      v.wheelOffsets[2] = 0;
      v.wheelOffsets[3] = 0;
      v.rig.setDriverDoorProgress?.(null);
      v.rig.setDoorsOpen(false);
      v.rig.setPilotSeated?.(false);
      v.rig.setEngineRunning?.(false);
      v.rig.setSearchlightOn?.(false);
    }

    this.audio.updateHelicopter(false, 0);
    const heliSpawnY = getGroundElevation(19.75, 32.0);
    resetHelicopterFlightState(this.heliFlight, 19.75, heliSpawnY, 32.0, Math.PI);
    this.heliAccumulator.accumulator = 0;
    this.heliCameraMode = 'third_person';
    this.cockpitLookYaw = 0;
    this.cockpitLookPitch = -0.15;
    this.houseDoorOpen = false;
    this.camYaw = Math.PI * 0.92;
    this.camPitch = 0.3;
    this.syncActorTransforms();
    this.pushHudSnapshot();
  }

  private getCurrentInteraction(): InteractionAction {
    if (this.entryController.isActive()) {
      return null;
    }

    if (this.mode === 'car' || this.mode === 'helicopter') {
      const active = this.vehicles[this.activeVehicleIndex];
      return {
        type: 'exit_car',
        vehicleId: active.rig.id,
        label: `Exit ${active.rig.displayName}`,
      };
    }

    const nearest = this.getNearestVehicleIndex();
    if (nearest.dist <= CAR_ENTER_RADIUS) {
      const v = this.vehicles[nearest.index];
      return {
        type: 'enter_car',
        vehicleId: v.rig.id,
        label:
          v.rig.id === 'skywatch_helicopter'
            ? `Board ${v.rig.displayName}`
            : `Drive ${v.rig.displayName}`,
      };
    }

    const distToDoor = Math.hypot(
      this.playerX - HOUSE_BOUNDS.doorCenterX,
      this.playerZ - HOUSE_BOUNDS.doorZ
    );
    if (distToDoor <= DOOR_INTERACT_RADIUS) {
      const inside = isPointInsideHouse(this.playerX, this.playerZ);
      return {
        type: 'toggle_door',
        label: this.houseDoorOpen
          ? 'Close Door'
          : inside
            ? 'Open Door to Exit'
            : 'Open Door',
        isOpen: this.houseDoorOpen,
      };
    }
    return null;
  }

  public performPrimaryInteraction(): void {
    if (this.phase !== 'playing' || this.entryController.isActive()) return;
    this.audio.unlock();

    const action = this.getCurrentInteraction();
    if (!action) return;

    if (action.type === 'enter_car' || action.type === 'exit_car') {
      this.toggleEnterExitCar();
    } else if (action.type === 'toggle_door') {
      this.houseDoorOpen = !this.houseDoorOpen;
      this.audio.playDoorTransition(this.houseDoorOpen);
      this.pushHudSnapshot();
    }
  }

  public toggleVehicleDoors(): void {
    if (this.phase !== 'playing' || this.entryController.isActive()) return;
    this.audio.unlock();

    let targetIdx = -1;
    if (this.mode === 'car' || this.mode === 'helicopter') {
      targetIdx = this.activeVehicleIndex;
    } else {
      const nearest = this.getNearestVehicleIndex();
      if (nearest.dist <= CAR_ENTER_RADIUS) {
        targetIdx = nearest.index;
      }
    }
    if (targetIdx < 0) return;

    const target = this.vehicles[targetIdx];
    const nextOpen = !target.rig.getDoorsOpen();
    target.rig.setDoorsOpen(nextOpen);
    this.audio.playDoorTransition(nextOpen);
    this.pushHudSnapshot();
  }

  public toggleHelicopterEngine(): void {
    if (this.phase !== 'playing' || this.entryController.isActive()) return;
    if (this.mode !== 'helicopter') return;
    this.audio.unlock();
    const active = this.vehicles[this.activeVehicleIndex];
    active?.rig.toggleEngine?.();
    this.pushHudSnapshot();
  }

  public toggleHelicopterSearchlight(): void {
    if (this.phase !== 'playing' || this.entryController.isActive()) return;
    if (this.mode !== 'helicopter') return;
    this.audio.unlock();
    const active = this.vehicles[this.activeVehicleIndex];
    active?.rig.toggleSearchlight?.();
    this.pushHudSnapshot();
  }

  public toggleHelicopterCameraMode(): void {
    if (this.phase !== 'playing' || this.entryController.isActive()) return;
    if (this.mode !== 'helicopter') return;
    const order: HelicopterCameraMode[] = ['third_person', 'cockpit', 'aerial'];
    const nextIdx = (order.indexOf(this.heliCameraMode) + 1) % order.length;
    this.heliCameraMode = order[nextIdx];
    this.applyHeliCameraModeState();
    this.pushHudSnapshot();
  }

  private applyHeliCameraModeState(): void {
    const inHeli = this.mode === 'helicopter' && !this.entryController.isActive();
    const isCockpit = inHeli && this.heliCameraMode === 'cockpit';
    this.playerRig.root.visible = !isCockpit;
    if (isCockpit) {
      this.cockpitLookYaw = 0;
      this.cockpitLookPitch = -0.15;
    } else {
      this.camera.up.set(0, 1, 0);
      this.timeSinceManualCam = 2.0;
    }
  }

  private readEntryPlayerState(): EntryPlayerState {
    this.entryPlayerBuffer.x = this.playerX;
    this.entryPlayerBuffer.y = this.playerY;
    this.entryPlayerBuffer.z = this.playerZ;
    this.entryPlayerBuffer.yaw = this.playerYaw;
    this.entryPlayerBuffer.velX = this.playerVelX;
    this.entryPlayerBuffer.velZ = this.playerVelZ;
    this.entryPlayerBuffer.jumpOffset = this.playerJumpOffset;
    this.entryPlayerBuffer.jumpVelY = this.playerJumpVelY;
    return this.entryPlayerBuffer;
  }

  private writeEntryPlayerState(s: EntryPlayerState): void {
    this.playerX = s.x;
    this.playerY = s.y;
    this.playerZ = s.z;
    this.playerYaw = s.yaw;
    this.playerVelX = s.velX;
    this.playerVelZ = s.velZ;
    this.playerJumpOffset = s.jumpOffset;
    this.playerJumpVelY = s.jumpVelY;
  }

  public toggleEnterExitCar(): void {
    if (this.phase !== 'playing' || this.entryController.isActive()) return;
    this.audio.unlock();

    if (this.mode === 'foot') {
      const nearest = this.getNearestVehicleIndex();
      if (nearest.dist <= CAR_ENTER_RADIUS) {
        this.jumpPrepTimer = 0;
        this.landingImpact = 0;
        this.wasAirborne = false;
        const pState = this.readEntryPlayerState();
        const started = this.entryController.startEntry(
          nearest.index,
          this.vehicles,
          pState,
          this.colliders,
          PLAYABLE_WORLD_BOUNDS,
          this.houseDoorOpen
        );
        if (started) {
          this.writeEntryPlayerState(pState);
          this.activeVehicleIndex = nearest.index;
          this.timeSinceManualCam = 2.0;
          this.pushHudSnapshot();
        }
      }
    } else {
      if (this.mode === 'helicopter' && this.heliFlight.agl > HELI_SAFE_EXIT_MAX_AGL) {
        return;
      }
      if (this.mode === 'helicopter') {
        this.heliFlight.vx = 0;
        this.heliFlight.vy = 0;
        this.heliFlight.vz = 0;
      }
      const started = this.entryController.startExit(
        this.activeVehicleIndex,
        this.vehicles,
        this.colliders,
        PLAYABLE_WORLD_BOUNDS,
        this.houseDoorOpen
      );
      if (started) {
        this.pushHudSnapshot();
      }
    }
  }

  private clearHeldInputs(): void {
    Object.keys(this.heldKeys).forEach((k) => {
      this.heldKeys[k] = false;
    });
    this.touchInput.moveX = 0;
    this.touchInput.moveY = 0;
    this.touchInput.swimUp = false;
    this.touchInput.swimDive = false;
    this.touchInput.throttle = 0;
    this.touchInput.brakeReverse = 0;
    this.touchInput.steerLeft = false;
    this.touchInput.steerRight = false;
    this.touchInput.heliPitch = 0;
    this.touchInput.heliRoll = 0;
    this.touchInput.heliAscend = false;
    this.touchInput.heliDescend = false;
    this.touchInput.heliYawLeft = false;
    this.touchInput.heliYawRight = false;
    this.pointerDragging = false;
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.phase === 'playing' || this.phase === 'paused') {
        this.togglePause();
      }
      return;
    }

    if (this.phase !== 'playing') return;

    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) {
      if (this.mode === 'foot' && !this.entryController.isActive()) {
        this.toggleRunMode();
      }
    }

    if ((e.code === 'KeyF' || e.code === 'KeyE') && !e.repeat) {
      this.performPrimaryInteraction();
      return;
    }

    if (e.code === 'KeyG' && !e.repeat) {
      this.toggleVehicleDoors();
      return;
    }

    if (e.code === 'KeyV' && !e.repeat) {
      this.cycleCameraDistance();
      return;
    }

    if (e.code === 'KeyT' && !e.repeat) {
      this.toggleSunglasses();
      return;
    }

    if (e.code === 'KeyI' && !e.repeat) {
      if (this.mode === 'helicopter' && !this.entryController.isActive()) {
        this.toggleHelicopterEngine();
      }
      return;
    }

    if (e.code === 'KeyL' && !e.repeat) {
      if (this.mode === 'helicopter' && !this.entryController.isActive()) {
        this.toggleHelicopterSearchlight();
      }
      return;
    }

    if (e.code === 'KeyC' && !e.repeat) {
      if (this.mode === 'helicopter' && !this.entryController.isActive()) {
        this.toggleHelicopterCameraMode();
        return;
      }
    }

    if (e.code === 'Space' && this.mode === 'foot' && !this.entryController.isActive() && !e.repeat) {
      this.touchInput.jumpPressed = true;
    }

    this.heldKeys[e.code] = true;
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.heldKeys[e.code] = false;
  };

  private onWindowBlur = () => {
    this.clearHeldInputs();
  };

  private onPointerDown = (e: PointerEvent) => {
    if (e.target !== this.renderer.domElement) return;
    if (this.phase === 'playing') {
      this.audio.unlock();
    }
    this.pointerDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.pointerDragging || this.phase !== 'playing') return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.applyCameraDelta(dx, dy);
  };

  private onPointerUp = () => {
    this.pointerDragging = false;
  };

  private onWheel = (e: WheelEvent) => {
    if (this.phase !== 'playing') return;
    const delta = e.deltaY * 0.0008;
    this.setCameraDistanceScale(this.cameraDistanceScale + delta);
  };

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(this.container.clientHeight || window.innerHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, this.activeMaxDpr)
    );
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.clearHeldInputs();
    this.audio.updateEngine(false, 0, false);
    this.audio.updateHelicopter(false, 0);
    this.onContextLostChange?.(true);
  };

  private onContextRestored = () => {
    this.contextLost = false;
    this.timer.reset();
    this.lastRenderAtMs = 0;
    this.applyQualityProfile(this.qualityGovernor.getProfile());
    this.onContextLostChange?.(false);
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('resize', this.onResize);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('wheel', this.onWheel, { passive: true });
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  private applyCameraDelta(dx: number, dy: number): void {
    const sens = 0.0052 * this.cameraSensitivity;
    if (
      this.mode === 'helicopter' &&
      this.heliCameraMode === 'cockpit' &&
      !this.entryController.isActive()
    ) {
      this.cockpitLookYaw = THREE.MathUtils.clamp(
        this.cockpitLookYaw - dx * sens * 0.9,
        -1.32,
        1.32
      );
      this.cockpitLookPitch = THREE.MathUtils.clamp(
        this.cockpitLookPitch + dy * sens * 0.72,
        -0.58,
        0.48
      );
      this.timeSinceManualCam = 0;
      return;
    }
    this.camYaw -= dx * sens;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * sens * 0.78, 0.06, 0.92);
    this.timeSinceManualCam = 0;
  }

  private updatePlayer(dt: number): void {
    let inX = this.touchInput.moveX;
    let inY = this.touchInput.moveY;

    if (this.heldKeys['KeyW'] || this.heldKeys['ArrowUp']) inY += 1;
    if (this.heldKeys['KeyS'] || this.heldKeys['ArrowDown']) inY -= 1;
    if (this.heldKeys['KeyA'] || this.heldKeys['ArrowLeft']) inX -= 1;
    if (this.heldKeys['KeyD'] || this.heldKeys['ArrowRight']) inX += 1;

    const mag = Math.hypot(inX, inY);
    if (mag > 1) {
      inX /= mag;
      inY /= mag;
    }

    const moveProfile = this.playerRig.movementProfile;
    const isSprinting = mag > 0.08 && this.runMode;

    // Modulate movement speed naturally across dry land -> shallow wading -> surface swimming
    const wadeT = THREE.MathUtils.clamp((this.playerWaterDepth - 0.05) / 0.73, 0, 1);
    const landOrWadeSpeed =
      (isSprinting ? moveProfile.runSpeed : moveProfile.walkSpeed) * (1 - 0.34 * wadeT);
    const swimSpeed = isSprinting ? 3.35 : 2.35;
    const baseMaxSpeed = THREE.MathUtils.lerp(landOrWadeSpeed, swimSpeed, this.playerSwimBlend);

    const targetSpeed = mag > 0.08 ? baseMaxSpeed * Math.min(mag, 1) : 0;

    const camFwdX = -Math.sin(this.camYaw);
    const camFwdZ = -Math.cos(this.camYaw);
    const camRightX = Math.cos(this.camYaw);
    const camRightZ = -Math.sin(this.camYaw);

    const wishX = camFwdX * inY + camRightX * inX;
    const wishZ = camFwdZ * inY + camRightZ * inX;
    const wishLen = Math.hypot(wishX, wishZ);

    let targetVelX = 0;
    let targetVelZ = 0;
    if (wishLen > 0.01) {
      targetVelX = (wishX / wishLen) * targetSpeed;
      targetVelZ = (wishZ / wishLen) * targetSpeed;

      const targetYaw = Math.atan2(wishX, wishZ);
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * (1 - Math.exp(-13 * dt));
    }

    const velDamp = THREE.MathUtils.lerp(14, 7.5, this.playerSwimBlend);
    this.playerVelX = THREE.MathUtils.damp(this.playerVelX, targetVelX, velDamp, dt);
    this.playerVelZ = THREE.MathUtils.damp(this.playerVelZ, targetVelZ, velDamp, dt);

    // Jump on dry/shallow ground only; disable jump while swimming
    if (this.playerSwimBlend > 0.35) {
      this.touchInput.jumpPressed = false;
      this.jumpPrepTimer = 0;
      this.playerJumpOffset = THREE.MathUtils.damp(this.playerJumpOffset, 0, 14, dt);
      if (this.playerJumpOffset < 0.01) this.playerJumpOffset = 0;
      this.playerJumpVelY = 0;
      this.wasAirborne = false;
    } else {
      if (
        this.touchInput.jumpPressed &&
        this.playerJumpOffset <= 0.005 &&
        this.jumpPrepTimer <= 0
      ) {
        this.jumpPrepTimer = 0.065;
      }
      this.touchInput.jumpPressed = false;

      if (this.jumpPrepTimer > 0) {
        this.jumpPrepTimer = Math.max(0, this.jumpPrepTimer - dt);
        if (this.jumpPrepTimer === 0) {
          this.playerJumpVelY = 6.25;
          this.wasAirborne = true;
        }
      }

      if (this.playerJumpOffset > 0 || this.playerJumpVelY !== 0) {
        this.playerJumpVelY -= 18.5 * dt;
        this.playerJumpOffset += this.playerJumpVelY * dt;
        if (this.playerJumpOffset <= 0) {
          this.playerJumpOffset = 0;
          this.playerJumpVelY = 0;
          if (this.wasAirborne) {
            this.wasAirborne = false;
            this.landingImpact = 1.0;
            this.audio.playFootstep(true);
          }
        }
      }
    }

    this.landingImpact = THREE.MathUtils.damp(this.landingImpact, 0, 12, dt);
    if (this.landingImpact < 0.01) this.landingImpact = 0;

    // Apply subtle downstream inland river current drift while swimming
    let flowVelX = 0;
    let flowVelZ = 0;
    if (this.playerSwimBlend > 0.25) {
      const flow = getWaterFlowVectorAt(this.playerX, this.playerZ);
      const currentScale = this.playerSwimBlend * 0.85;
      flowVelX = flow.vx * currentScale;
      flowVelZ = flow.vz * currentScale;
    }

    const nextX = this.playerX + (this.playerVelX + flowVelX) * dt;
    const nextZ = this.playerZ + (this.playerVelZ + flowVelZ) * dt;

    const resolved = resolveCircleColliders(
      nextX,
      nextZ,
      0.38,
      this.colliders,
      PLAYABLE_WORLD_BOUNDS,
      this.houseDoorOpen,
      this.playerY
    );

    const terrainSafe = resolvePlayerTerrainMovement(
      this.playerX,
      this.playerZ,
      resolved.x,
      resolved.z,
      this.playerWaterDepth > 0.02,
      this.playerY
    );
    resolved.x = terrainSafe.x;
    resolved.z = terrainSafe.z;

    // Resolve against ALL parked/moving vehicles
    for (const v of this.vehicles) {
      const vsCar = resolvePlayerVsCar(resolved.x, resolved.z, 0.38, v.x, v.z, v.yaw);
      resolved.x = vsCar.x;
      resolved.z = vsCar.z;
    }
    this.playerX = resolved.x;
    this.playerZ = resolved.z;

    // Recompute synchronized water depth & target elevation (surface swim + 3D ocean diving -> riverbank/bridge walk)
    const groundY = getGroundElevation(this.playerX, this.playerZ, this.playerY);
    const waterY = getWaterSurfaceElevation(this.playerX, this.playerZ, groundY);
    const waterDepth = waterY !== null ? Math.max(0, waterY - groundY) : 0;
    this.playerWaterDepth = waterDepth;

    const inDeepSwim = waterY !== null && waterDepth > 0.78;
    this.playerSwimBlend = THREE.MathUtils.damp(this.playerSwimBlend, inDeepSwim ? 1 : 0, 10, dt);
    if (this.playerSwimBlend < 0.005 && !inDeepSwim) this.playerSwimBlend = 0;

    if (inDeepSwim && waterY !== null) {
      const surfaceChestY = waterY - 1.18;
      const maxDiveDepth = Math.max(0, surfaceChestY - (groundY + 0.08));
      const wantDive =
        Boolean(this.heldKeys['KeyC'] || this.heldKeys['ControlLeft']) || this.touchInput.swimDive;
      const wantSurface = Boolean(this.heldKeys['Space']) || this.touchInput.swimUp;
      if (wantDive && maxDiveDepth > 0.2) {
        this.playerDiveDepth += 2.9 * dt;
      } else if (wantSurface) {
        this.playerDiveDepth -= 3.6 * dt;
      } else if (this.playerDiveDepth > 0) {
        // Gentle positive buoyancy toward surface when idle
        this.playerDiveDepth = Math.max(0, this.playerDiveDepth - 0.32 * dt);
      }
      this.playerDiveDepth = THREE.MathUtils.clamp(this.playerDiveDepth, 0, maxDiveDepth);
    } else {
      this.playerDiveDepth = THREE.MathUtils.damp(this.playerDiveDepth, 0, 12, dt);
      if (this.playerDiveDepth < 0.01) this.playerDiveDepth = 0;
    }

    const swimSurfaceY =
      waterY !== null ? Math.max(groundY + 0.05, waterY - 1.18 - this.playerDiveDepth) : groundY;
    const targetPlayerY = THREE.MathUtils.lerp(groundY, swimSurfaceY, this.playerSwimBlend);
    this.playerY = Math.max(groundY, THREE.MathUtils.damp(this.playerY, targetPlayerY, 18, dt));

    let yawDelta = this.playerYaw - this.prevPlayerYaw;
    while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
    while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
    const yawRate = dt > 0.0001 ? yawDelta / dt : 0;
    this.prevPlayerYaw = this.playerYaw;

    const jumpPrepNorm = this.jumpPrepTimer > 0 ? 1 - this.jumpPrepTimer / 0.065 : 0;
    const horizSpeed = Math.hypot(this.playerVelX, this.playerVelZ);
    const animResult = this.playerRig.updateAnimation(
      horizSpeed,
      moveProfile.runSpeed,
      this.playerJumpOffset,
      dt,
      {
        yawRate,
        isRunningMode: this.runMode,
        jumpPrep: jumpPrepNorm,
        landingImpact: this.landingImpact,
        moveSign: 1,
        swimFactor: this.playerSwimBlend,
      }
    );
    if (animResult.footstepTriggered && this.playerSwimBlend < 0.45) {
      this.audio.playFootstep(isSprinting);
    }
  }

  private sampleVehicleTerrainSupport(v: VehicleInstance): VehicleTerrainSupport {
    const dp = v.rig.dynamicsProfile;
    const cos = Math.cos(v.yaw);
    const sin = Math.sin(v.yaw);

    const sampleAt = (lx: number, lz: number) =>
      getGroundElevation(v.x + lx * cos + lz * sin, v.z - lx * sin + lz * cos, v.y);

    const hFL = sampleAt(dp.trackHalf, dp.frontAxleZ);
    const hFR = sampleAt(-dp.trackHalf, dp.frontAxleZ);
    const hRL = sampleAt(dp.trackHalf, dp.rearAxleZ);
    const hRR = sampleAt(-dp.trackHalf, dp.rearAxleZ);
    const hCenter = getGroundElevation(v.x, v.z, v.y);

    const frontY = 0.5 * (hFL + hFR);
    const rearY = 0.5 * (hRL + hRR);
    const leftY = 0.5 * (hFL + hRL);
    const rightY = 0.5 * (hFR + hRR);

    // Three.js YXZ Euler: R_y(yaw)*R_x(pitch)*R_z(roll) ->
    // nose-up (frontY > rearY) requires negative X pitch; left-up (leftY > rightY) requires positive Z roll.
    const rawPitch = -Math.atan2(frontY - rearY, dp.wheelBase);
    const rawRoll = Math.atan2(leftY - rightY, dp.trackHalf * 2);
    const targetPitch = THREE.MathUtils.clamp(rawPitch, -0.82, 0.82);
    const targetRoll = THREE.MathUtils.clamp(rawRoll, -0.62, 0.62);

    const avgWheelY = 0.25 * (hFL + hFR + hRL + hRR);
    const midZ = 0.5 * (dp.frontAxleZ + dp.rearAxleZ);
    const planeCenterY = avgWheelY + midZ * Math.sin(targetPitch);
    const bedSupportY = Math.max(planeCenterY, hCenter - 0.12);

    // Per-wheel residual displacement clamped neatly inside wheel arches
    const sinPitch = Math.sin(v.terrainPitch);
    const sinRollCosPitch = Math.sin(v.terrainRoll) * Math.cos(v.terrainPitch);
    const calcOffset = (lx: number, lz: number, groundY: number) => {
      const planeWheelY = v.y + lx * sinRollCosPitch - lz * sinPitch;
      return THREE.MathUtils.clamp(groundY - planeWheelY, -0.09, 0.085);
    };

    v.wheelOffsets[0] = calcOffset(dp.trackHalf, dp.frontAxleZ, hFL);
    v.wheelOffsets[1] = calcOffset(-dp.trackHalf, dp.frontAxleZ, hFR);
    v.wheelOffsets[2] = calcOffset(dp.trackHalf, dp.rearAxleZ, hRL);
    v.wheelOffsets[3] = calcOffset(-dp.trackHalf, dp.rearAxleZ, hRR);

    _supportOut.frontY = frontY;
    _supportOut.rearY = rearY;
    _supportOut.leftY = leftY;
    _supportOut.rightY = rightY;
    _supportOut.bedSupportY = bedSupportY;
    _supportOut.targetPitch = targetPitch;
    _supportOut.targetRoll = targetRoll;
    _supportOut.fwdSlopeTan = (frontY - rearY) / dp.wheelBase;
    return _supportOut;
  }

  private sampleHeliSupportElevation = (x: number, z: number, refY: number): number => {
    const groundY = getGroundElevation(x, z, refY);
    const waterY = getWaterSurfaceElevation(x, z, groundY);
    if (waterY !== null && waterY - groundY > 0.35) {
      return Math.max(groundY, waterY - 0.32);
    }
    return groundY;
  };

  private updateVehicles(dt: number): void {
    let throttle = this.touchInput.throttle;
    let brakeRev = this.touchInput.brakeReverse;
    let steerInput = 0;

    if (this.heldKeys['KeyW'] || this.heldKeys['ArrowUp']) throttle = 1;
    if (this.heldKeys['KeyS'] || this.heldKeys['ArrowDown']) brakeRev = 1;
    if (this.heldKeys['KeyA'] || this.heldKeys['ArrowLeft']) steerInput += 1;
    if (this.heldKeys['KeyD'] || this.heldKeys['ArrowRight']) steerInput -= 1;
    if (this.touchInput.steerLeft) steerInput += 1;
    if (this.touchInput.steerRight) steerInput -= 1;
    steerInput = THREE.MathUtils.clamp(steerInput, -1, 1);

    const handbrake = Boolean(this.heldKeys['Space']);
    const transitioning = this.entryController.isActive();

    for (let idx = 0; idx < this.vehicles.length; idx++) {
      const v = this.vehicles[idx];
      if (v.rig.id === 'skywatch_helicopter') {
        const isPiloted =
          !transitioning && this.mode === 'helicopter' && idx === this.activeVehicleIndex;
        let pitchCmd = this.touchInput.heliPitch;
        let rollCmd = this.touchInput.heliRoll;
        let yawCmd = 0;
        let collectiveCmd = 0;

        if (this.heldKeys['KeyW'] || this.heldKeys['ArrowUp']) pitchCmd += 1;
        if (this.heldKeys['KeyS'] || this.heldKeys['ArrowDown']) pitchCmd -= 1;
        if (this.heldKeys['ArrowLeft']) rollCmd -= 1;
        if (this.heldKeys['ArrowRight']) rollCmd += 1;
        if (this.touchInput.heliYawLeft || this.heldKeys['KeyA']) yawCmd += 1;
        if (this.touchInput.heliYawRight || this.heldKeys['KeyD']) yawCmd -= 1;
        if (this.touchInput.heliAscend || this.heldKeys['Space']) collectiveCmd += 1;
        if (
          this.touchInput.heliDescend ||
          this.heldKeys['ShiftLeft'] ||
          this.heldKeys['ShiftRight']
        ) {
          collectiveCmd -= 1;
        }

        this.heliInputBuffer.pitch = THREE.MathUtils.clamp(pitchCmd, -1, 1);
        this.heliInputBuffer.roll = THREE.MathUtils.clamp(rollCmd, -1, 1);
        this.heliInputBuffer.yaw = THREE.MathUtils.clamp(yawCmd, -1, 1);
        this.heliInputBuffer.collective = THREE.MathUtils.clamp(collectiveCmd, -1, 1);

        const engState = v.rig.getEngineState?.() ?? 'off';
        const rpm = v.rig.getRotorRpm?.() ?? 0;
        const enginePowered = engState === 'starting' || engState === 'running';

        this.heliFlight.x = v.x;
        this.heliFlight.y = v.y;
        this.heliFlight.z = v.z;
        this.heliFlight.yaw = v.yaw;

        const fixedSteps = consumeFixedSteps(this.heliAccumulator, dt);
        let maxStepImpact = 0;
        for (let step = 0; step < fixedSteps; step++) {
          stepHelicopterFlight(this.heliFlight, {
            dt: HELI_FIXED_DT,
            rotorRpm: rpm,
            enginePowered,
            isPiloted,
            input: this.heliInputBuffer,
            sampleSupportElevation: this.sampleHeliSupportElevation,
            resolveObstacleCollision: (stepState, prevSubY) => {
              resolveHelicopterObstacles(
                stepState,
                prevSubY,
                this.colliders,
                this.houseDoorOpen,
                this.vegetation.queryNearbyObstacles,
                this.bridges.bridges
              );
            },
            sweepObstacleCollision: (startX, startY, startZ, stepState) => {
              sweepHelicopterObstacles(
                startX,
                startY,
                startZ,
                stepState,
                this.colliders,
                this.houseDoorOpen,
                this.vegetation.queryNearbyObstacles,
                this.bridges.bridges
              );
            },
          });
          if (this.heliFlight.lastImpactSpeed > maxStepImpact) {
            maxStepImpact = this.heliFlight.lastImpactSpeed;
          }

          // Keep grounded skids clear of parked cars near Test Town spawn
          if (this.heliFlight.agl < 1.6) {
            for (let j = 0; j < this.vehicles.length; j++) {
              if (j === idx) continue;
              const other = this.vehicles[j];
              const carHit = resolveCarVsCar(
                this.heliFlight.x,
                this.heliFlight.z,
                this.heliFlight.yaw,
                other.x,
                other.z,
                other.yaw
              );
              if (carHit.collided) {
                this.heliFlight.x = carHit.x;
                this.heliFlight.z = carHit.z;
                this.heliFlight.vx *= 0.4;
                this.heliFlight.vz *= 0.4;
              }
            }
          }
        }
        this.heliFlight.lastImpactSpeed = maxStepImpact;

        if (isPiloted && this.heliFlight.lastImpactSpeed > 1.8 && this.impactCooldown <= 0) {
          const strength = Math.min(1, this.heliFlight.lastImpactSpeed / 36);
          this.audio.playImpact(strength);
          this.cameraShake = Math.max(
            this.cameraShake,
            Math.min(0.42, 0.08 + strength * 0.34)
          );
          this.impactCooldown = 0.24;
        }

        v.x = this.heliFlight.x;
        v.y = this.heliFlight.y;
        v.z = this.heliFlight.z;
        v.yaw = this.heliFlight.yaw;
        v.terrainPitch = this.heliFlight.pitch;
        v.terrainRoll = this.heliFlight.roll;
        v.speed = this.heliFlight.totalSpeed;
        v.steerAngle = this.heliInputBuffer.yaw * 0.42;
        v.suspensionHeave = 0;
        v.verticalVel = this.heliFlight.vy;

        v.rig.updateVisuals(
          v.speed,
          v.steerAngle,
          false,
          false,
          this.heliFlight.pitch,
          this.heliFlight.roll,
          0,
          dt,
          v.wheelOffsets,
          this.heliFlight.collectiveLoad
        );

        if (v.rig.updateHelicopterCockpit) {
          const headingDegRaw =
            (Math.atan2(Math.sin(v.yaw), -Math.cos(v.yaw)) * 180) / Math.PI;
          _heliTelemetryBuffer.isCockpitView =
            isPiloted && this.heliCameraMode === 'cockpit';
          _heliTelemetryBuffer.isPiloted = isPiloted;
          _heliTelemetryBuffer.airspeedMps = this.heliFlight.totalSpeed;
          _heliTelemetryBuffer.forwardSpeedMps = this.heliFlight.forwardSpeed;
          _heliTelemetryBuffer.altitudeAgl = this.heliFlight.agl;
          _heliTelemetryBuffer.altitudeMsl = this.heliFlight.y;
          _heliTelemetryBuffer.verticalSpeedMps = this.heliFlight.vy;
          _heliTelemetryBuffer.headingDeg = ((headingDegRaw % 360) + 360) % 360;
          _heliTelemetryBuffer.pitchRad = this.heliFlight.pitch;
          _heliTelemetryBuffer.rollRad = this.heliFlight.roll;
          _heliTelemetryBuffer.rotorRpm = rpm;
          _heliTelemetryBuffer.engineState = engState;
          _heliTelemetryBuffer.collectiveLoad = this.heliFlight.collectiveLoad;
          _heliTelemetryBuffer.ceilingWarning = this.heliFlight.ceilingWarning;
          _heliTelemetryBuffer.highSinkWarning = this.heliFlight.highSinkWarning;
          _heliTelemetryBuffer.worldX = v.x;
          _heliTelemetryBuffer.worldZ = v.z;
          _heliTelemetryBuffer.cyclicPitchCmd = this.heliInputBuffer.pitch;
          _heliTelemetryBuffer.cyclicRollCmd = this.heliInputBuffer.roll;
          _heliTelemetryBuffer.collectiveCmd = this.heliInputBuffer.collective;
          _heliTelemetryBuffer.yawCmd = this.heliInputBuffer.yaw;
          _heliTelemetryBuffer.searchlightOn = Boolean(v.rig.isSearchlightOn?.());
          v.rig.updateHelicopterCockpit(_heliTelemetryBuffer, dt);
        }

        const speedAudioLoad = Math.min(0.45, this.heliFlight.horizontalSpeed * 0.0035);
        const audioLoad = Math.min(1, this.heliFlight.collectiveLoad + speedAudioLoad);
        if (isPiloted) {
          this.playerRig.setSeatedPose(true, v.steerAngle, v.rig.seatingProfile);
          if (this.phase === 'playing') {
            this.audio.updateEngine(false, 0, false);
            this.audio.updateHelicopter(true, rpm, audioLoad);
          }
        } else if (this.mode !== 'car' && this.phase === 'playing') {
          if (rpm > 0.015) {
            const dist = Math.hypot(this.playerX - v.x, this.playerZ - v.z);
            const atten = Math.max(0, 1 - dist / 32);
            this.audio.updateHelicopter(atten > 0.02, rpm * atten, audioLoad * atten);
          } else {
            this.audio.updateHelicopter(false, 0);
          }
        }
        continue;
      }

      const dp = v.rig.dynamicsProfile;
      const isDriven = !transitioning && this.mode === 'car' && idx === this.activeVehicleIndex;

      // 1. Sample 4-wheel rendered terrain contact + separated water surface / immersion
      const preSupport = this.sampleVehicleTerrainSupport(v);
      const waterSurfaceY = getWaterSurfaceElevation(v.x, v.z, preSupport.bedSupportY);

      v.totalWaterDepth =
        waterSurfaceY !== null ? Math.max(0, waterSurfaceY - preSupport.bedSupportY) : 0;

      if (waterSurfaceY !== null) {
        const cosP = Math.cos(v.terrainPitch);
        const sillWorldY = v.y + dp.sillHeight * cosP;
        const intakeWorldY =
          v.y + dp.intakeHeight * cosP - dp.frontAxleZ * 0.65 * Math.sin(v.terrainPitch);
        const roofWorldY = v.y + dp.roofHeight * cosP;
        const hullSpan = Math.max(0.4, roofWorldY - sillWorldY);
        v.immersionRatio = THREE.MathUtils.clamp(
          (waterSurfaceY - sillWorldY) / hullSpan,
          0,
          1.35
        );
        const intakeSubmerged = waterSurfaceY >= intakeWorldY;
        if (intakeSubmerged || v.immersionRatio >= 0.58) {
          v.engineStalled = true;
        } else if (v.immersionRatio < 0.35) {
          v.engineStalled = false;
        }
      } else {
        v.immersionRatio = 0;
        v.engineStalled = false;
      }

      // 2. Terrain slope gravity & vehicle-specific tire traction (massKg, driveAccel, drivetrainGrip)
      const gradeAngle = Math.atan2(preSupport.frontY - preSupport.rearY, dp.wheelBase);
      const slopeInfo = getGroundSlope(v.x, v.z, 1.45, v.y);
      const isOnGround = v.y - preSupport.bedSupportY <= 0.18 && v.immersionRatio < 0.55;
      const uphillGradeTan =
        v.speed >= -0.2
          ? Math.max(0, preSupport.fwdSlopeTan)
          : Math.max(0, -preSupport.fwdSlopeTan);

      // Progressive traction roll-off between vehicle grip threshold and confirmed 45° limit (tan=1.0)
      const gripStart = 0.58 * dp.drivetrainGrip;
      const gripLimit = Math.min(dp.maxClimbSlopeTan, 0.72 + 0.28 * dp.drivetrainGrip);
      const slopeExcessT = THREE.MathUtils.clamp(
        (uphillGradeTan - gripStart) / Math.max(0.08, gripLimit + 0.04 - gripStart),
        0,
        1
      );
      const smoothSlip = slopeExcessT * slopeExcessT * (3 - 2 * slopeExcessT);
      const slopeTraction =
        uphillGradeTan > dp.maxClimbSlopeTan ? 0.08 : 1 - smoothSlip * 0.78;
      const waterPowerScale = v.engineStalled
        ? 0
        : THREE.MathUtils.clamp(1 - v.immersionRatio * 1.45, 0, 1);
      const effectiveTraction = (isOnGround ? slopeTraction : 0.25) * waterPowerScale;

      let accelPitch = 0;
      const hasDriveInput = isDriven && !handbrake && (throttle > 0.05 || brakeRev > 0.05);

      if (isDriven) {
        if (handbrake) {
          const sign = Math.sign(v.speed);
          v.speed = Math.max(0, Math.abs(v.speed) - CAR_BRAKE_DECEL * 1.25 * dt) * sign;
          if (Math.abs(v.speed) < 0.25) v.speed = 0;
          accelPitch = sign * 0.045;
        } else if (throttle > 0.05) {
          if (v.speed < -0.5) {
            v.speed += CAR_BRAKE_DECEL * waterPowerScale * dt;
          } else if (!v.engineStalled) {
            const speedRatio = Math.max(0, v.speed) / dp.maxForwardSpeed;
            const torqueFactor = 1.15 - 0.48 * speedRatio;
            const massScale = 1600 / dp.massKg;
            v.speed +=
              dp.driveAccel * torqueFactor * massScale * effectiveTraction * throttle * dt;
          }
          accelPitch = -0.032 * throttle * (v.engineStalled ? 0 : 1);
        } else if (brakeRev > 0.05) {
          if (v.speed > 0.6) {
            v.speed -= CAR_BRAKE_DECEL * brakeRev * (1 - Math.min(0.6, v.immersionRatio * 0.5)) * dt;
            accelPitch = 0.04 * brakeRev;
          } else if (!v.engineStalled) {
            const massScale = 1600 / dp.massKg;
            v.speed -= dp.reverseAccel * massScale * effectiveTraction * brakeRev * dt;
            accelPitch = 0.022 * brakeRev;
          }
        } else {
          v.speed *= Math.exp(-1.1 * dt);
          if (Math.abs(v.speed) < 0.08 && slopeInfo.slopeTan < 0.36) v.speed = 0;
        }
      } else {
        v.speed *= Math.exp(-3.0 * dt);
        if (Math.abs(v.speed) < 0.08 && slopeInfo.slopeTan < 0.42) v.speed = 0;
      }

      // Longitudinal gravity along slope (resists uphill climbs & pulls car down beyond traction limit)
      if (isOnGround && Math.abs(gradeAngle) > 0.04) {
        const parkHold =
          !hasDriveInput && slopeInfo.slopeTan < 0.38 && Math.abs(v.speed) < 0.45;
        if (!parkHold) {
          const gravityPull = 9.81 * Math.sin(gradeAngle);
          // Slight tire rolling resistance reduces unnecessary slide on mild slopes
          const rollingAssist = Math.abs(gradeAngle) < 0.28 ? 0.55 : 0.92;
          v.speed -= gravityPull * rollingAssist * dt;
        }
      }

      // Progressive hydrodynamic drag as vehicle submerges
      if (v.immersionRatio > 0.03) {
        v.speed *= Math.exp(-(0.9 + Math.min(v.immersionRatio, 1.2) * 6.8) * dt);
        if (v.engineStalled && Math.abs(v.speed) < 0.06) v.speed = 0;
      }

      v.speed = THREE.MathUtils.clamp(v.speed, -dp.maxReverseSpeed, dp.maxForwardSpeed);

      const speedAbs = Math.abs(v.speed);
      const maxSteer = THREE.MathUtils.lerp(
        0.58,
        0.24,
        Math.min(speedAbs / dp.maxForwardSpeed, 1)
      );
      const targetSteer = isDriven && !v.engineStalled ? steerInput * maxSteer : 0;
      v.steerAngle = THREE.MathUtils.damp(v.steerAngle, targetSteer, 11, dt);

      if (speedAbs > 0.15) {
        const turnFactor = v.speed >= 0 ? 1 : -1;
        const waterTurnScale = Math.max(0.25, 1 - v.immersionRatio * 0.65);
        const effectiveSpeed = Math.min(speedAbs, 19) * turnFactor * waterTurnScale;
        const angularVel = (effectiveSpeed / dp.wheelBase) * Math.tan(v.steerAngle);
        v.yaw += angularVel * dt;
      }

      const fwdX = Math.sin(v.yaw);
      const fwdZ = Math.cos(v.yaw);
      let nextX = v.x + fwdX * v.speed * dt;
      let nextZ = v.z + fwdZ * v.speed * dt;

      // Subtle downstream river drift while car is submerged & still sinking toward riverbed
      if (v.immersionRatio > 0.35 && v.y > preSupport.bedSupportY + 0.08) {
        const flow = getWaterFlowVectorAt(v.x, v.z);
        const driftScale = Math.min(0.65, v.immersionRatio * 0.55);
        nextX += flow.vx * driftScale * dt;
        nextZ += flow.vz * driftScale * dt;
      }

      // Subtle lateral downhill slide on steep off-camber mountain faces (> 28 deg)
      if (isOnGround && slopeInfo.slopeTan > 0.54) {
        const rightX = Math.cos(v.yaw);
        const rightZ = -Math.sin(v.yaw);
        const lateralGrad = slopeInfo.gradX * rightX + slopeInfo.gradZ * rightZ;
        const lateralGripResist = dp.drivetrainGrip * 0.35;
        if (Math.abs(lateralGrad) > lateralGripResist) {
          const slideSpeed = (Math.abs(lateralGrad) - lateralGripResist) * 3.8 * Math.sign(lateralGrad);
          nextX -= rightX * slideSpeed * dt;
          nextZ -= rightZ * slideSpeed * dt;
        }
      }

      const resolved = resolveCircleColliders(
        nextX,
        nextZ,
        1.38,
        this.colliders,
        CAR_WORLD_BOUNDS,
        false,
        v.y
      );
      const terrainCliff = resolveVehicleTerrainCliff(
        v.x,
        v.z,
        resolved.x,
        resolved.z,
        dp.maxClimbSlopeTan,
        v.y
      );
      let solidHit = resolved.collided;
      v.x = terrainCliff.x;
      v.z = terrainCliff.z;

      if (terrainCliff.deflected) {
        v.speed *= Math.exp(-3.2 * dt);
      }

      // Vehicle-vs-vehicle collision
      for (let j = 0; j < this.vehicles.length; j++) {
        if (j === idx) continue;
        const other = this.vehicles[j];
        const carHit = resolveCarVsCar(v.x, v.z, v.yaw, other.x, other.z, other.yaw);
        if (carHit.collided) {
          solidHit = true;
          v.x = carHit.x;
          v.z = carHit.z;
        }
      }

      if (solidHit && speedAbs > 3.2) {
        if (isDriven && this.impactCooldown <= 0) {
          this.audio.playImpact(Math.min(1, speedAbs / dp.maxForwardSpeed));
          this.cameraShake = Math.min(0.32, speedAbs * 0.014);
          this.impactCooldown = 0.28;
        }
        v.speed *= 0.42;
      }

      // 3. Re-sample post-move 4-wheel support & perform gradual damped sinking vs terrain tracking
      const support = this.sampleVehicleTerrainSupport(v);
      const groundStep = support.bedSupportY - v.prevGroundY;
      v.prevGroundY = support.bedSupportY;

      if (v.y > support.bedSupportY + 0.06) {
        // Vehicle is above ground/seabed (drove off bank into deep water or off crest):
        // Apply gravity + water buoyancy & vertical hydrodynamic drag for gradual realistic sinking
        const inWater = waterSurfaceY !== null && v.y < waterSurfaceY + 0.15;
        const buoyancy = inWater
          ? Math.min(1, v.immersionRatio) * dp.buoyancyFactor * 9.81
          : 0;
        v.verticalVel += (-9.81 + buoyancy) * dt;
        if (inWater) {
          v.verticalVel *= Math.exp(-(2.4 + Math.min(v.immersionRatio, 1.2) * 3.8) * dt);
        }
        v.y += v.verticalVel * dt;
        if (v.y <= support.bedSupportY) {
          if (v.verticalVel < -2.2) {
            v.suspensionHeave = Math.max(-0.075, v.verticalVel * 0.014);
          }
          v.y = support.bedSupportY;
          v.verticalVel = 0;
        }
      } else {
        if (Math.abs(groundStep) > 0.04 && speedAbs > 1.5 && v.immersionRatio < 0.4) {
          v.suspensionHeave = Math.max(-0.06, Math.min(0.06, -groundStep * 0.35));
        }
        // Hard seabed/terrain floor clamp guarantees zero sinking below triangles
        v.y = Math.max(
          support.bedSupportY,
          THREE.MathUtils.damp(v.y, support.bedSupportY, 24, dt)
        );
        v.verticalVel = 0;
      }

      v.suspensionHeave = THREE.MathUtils.damp(v.suspensionHeave, 0, 10, dt);

      // Smooth chassis terrain pitch/roll alignment
      const rotLambda = v.immersionRatio > 0.35 ? 5.5 : 13.0;
      v.terrainPitch = THREE.MathUtils.damp(v.terrainPitch, support.targetPitch, rotLambda, dt);
      v.terrainRoll = THREE.MathUtils.damp(v.terrainRoll, support.targetRoll, rotLambda, dt);

      const turnRoll = -v.steerAngle * Math.min(speedAbs / 12, 1) * 0.105 * (1 - Math.min(0.8, v.immersionRatio));
      const isBraking =
        isDriven && (handbrake || (brakeRev > 0.05 && v.speed > 0.4));
      const isReversing = isDriven && v.speed < -0.3;

      v.rig.updateVisuals(
        v.speed,
        v.steerAngle,
        isBraking || isReversing,
        isReversing,
        accelPitch,
        turnRoll,
        v.suspensionHeave,
        dt,
        v.wheelOffsets
      );

      if (isDriven) {
        this.playerRig.setSeatedPose(true, v.steerAngle, v.rig.seatingProfile);
        if (this.phase === 'playing') {
          this.audio.updateHelicopter(false, 0);
          this.audio.updateEngine(
            !v.engineStalled,
            speedAbs / dp.maxForwardSpeed,
            throttle > 0.05 && !v.engineStalled
          );
        }
      }
    }
  }

  private syncActorTransforms(): void {
    if (this.playerRig.root.parent === this.scene) {
      this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.playerRig.root.rotation.y = this.playerYaw;
    }

    for (const v of this.vehicles) {
      v.rig.root.position.set(v.x, v.y, v.z);
      v.rig.root.rotation.set(v.terrainPitch, v.yaw, v.terrainRoll);
      if (v.rig.updateGroundShadow) {
        const supportY = this.sampleHeliSupportElevation(v.x, v.z, v.y);
        const agl = Math.max(0, v.y - supportY);
        v.rig.updateGroundShadow(v.x, supportY, v.z, v.yaw, agl);
      }
    }
  }

  private updateCamera(dt: number): void {
    if (this.phase === 'title') {
      this.titleOrbitAngle += dt * 0.14;
      // Showcase both BMW i8, Mercedes Sedan & Suit Character in Southside Plaza
      const cx = 17.0;
      const cz = 16.0;
      const radius = 11.4;
      _camDesiredPos.set(
        cx + Math.sin(this.titleOrbitAngle) * radius,
        3.9 + Math.sin(this.titleOrbitAngle * 0.6) * 0.55,
        cz - Math.cos(this.titleOrbitAngle) * radius
      );
      _camLookTarget.set(cx, 1.15, cz + 0.5);

      this.camera.position.copy(_camDesiredPos);
      this.camera.lookAt(_camLookTarget);
      this.sunLight.target.position.set(cx, 0, cz);
      this.sunLight.position.set(cx + 46, 66, cz + 32);
      this.skySystem.update(dt, cx, cz);
      this.worldTerrain.update(cx, cz, dt);
      this.inlandWater.update(dt);
      this.vegetation.update(dt);
      this.underwaterSystem.update(dt);
      return;
    }

    if (
      Math.abs(this.touchInput.lookDeltaX) > 0.01 ||
      Math.abs(this.touchInput.lookDeltaY) > 0.01
    ) {
      this.applyCameraDelta(this.touchInput.lookDeltaX, this.touchInput.lookDeltaY);
      this.touchInput.lookDeltaX = 0;
      this.touchInput.lookDeltaY = 0;
    }

    const transitioning = this.entryController.isActive();
    const isDriving = this.mode === 'car' && !transitioning;
    const isFlying = this.mode === 'helicopter' && !transitioning;
    const seatedInCar =
      isDriving || isFlying || (transitioning && this.playerRig.root.parent !== this.scene);

    if (this.heldKeys['KeyQ']) {
      if (isFlying && this.heliCameraMode === 'cockpit') {
        this.cockpitLookYaw = THREE.MathUtils.clamp(this.cockpitLookYaw + 1.65 * dt, -1.32, 1.32);
      } else {
        this.camYaw += 1.9 * dt;
      }
      this.timeSinceManualCam = 0;
    }
    if (this.heldKeys['KeyR']) {
      if (isFlying && this.heliCameraMode === 'cockpit') {
        this.cockpitLookYaw = THREE.MathUtils.clamp(this.cockpitLookYaw - 1.65 * dt, -1.32, 1.32);
      } else {
        this.camYaw -= 1.9 * dt;
      }
      this.timeSinceManualCam = 0;
    }

    this.timeSinceManualCam += dt;

    const activeCar = this.vehicles[this.activeVehicleIndex];
    const insideHouse = !seatedInCar && isPointInsideHouse(this.playerX, this.playerZ);

    const focusX = seatedInCar ? activeCar.x : this.playerX;
    const focusY = seatedInCar ? activeCar.y + (isFlying ? 1.55 : 1.25) : this.playerY + 1.42;
    const focusZ = seatedInCar ? activeCar.z : this.playerZ;

    // Cockpit First-Person Helicopter Camera
    if (isFlying && this.heliCameraMode === 'cockpit') {
      _cockpitCraftEuler.set(activeCar.terrainPitch, activeCar.yaw, activeCar.terrainRoll, 'YXZ');
      _cockpitCraftQuat.setFromEuler(_cockpitCraftEuler);

      // Pilot eye inside MD-07 left seat (calibrated for full windshield + PFD/MFD + control stick framing)
      _cockpitLocalOffset.set(0.42, 1.76, 2.22).applyQuaternion(_cockpitCraftQuat);
      _camDesiredPos.set(
        activeCar.x + _cockpitLocalOffset.x,
        activeCar.y + _cockpitLocalOffset.y,
        activeCar.z + _cockpitLocalOffset.z
      );

      _cockpitHeadEuler.set(this.cockpitLookPitch, this.cockpitLookYaw, 0, 'YXZ');
      _cockpitFwdDir.set(0, 0, 1).applyEuler(_cockpitHeadEuler).applyQuaternion(_cockpitCraftQuat);
      _camLookTarget.copy(_camDesiredPos).addScaledVector(_cockpitFwdDir, 32);

      _cockpitUpDir.set(0, 1, 0).applyQuaternion(_cockpitCraftQuat);
      _cockpitUpDir.lerp(_worldUp, 0.35).normalize();

      this.camPosCurrent.copy(_camDesiredPos);
      this.camLookCurrent.copy(_camLookTarget);

      let shakeX = 0;
      let shakeY = 0;
      if (this.cameraShake > 0.002) {
        shakeX = (Math.random() - 0.5) * this.cameraShake * 0.38;
        shakeY = (Math.random() - 0.5) * this.cameraShake * 0.38;
        this.cameraShake *= Math.exp(-14 * dt);
      } else {
        this.cameraShake = 0;
      }

      this.camera.up.copy(_cockpitUpDir);
      this.camera.position.set(
        this.camPosCurrent.x + shakeX,
        this.camPosCurrent.y + shakeY,
        this.camPosCurrent.z
      );
      this.camera.lookAt(this.camLookCurrent);

      const cockpitSpeedRatio = Math.min(1.0, this.heliFlight.horizontalSpeed / 65.0);
      const targetCockpitFov = 68 + cockpitSpeedRatio * 6;
      let projDirty = false;
      if (Math.abs(this.camera.near - 0.08) > 0.005) {
        this.camera.near = 0.08;
        projDirty = true;
      }
      if (Math.abs(this.camera.fov - targetCockpitFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetCockpitFov, 7, dt);
        projDirty = true;
      }
      if (projDirty) {
        this.camera.updateProjectionMatrix();
      }

      const snapStep = 84 / 1024;
      const sunAnchorX = Math.round(focusX / snapStep) * snapStep;
      const sunAnchorZ = Math.round(focusZ / snapStep) * snapStep;
      const sunAnchorY = focusY - 1.25;
      this.sunLight.target.position.set(sunAnchorX, sunAnchorY, sunAnchorZ);
      this.sunLight.position.set(sunAnchorX + 46, sunAnchorY + 66, sunAnchorZ + 32);
      this.skySystem.update(dt, focusX, focusZ);
      this.worldTerrain.update(focusX, focusZ, dt);
      this.inlandWater.update(dt);
      this.vegetation.update(dt);
      this.underwaterSystem.update(dt);
      this.syncUnderwaterAtmosphere();
      return;
    }

    this.camera.up.set(0, 1, 0);

    if (isDriving && this.timeSinceManualCam > 1.35 && Math.abs(activeCar.speed) > 1.5) {
      const targetCamYaw = activeCar.speed >= 0 ? activeCar.yaw + Math.PI : activeCar.yaw;
      let diff = targetCamYaw - this.camYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.camYaw += diff * (1 - Math.exp(-3.4 * dt));
    } else if (
      isFlying &&
      this.heliCameraMode === 'third_person' &&
      this.timeSinceManualCam > 1.35 &&
      this.heliFlight.horizontalSpeed > 2.5
    ) {
      const targetCamYaw = activeCar.yaw + Math.PI;
      let diff = targetCamYaw - this.camYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.camYaw += diff * (1 - Math.exp(-2.8 * dt));
    }

    const isAerialCam = isFlying && this.heliCameraMode === 'aerial';
    const heliCamSpeedRatio = Math.min(1.5, this.heliFlight.horizontalSpeed / 55.0);
    const baseDist = transitioning
      ? 5.2
      : isAerialCam
        ? 25.5 + heliCamSpeedRatio * 5.0
        : isFlying
          ? 10.2 + heliCamSpeedRatio * 2.4
          : isDriving
            ? 7.3 + (Math.abs(activeCar.speed) / CAR_MAX_FORWARD) * 1.9
            : insideHouse
              ? 2.85
              : 4.35;
    const dist = baseDist * this.cameraDistanceScale;

    const effectivePitch = insideHouse
      ? Math.min(this.camPitch, 0.38)
      : isAerialCam
        ? THREE.MathUtils.clamp(this.camPitch + 0.42, 0.48, 1.18)
        : this.camPitch;
    const horizDist = dist * Math.cos(effectivePitch);
    const vertOffset = dist * Math.sin(effectivePitch);

    const desiredX = focusX + Math.sin(this.camYaw) * horizDist;
    let desiredY = focusY + vertOffset;
    const desiredZ = focusZ + Math.cos(this.camYaw) * horizDist;

    if (insideHouse) {
      desiredY = Math.min(desiredY, 3.35);
    }

    const unobstructed = resolveCameraObstruction(
      focusX,
      focusY,
      focusZ,
      desiredX,
      desiredY,
      desiredZ,
      this.colliders,
      this.houseDoorOpen
    );

    const camGroundY = getGroundElevation(unobstructed.x, unobstructed.z, focusY);
    const midX = 0.5 * (focusX + unobstructed.x);
    const midZ = 0.5 * (focusZ + unobstructed.z);
    const midGroundY = getGroundElevation(midX, midZ, focusY);
    const minTerrainY = Math.max(camGroundY + 0.52, midGroundY + 0.38);

    let safeCamY = unobstructed.y;
    const camWaterY = getWaterSurfaceElevation(unobstructed.x, unobstructed.z, camGroundY);
    if (camWaterY !== null) {
      if (this.mode === 'foot' && this.playerDiveDepth > 0.25) {
        if (Math.abs(safeCamY - camWaterY) < 0.14) {
          safeCamY = safeCamY < camWaterY ? camWaterY - 0.16 : camWaterY + 0.16;
        }
      } else if (focusY >= camWaterY - 0.12) {
        safeCamY = Math.max(safeCamY, camWaterY + 0.34);
      } else if (safeCamY > camWaterY - 0.32 && safeCamY < camWaterY + 0.28) {
        safeCamY = camWaterY + 0.34;
      }
    }

    _camDesiredPos.set(
      unobstructed.x,
      Math.max(minTerrainY, safeCamY),
      unobstructed.z
    );
    _camLookTarget.set(focusX, focusY, focusZ);

    const highSpeedCamBoost = isFlying
      ? Math.min(48, Math.max(0, this.heliFlight.horizontalSpeed - 35) * 0.28)
      : 0;
    const posLambda = (isAerialCam ? 9.5 : 12) + highSpeedCamBoost;
    const lookLambda = (isAerialCam ? 12 : 15) + highSpeedCamBoost * 1.25;

    this.camPosCurrent.x = THREE.MathUtils.damp(this.camPosCurrent.x, _camDesiredPos.x, posLambda, dt);
    this.camPosCurrent.y = THREE.MathUtils.damp(this.camPosCurrent.y, _camDesiredPos.y, posLambda, dt);
    this.camPosCurrent.z = THREE.MathUtils.damp(this.camPosCurrent.z, _camDesiredPos.z, posLambda, dt);

    this.camLookCurrent.x = THREE.MathUtils.damp(this.camLookCurrent.x, _camLookTarget.x, lookLambda, dt);
    this.camLookCurrent.y = THREE.MathUtils.damp(this.camLookCurrent.y, _camLookTarget.y, lookLambda, dt);
    this.camLookCurrent.z = THREE.MathUtils.damp(this.camLookCurrent.z, _camLookTarget.z, lookLambda, dt);

    let shakeX = 0;
    let shakeY = 0;
    if (this.cameraShake > 0.002) {
      shakeX = (Math.random() - 0.5) * this.cameraShake;
      shakeY = (Math.random() - 0.5) * this.cameraShake;
      this.cameraShake *= Math.exp(-14 * dt);
    } else {
      this.cameraShake = 0;
    }

    this.camera.position.set(
      this.camPosCurrent.x + shakeX,
      this.camPosCurrent.y + shakeY,
      this.camPosCurrent.z
    );
    this.camera.lookAt(this.camLookCurrent);

    const targetFov = isAerialCam
      ? 56 + heliCamSpeedRatio * 6
      : isFlying
        ? 61 + heliCamSpeedRatio * 9
        : isDriving
          ? 60 + (Math.abs(activeCar.speed) / CAR_MAX_FORWARD) * 11
          : insideHouse
            ? 62
            : 56;
    let extProjDirty = false;
    if (Math.abs(this.camera.near - 0.25) > 0.01) {
      this.camera.near = 0.25;
      extProjDirty = true;
    }
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      extProjDirty = true;
    }
    if (extProjDirty) {
      this.camera.updateProjectionMatrix();
    }

    // Track directional sun shadow rig cleanly across all terrain elevations (texel-snapped)
    const snapStep = 84 / 1024;
    const sunAnchorX = Math.round(focusX / snapStep) * snapStep;
    const sunAnchorZ = Math.round(focusZ / snapStep) * snapStep;
    const sunAnchorY = focusY - 1.25;
    this.sunLight.target.position.set(sunAnchorX, sunAnchorY, sunAnchorZ);
    this.sunLight.position.set(sunAnchorX + 46, sunAnchorY + 66, sunAnchorZ + 32);
    this.skySystem.update(dt, focusX, focusZ);
    this.worldTerrain.update(focusX, focusZ, dt);
    this.inlandWater.update(dt);
    this.vegetation.update(dt);
    this.underwaterSystem.update(dt);
    this.syncUnderwaterAtmosphere();
  }

  private syncUnderwaterAtmosphere(): void {
    const camGroundY = getGroundElevation(
      this.camera.position.x,
      this.camera.position.z,
      this.camera.position.y
    );
    const camWaterY = getWaterSurfaceElevation(
      this.camera.position.x,
      this.camera.position.z,
      camGroundY
    );
    const isUnder = camWaterY !== null && this.camera.position.y < camWaterY - 0.04;
    if (isUnder !== this.cameraUnderwater) {
      this.cameraUnderwater = isUnder;
      if (isUnder) {
        this.scene.background = this.underwaterColor;
        if (this.scene.fog instanceof THREE.FogExp2) {
          this.scene.fog.color.copy(this.underwaterColor);
          this.scene.fog.density = 0.022;
        }
      } else {
        this.scene.background = this.skyHorizonColor;
        if (this.scene.fog instanceof THREE.FogExp2) {
          this.scene.fog.color.copy(this.skyHorizonColor);
          this.scene.fog.density = this.activeFogDensity;
        }
      }
      this.pushHudSnapshot();
    }
  }

  private pushHudSnapshot(): void {
    const transitioning = this.entryController.isActive();
    const activeCar = this.vehicles[this.activeVehicleIndex];
    const inVehicle = this.mode === 'car' || this.mode === 'helicopter';
    const nearest = this.getNearestVehicleIndex();
    const nearCar = !transitioning && this.mode === 'foot' && nearest.dist <= CAR_ENTER_RADIUS;
    const contextCar = inVehicle ? activeCar : this.vehicles[nearest.index];

    const speedKmh =
      this.mode === 'helicopter'
        ? Math.round(this.heliFlight.totalSpeed * 3.6)
        : this.mode === 'car'
          ? Math.round(Math.abs(activeCar.speed) * 3.6)
          : Math.round(Math.hypot(this.playerVelX, this.playerVelZ) * 3.6);

    let gear: 'N' | 'D' | 'R' = 'N';
    if (this.mode === 'car') {
      if (activeCar.speed > 0.4) gear = 'D';
      else if (activeCar.speed < -0.4) gear = 'R';
    }

    const focusX = inVehicle ? activeCar.x : this.playerX;
    const focusZ = inVehicle ? activeCar.z : this.playerZ;
    const zoomLabel =
      this.cameraDistanceScale < 0.9
        ? 'Close'
        : this.cameraDistanceScale > 1.15
          ? 'Wide'
          : 'Std';

    const heliHeadingDeg =
      this.mode === 'helicopter'
        ? ((Math.round(
            (Math.atan2(Math.sin(activeCar.yaw), -Math.cos(activeCar.yaw)) * 180) / Math.PI
          ) %
            360) +
            360) %
          360
        : undefined;

    this.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      characterId: this.characterId,
      sunglassesDown: Boolean(this.playerRig.getSunglassesDown?.()),
      activeVehicleId: contextCar.rig.id,
      activeVehicleName: contextCar.rig.displayName,
      speedKmh,
      gear,
      canEnterCar: nearCar,
      isSprinting:
        this.mode === 'foot' &&
        this.runMode &&
        Math.hypot(this.playerVelX, this.playerVelZ) > this.playerRig.movementProfile.walkSpeed + 0.45,
      runMode: this.runMode,
      isVehicleTransition: transitioning,
      isInsideHouse: this.mode === 'foot' && isPointInsideHouse(this.playerX, this.playerZ),
      houseDoorOpen: this.houseDoorOpen,
      doorsOpen: contextCar.rig.getDoorsOpen(),
      interaction: this.getCurrentInteraction(),
      cameraZoomLabel: zoomLabel,
      districtName: getDistrictName(focusX, focusZ),
      playerX: focusX,
      playerZ: focusZ,
      heliEngineState:
        this.mode === 'helicopter' ? activeCar.rig.getEngineState?.() : undefined,
      heliRotorRpm:
        this.mode === 'helicopter' ? activeCar.rig.getRotorRpm?.() : undefined,
      heliCanExit:
        this.mode === 'helicopter'
          ? this.heliFlight.agl <= HELI_SAFE_EXIT_MAX_AGL
          : undefined,
      heliCameraMode: this.mode === 'helicopter' ? this.heliCameraMode : undefined,
      heliAltitudeAgl:
        this.mode === 'helicopter' ? Math.round(this.heliFlight.agl) : undefined,
      heliVerticalSpeed:
        this.mode === 'helicopter'
          ? Math.round(this.heliFlight.vy * 10) / 10
          : undefined,
      heliHeadingDeg,
      heliCeilingWarning:
        this.mode === 'helicopter' ? this.heliFlight.ceilingWarning : undefined,
      heliHighSinkWarning:
        this.mode === 'helicopter' ? this.heliFlight.highSinkWarning : undefined,
      heliSearchlightOn:
        this.mode === 'helicopter' ? Boolean(activeCar.rig.isSearchlightOn?.()) : undefined,
      isSwimming: this.mode === 'foot' && this.playerSwimBlend > 0.45,
      isUnderwater: this.cameraUnderwater,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    // 30 FPS Battery Saver frame pacing BEFORE timer.update() so next render dt measures full ~33.3ms interval
    if (
      !this.isSoftwareGl &&
      !this.contextLost &&
      this.fpsCap === 30 &&
      this.phase === 'playing'
    ) {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (this.lastRenderAtMs > 0 && nowMs - this.lastRenderAtMs < 31.5) {
        this.frameId = requestAnimationFrame(this.tick);
        return;
      }
      this.lastRenderAtMs = nowMs;
    }

    if (this.contextLost) {
      this.frameId = requestAnimationFrame(this.tick);
      return;
    }

    const workStartMs = typeof performance !== 'undefined' ? performance.now() : 0;

    this.timer.update();
    const rawDt = this.timer.getDelta();
    const dt = Math.min(rawDt, 0.05);

    if (this.impactCooldown > 0) {
      this.impactCooldown = Math.max(0, this.impactCooldown - dt);
    }

    if (this.phase === 'playing') {
      if (this.entryController.isActive()) {
        const pState = this.readEntryPlayerState();
        this.entryController.update(dt, this.scene, this.playerRig, pState, this.vehicles, {
          onFootstep: () => this.audio.playFootstep(false),
          onDoorSound: (opening) => this.audio.playDoorTransition(opening),
          onEnteredCar: (vehicleIdx) => {
            this.activeVehicleIndex = vehicleIdx;
            const enteredCar = this.vehicles[vehicleIdx];
            this.playerRig.setSeatedPose(
              true,
              enteredCar.steerAngle,
              enteredCar.rig.seatingProfile
            );
            if (enteredCar.rig.id === 'skywatch_helicopter') {
              this.mode = 'helicopter';
              this.heliCameraMode = 'third_person';
              this.applyHeliCameraModeState();
              resetHelicopterFlightState(
                this.heliFlight,
                enteredCar.x,
                enteredCar.y,
                enteredCar.z,
                enteredCar.yaw
              );
              this.heliAccumulator.accumulator = 0;
              enteredCar.rig.setPilotSeated?.(true);
              enteredCar.rig.setEngineRunning?.(true);
            } else {
              this.mode = 'car';
              this.playerRig.root.visible = true;
            }
            this.timeSinceManualCam = 2.5;
            this.pushHudSnapshot();
          },
          onExitedCar: () => {
            const exited = this.vehicles[this.activeVehicleIndex];
            if (exited?.rig.id === 'skywatch_helicopter') {
              exited.rig.setPilotSeated?.(false);
              exited.rig.setEngineRunning?.(false);
              exited.rig.setSearchlightOn?.(false);
              this.audio.updateHelicopter(false, 0);
            }
            this.mode = 'foot';
            this.heliCameraMode = 'third_person';
            this.playerRig.root.visible = true;
            this.camera.up.set(0, 1, 0);
            this.prevPlayerYaw = this.playerYaw;
            const exitGroundY = getGroundElevation(this.playerX, this.playerZ, this.playerY);
            const exitWaterY = getWaterSurfaceElevation(this.playerX, this.playerZ, exitGroundY);
            const exitDepth = exitWaterY !== null ? Math.max(0, exitWaterY - exitGroundY) : 0;
            this.playerWaterDepth = exitDepth;
            this.playerSwimBlend = exitDepth > 0.78 ? 1 : 0;
            this.audio.updateEngine(false, 0, false);
            this.pushHudSnapshot();
          },
        });
        const entryState = this.entryController.getState();
        if (entryState.kind === 'entering') {
          const target = this.vehicles[entryState.vehicleIndex];
          if (target?.rig.id === 'skywatch_helicopter') {
            target.rig.setPilotSeated?.(this.playerRig.root.parent !== this.scene);
          }
        } else if (entryState.kind === 'exiting') {
          const target = this.vehicles[entryState.vehicleIndex];
          if (target?.rig.id === 'skywatch_helicopter' && this.playerRig.root.parent === this.scene) {
            target.rig.setPilotSeated?.(false);
          }
        }
        this.writeEntryPlayerState(pState);
      } else if (this.mode === 'foot') {
        this.updatePlayer(dt);
      }
      this.updateVehicles(dt);
      this.house.updateDoor(this.houseDoorOpen, dt);
      this.syncActorTransforms();

      this.hudAccumulator += dt;
      if (this.hudAccumulator >= 0.08) {
        this.hudAccumulator = 0;
        this.pushHudSnapshot();
      }
    }

    this.updateCamera(dt);

    // High-altitude directional shadow cutover (> 130m AGL preserves crisp ground contact & skips shadow pass aloft)
    const highAltCutover = this.mode === 'helicopter' && this.heliFlight.agl > 130;
    const wantShadows = this.appliedShadowTierEnabled && !highAltCutover;
    if (this.renderer.shadowMap.enabled !== wantShadows) {
      this.renderer.shadowMap.enabled = wantShadows;
      this.sunLight.castShadow = wantShadows;
    }

    this.renderer.render(this.scene, this.camera);

    if (this.phase === 'playing' && !this.isSoftwareGl) {
      const workMs = (typeof performance !== 'undefined' ? performance.now() : 0) - workStartMs;
      const nextTier = this.qualityGovernor.recordFrame(rawDt, workMs);
      if (nextTier !== null) {
        this.applyQualityProfile(this.qualityGovernor.getProfile());
      }
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.entryController.cancel(this.scene, this.playerRig, this.vehicles);

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('resize', this.onResize);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('wheel', this.onWheel);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);

    this.timer.dispose();
    this.audio.dispose();
    this.playerRig.dispose();
    for (const v of this.vehicles) {
      if (v.rig.groundShadowMesh?.parent === this.scene) {
        this.scene.remove(v.rig.groundShadowMesh);
      }
      v.rig.dispose();
    }
    this.skySystem.dispose();
    setBridgePhysicsIntegration(null, []);
    this.bridges.dispose();
    this.inlandWater.dispose();
    this.vegetation.dispose();
    this.underwaterSystem.dispose();
    setRenderedTerrainSampler(null);
    this.worldTerrain.dispose();
    this.disposeWorld();
    this.disposeMaterials();
    this.envTexture.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
