import { FpsCapMode, GraphicsQualityMode, QualityTier } from '../types/game';

export interface QualityTierProfile {
  tier: QualityTier;
  maxDpr: number;
  cameraFar: number;
  fogDensity: number;
  shadowsEnabled: boolean;
  shadowMapSize: 512 | 1024;
  oceanClearcoat: number;
}

const TIER_ORDER: readonly QualityTier[] = ['performance', 'balanced', 'high'];

export function getQualityTierProfile(
  tier: QualityTier,
  isSoftwareGl: boolean
): QualityTierProfile {
  if (tier === 'performance') {
    return {
      tier: 'performance',
      maxDpr: isSoftwareGl ? 1.0 : 1.15,
      cameraFar: 5600,
      fogDensity: 0.00038,
      shadowsEnabled: false,
      shadowMapSize: 512,
      oceanClearcoat: 0.25,
    };
  }
  if (tier === 'balanced') {
    return {
      tier: 'balanced',
      maxDpr: isSoftwareGl ? 1.0 : 1.45,
      cameraFar: 9500,
      fogDensity: 0.00027,
      shadowsEnabled: !isSoftwareGl,
      shadowMapSize: 512,
      oceanClearcoat: isSoftwareGl ? 0.3 : 0.55,
    };
  }
  return {
    tier: 'high',
    maxDpr: isSoftwareGl ? 1.0 : 1.85,
    cameraFar: 13500,
    fogDensity: 0.00022,
    shadowsEnabled: !isSoftwareGl,
    shadowMapSize: 1024,
    oceanClearcoat: isSoftwareGl ? 0.3 : 0.9,
  };
}

/**
 * Evaluates actual frame rate & work budget relative to the active FPS cap
 * (60 FPS or 30 FPS Battery Saver) with hysteresis and cooldown protection.
 */
export class AdaptiveQualityGovernor {
  private mode: GraphicsQualityMode;
  private fpsCap: FpsCapMode;
  private activeTier: QualityTier;
  private readonly isSoftwareGl: boolean;

  private sampleSec = 0;
  private frameCount = 0;
  private workMsAccum = 0;
  private upgradeStreakSec = 0;
  private cooldownSec = 2.0;

  constructor(options?: {
    mode?: GraphicsQualityMode;
    fpsCap?: FpsCapMode;
    isSoftwareGl?: boolean;
    isMobileTouch?: boolean;
  }) {
    this.isSoftwareGl = Boolean(options?.isSoftwareGl);
    this.mode = options?.mode ?? 'auto';
    this.fpsCap = options?.fpsCap ?? 60;

    if (this.mode !== 'auto') {
      this.activeTier = this.mode;
    } else if (this.isSoftwareGl) {
      this.activeTier = 'performance';
    } else if (options?.isMobileTouch) {
      this.activeTier = 'balanced';
    } else {
      this.activeTier = 'high';
    }
  }

  public getMode(): GraphicsQualityMode {
    return this.mode;
  }

  public getFpsCap(): FpsCapMode {
    return this.fpsCap;
  }

  public getActiveTier(): QualityTier {
    return this.activeTier;
  }

  public getProfile(): QualityTierProfile {
    return getQualityTierProfile(this.activeTier, this.isSoftwareGl);
  }

  public setMode(nextMode: GraphicsQualityMode): QualityTier | null {
    const prevTier = this.activeTier;
    this.mode = nextMode;
    this.resetWindow(1.5);
    if (nextMode !== 'auto') {
      this.activeTier = nextMode;
    } else if (this.isSoftwareGl) {
      this.activeTier = 'performance';
    }
    return this.activeTier !== prevTier ? this.activeTier : null;
  }

  public setFpsCap(nextCap: FpsCapMode): void {
    if (this.fpsCap === nextCap) return;
    this.fpsCap = nextCap;
    // Reset rolling frame window cleanly so switching 60 <-> 30 never causes spurious downgrades
    this.resetWindow(1.5);
  }

  private resetWindow(graceSec: number): void {
    this.sampleSec = 0;
    this.frameCount = 0;
    this.workMsAccum = 0;
    this.upgradeStreakSec = 0;
    this.cooldownSec = graceSec;
  }

  /**
   * Feeds one completed render frame interval (`frameElapsedSec`) and active
   * JS/WebGL CPU work duration (`workMs`). Returns the new QualityTier if shifted.
   */
  public recordFrame(frameElapsedSec: number, workMs: number): QualityTier | null {
    if (this.mode !== 'auto' || this.isSoftwareGl) return null;
    if (!(frameElapsedSec > 0) || !Number.isFinite(frameElapsedSec)) return null;

    const clampedSec = Math.min(frameElapsedSec, 0.25);
    if (this.cooldownSec > 0) {
      this.cooldownSec = Math.max(0, this.cooldownSec - clampedSec);
    }

    this.sampleSec += clampedSec;
    this.frameCount += 1;
    this.workMsAccum += Math.max(0, Math.min(workMs, 250));

    if (this.sampleSec < 1.5) return null;

    const windowSec = this.sampleSec;
    const actualFps = this.frameCount / windowSec;
    const avgWorkMs = this.workMsAccum / this.frameCount;

    this.sampleSec = 0;
    this.frameCount = 0;
    this.workMsAccum = 0;

    if (this.cooldownSec > 0) {
      return null;
    }

    const idx = TIER_ORDER.indexOf(this.activeTier);
    let shouldDowngrade = false;
    let shouldUpgrade = false;

    if (this.fpsCap === 60) {
      // Target 60 FPS (16.67ms): downgrade meaningfully below target (<= 42 FPS), upgrade only with headroom
      shouldDowngrade = actualFps <= 42.0;
      shouldUpgrade = actualFps >= 54.0 && avgWorkMs <= 14.5;
    } else {
      // Target 30 FPS Battery Saver (33.33ms): 30 FPS is healthy target! Only downgrade <= 23 FPS or heavy GPU/CPU stall
      shouldDowngrade = actualFps <= 23.0 || avgWorkMs >= 38.0;
      shouldUpgrade = actualFps >= 28.0 && avgWorkMs <= 24.0;
    }

    if (shouldDowngrade && idx > 0) {
      this.activeTier = TIER_ORDER[idx - 1];
      this.upgradeStreakSec = 0;
      this.cooldownSec = 6.0;
      return this.activeTier;
    }

    if (shouldUpgrade && idx < TIER_ORDER.length - 1) {
      this.upgradeStreakSec += windowSec;
      if (this.upgradeStreakSec >= 4.5) {
        this.activeTier = TIER_ORDER[idx + 1];
        this.upgradeStreakSec = 0;
        this.cooldownSec = 6.0;
        return this.activeTier;
      }
    } else {
      this.upgradeStreakSec = Math.max(0, this.upgradeStreakSec - windowSec * 0.5);
    }

    return null;
  }
}
