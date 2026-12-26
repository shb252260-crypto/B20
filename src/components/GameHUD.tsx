import {
  Camera,
  Car,
  DoorOpen,
  Eye,
  Flashlight,
  Footprints,
  Glasses,
  Home,
  Navigation,
  Pause,
  Power,
  Volume2,
  VolumeX,
  Waves,
  Zap,
} from 'lucide-react';
import { HelicopterCameraMode, HudSnapshot } from '../types/game';

interface GameHUDProps {
  hud: HudSnapshot;
  muted: boolean;
  showTouchControls: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onInteract: () => void;
  onToggleVehicleDoors: () => void;
  onToggleHeliEngine: () => void;
  onToggleHeliSearchlight: () => void;
  onCycleHeliCameraMode: () => void;
  onCycleCameraZoom: () => void;
  onToggleSunglasses: () => void;
  onToggleRunMode: () => void;
}

function formatCompassCardinal(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const norm = ((deg % 360) + 360) % 360;
  return dirs[Math.round(norm / 45) % 8];
}

function formatHeliCameraLabel(mode?: HelicopterCameraMode): string {
  if (mode === 'cockpit') return 'Cockpit';
  if (mode === 'aerial') return 'Aerial';
  return '3rd';
}

export function GameHUD({
  hud,
  muted,
  showTouchControls,
  onToggleMute,
  onPause,
  onInteract,
  onToggleVehicleDoors,
  onToggleHeliEngine,
  onToggleHeliSearchlight,
  onCycleHeliCameraMode,
  onCycleCameraZoom,
  onToggleSunglasses,
  onToggleRunMode,
}: GameHUDProps) {
  const interaction = hud.isVehicleTransition ? null : hud.interaction;
  const inVehicle = hud.mode === 'car' || hud.mode === 'helicopter';
  const showVehicleDoorControl =
    !hud.isVehicleTransition && (inVehicle || hud.canEnterCar);
  const heliRpmPct = Math.round((hud.heliRotorRpm ?? 0) * 100);
  const heliReady = (hud.heliRotorRpm ?? 0) >= 0.75;
  const heliEngActive =
    hud.heliEngineState === 'starting' || hud.heliEngineState === 'running';
  const heliAgl = hud.heliAltitudeAgl ?? 0;
  const heliVsi = hud.heliVerticalSpeed ?? 0;
  const heliHeading = hud.heliHeadingDeg ?? 0;
  const heliHeadingText = `${String(heliHeading).padStart(3, '0')}° ${formatCompassCardinal(heliHeading)}`;
  const heliCamLabel = formatHeliCameraLabel(hud.heliCameraMode);

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
      {/* Top Perimeter Bar */}
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        {/* Top-Left Status / Compact Flight Telemetry + Altitude/VSI Strip */}
        <div className="flex flex-col items-start gap-2">
          <div className="flex items-center gap-3 px-3.5 py-2 rounded-xl bg-slate-950/82 border border-white/12 text-slate-100 shadow-md">
            <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-orange-600/20 text-orange-400 border border-orange-500/30">
              {hud.mode === 'helicopter' ? (
                <Navigation className="w-4 h-4" />
              ) : hud.mode === 'car' ? (
                <Car className="w-4 h-4" />
              ) : hud.isSwimming ? (
                <Waves className="w-4 h-4 text-cyan-300" />
              ) : hud.isInsideHouse ? (
                <Home className="w-4 h-4" />
              ) : (
                <Footprints className="w-4 h-4" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 leading-none">
                <span>{inVehicle ? hud.activeVehicleName : hud.districtName}</span>
                {hud.mode === 'helicopter' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-sky-300/90 truncate max-w-[120px] sm:max-w-[180px]">
                      {hud.districtName}
                    </span>
                  </>
                )}
              </div>
              <div className="mt-1 flex items-baseline gap-2 flex-wrap">
                <span className="font-display text-lg font-bold tabular-nums leading-none text-white">
                  {hud.speedKmh}
                </span>
                <span className="text-[11px] font-medium text-slate-400">km/h</span>
                {hud.mode === 'car' && (
                  <span className="ml-1 font-display text-[11px] font-bold text-amber-300">
                    · {hud.gear}
                  </span>
                )}
                {hud.mode === 'helicopter' && (
                  <div className="flex items-baseline gap-2 text-[11px] font-display font-bold tabular-nums">
                    <span className="text-slate-500" aria-hidden="true">·</span>
                    <span className="text-sky-200">HDG {heliHeadingText}</span>
                    <span className="text-slate-500" aria-hidden="true">·</span>
                    <span
                      className={
                        heliReady
                          ? 'text-emerald-300'
                          : heliEngActive
                            ? 'text-amber-300'
                            : 'text-slate-400'
                      }
                    >
                      RPM {heliRpmPct}% {heliReady ? 'READY' : heliEngActive ? 'SPOOL' : 'OFF'}
                    </span>
                  </div>
                )}
                {hud.mode === 'foot' && (hud.isUnderwater || hud.isSwimming) && (
                  <span className="ml-1 text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                    {hud.isUnderwater ? 'DIVING' : 'SWIM'}
                  </span>
                )}
                {hud.mode === 'foot' && !hud.isSwimming && (hud.isSprinting || hud.runMode) && (
                  <span className="ml-1 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                    {hud.isSprinting ? 'RUN' : 'RUN ON'}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Stage 3: Compact Altitude (AGL) & VSI Strip above left flight joystick */}
          {hud.mode === 'helicopter' && !hud.isVehicleTransition && (
            <div className="w-[146px] px-3 py-1.5 rounded-xl bg-slate-950/82 border border-white/12 text-slate-100 shadow-md">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  AGL
                </span>
                <span className="font-display text-sm font-bold tabular-nums text-white">
                  {heliAgl} m
                </span>
              </div>
              <div className="mt-0.5 flex items-baseline justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  VSI
                </span>
                <span
                  className={`font-display text-xs font-bold tabular-nums ${
                    heliVsi > 0.25
                      ? 'text-emerald-300'
                      : heliVsi < -0.25
                        ? 'text-amber-300'
                        : 'text-slate-200'
                  }`}
                >
                  {heliVsi >= 0 ? '+' : ''}
                  {heliVsi.toFixed(1)} m/s
                </span>
              </div>
              <div className="mt-0.5 flex items-center justify-between text-[10px] font-display font-bold uppercase tracking-wider">
                <span className="text-slate-400">LIMIT</span>
                <span
                  className={
                    hud.heliHighSinkWarning || hud.heliCeilingWarning === 'max'
                      ? 'text-rose-400'
                      : hud.heliCeilingWarning === 'caution'
                        ? 'text-amber-300'
                        : 'text-slate-400'
                  }
                >
                  {hud.heliHighSinkWarning
                    ? 'HIGH SINK'
                    : hud.heliCeilingWarning === 'max'
                      ? 'MAX 1500M'
                      : hud.heliCeilingWarning === 'caution'
                        ? 'CEIL WARN'
                        : '1500m OK'}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Top-Right Utility Buttons */}
        <div className="flex items-center gap-2">
          {hud.mode === 'foot' && !showTouchControls && !hud.isVehicleTransition && (
            <button
              type="button"
              onClick={onToggleRunMode}
              className={`pointer-events-auto flex items-center gap-1.5 px-3 h-11 rounded-xl border active:scale-95 transition-transform cursor-pointer ${
                hud.runMode
                  ? 'bg-sky-500 border-sky-300 text-slate-950'
                  : 'bg-slate-950/82 border-white/12 text-slate-100 hover:bg-slate-900'
              }`}
              aria-label="Toggle Run Mode"
              title="Toggle Run Mode (Shift)"
            >
              <Zap className="w-4 h-4" />
              <span className="hidden sm:inline text-[11px] font-semibold uppercase tracking-wider">
                {hud.runMode ? 'Run On' : 'Walk'}
              </span>
            </button>
          )}

          {hud.characterId === 'riley_kano' && (
            <button
              type="button"
              onClick={onToggleSunglasses}
              className={`pointer-events-auto flex items-center gap-1.5 px-3 h-11 rounded-xl border active:scale-95 transition-transform cursor-pointer ${
                hud.sunglassesDown
                  ? 'bg-amber-500 border-amber-300 text-slate-950'
                  : 'bg-slate-950/82 border-white/12 text-slate-100 hover:bg-slate-900'
              }`}
              aria-label="Toggle Sunglasses"
              title="Wear/Raise Sunglasses (T)"
            >
              <Glasses className="w-4 h-4" />
              <span className="hidden sm:inline text-[11px] font-semibold uppercase tracking-wider">
                {hud.sunglassesDown ? 'Shades On' : 'Shades'}
              </span>
            </button>
          )}

          {hud.mode === 'helicopter' && !hud.isVehicleTransition && (
            <button
              type="button"
              onClick={onCycleHeliCameraMode}
              className="pointer-events-auto flex items-center gap-1.5 min-w-[44px] px-3 h-11 rounded-xl bg-slate-950/82 border border-sky-400/35 text-sky-100 hover:bg-slate-900 active:scale-95 transition-transform cursor-pointer"
              aria-label="Switch Helicopter Camera Mode"
              title="Switch Camera Mode (C)"
            >
              <Eye className="w-4 h-4 text-sky-300" />
              <span className="text-[11px] font-display font-bold uppercase tracking-wider">
                {heliCamLabel}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onCycleCameraZoom}
            className="pointer-events-auto flex items-center gap-1.5 min-w-[44px] px-3 h-11 rounded-xl bg-slate-950/82 border border-white/12 text-slate-100 hover:bg-slate-900 active:scale-95 transition-transform cursor-pointer"
            aria-label="Adjust Camera Distance"
            title="Camera Distance (V)"
          >
            <Camera className="w-4 h-4 text-sky-300" />
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              {hud.cameraZoomLabel}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="pointer-events-auto flex items-center justify-center w-11 h-11 rounded-xl bg-slate-950/82 border border-white/12 text-slate-100 hover:bg-slate-900 active:scale-95 transition-transform cursor-pointer"
            aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={onPause}
            className="pointer-events-auto flex items-center gap-2 min-w-[44px] px-3.5 h-11 rounded-xl bg-slate-950/82 border border-white/12 text-slate-100 hover:bg-slate-900 active:scale-95 transition-transform cursor-pointer"
            aria-label="Pause Game"
          >
            <Pause className="w-4 h-4" />
            <span className="hidden sm:inline text-xs font-semibold uppercase tracking-wider">
              Pause
            </span>
          </button>
        </div>
      </div>

      {/* Desktop Bottom Prompt & Control Hint */}
      {!showTouchControls && (
        <div className="flex flex-col items-center gap-2.5 mb-1">
          <div className="flex items-center gap-2.5">
            {interaction && (
              <button
                type="button"
                disabled={hud.mode === 'helicopter' && hud.heliCanExit === false}
                onClick={onInteract}
                className={`pointer-events-auto flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl font-display font-bold text-sm tracking-wider uppercase shadow-lg transition-all ${
                  hud.mode === 'helicopter' && hud.heliCanExit === false
                    ? 'bg-slate-900/80 text-slate-400 border border-white/15 cursor-not-allowed'
                    : 'bg-orange-600 hover:bg-orange-500 active:scale-95 text-white cursor-pointer'
                }`}
              >
                {interaction.type === 'toggle_door' ? (
                  <DoorOpen className="w-4 h-4" />
                ) : (
                  <Car className="w-4 h-4" />
                )}
                {hud.mode === 'helicopter' && hud.heliCanExit === false
                  ? 'Land to Exit'
                  : `${interaction.label} (F)`}
              </button>
            )}
            {hud.mode === 'helicopter' && !hud.isVehicleTransition && (
              <>
                <button
                  type="button"
                  onClick={onToggleHeliEngine}
                  className={`pointer-events-auto flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl active:scale-95 font-display font-semibold text-xs tracking-wider uppercase border shadow-lg transition-all cursor-pointer ${
                    heliEngActive
                      ? 'bg-emerald-700/90 hover:bg-emerald-600 text-white border-emerald-300/40'
                      : 'bg-slate-900/90 hover:bg-slate-800 text-slate-200 border-white/20'
                  }`}
                >
                  <Power className="w-4 h-4" />
                  {heliEngActive ? 'Engine On (I)' : 'Engine Off (I)'}
                </button>
                <button
                  type="button"
                  onClick={onToggleHeliSearchlight}
                  className={`pointer-events-auto flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl active:scale-95 font-display font-semibold text-xs tracking-wider uppercase border shadow-lg transition-all cursor-pointer ${
                    hud.heliSearchlightOn
                      ? 'bg-sky-500 hover:bg-sky-400 text-slate-950 border-sky-200'
                      : 'bg-slate-900/90 hover:bg-slate-800 text-slate-200 border-white/20'
                  }`}
                >
                  <Flashlight className="w-4 h-4" />
                  {hud.heliSearchlightOn ? 'Light On (L)' : 'Light (L)'}
                </button>
              </>
            )}
            {showVehicleDoorControl && (
              <button
                type="button"
                onClick={onToggleVehicleDoors}
                className="pointer-events-auto flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 active:scale-95 text-sky-200 font-display font-semibold text-xs tracking-wider uppercase border border-sky-400/30 shadow-lg transition-all cursor-pointer"
              >
                <DoorOpen className="w-4 h-4" />
                {hud.doorsOpen ? 'Close Doors' : 'Open Doors'} (G)
              </button>
            )}
          </div>
          <div className="px-3.5 py-1.5 rounded-lg bg-slate-950/75 border border-white/10 text-[11px] font-medium text-slate-200 tracking-wide">
            {hud.mode === 'helicopter'
              ? `W/S Pitch · A/D Yaw · ←/→ Strafe · Space/Shift Up/Down · C Cam · I Engine · L Light · G Door · V Zoom${hud.characterId === 'riley_kano' ? ' · T Shades' : ''} · F Exit`
              : hud.mode === 'car'
                ? `W/S Gas & Brake/Reverse · A/D Steer · Space Handbrake · G Doors · V Zoom${hud.characterId === 'riley_kano' ? ' · T Shades' : ''} · F Exit`
                : hud.isSwimming
                  ? `WASD Swim · Space Surface · C/Ctrl Dive · Shift Boost · Drag Camera · V Zoom${hud.characterId === 'riley_kano' ? ' · T Shades' : ''}`
                  : `WASD Move · Shift Run Mode · Space Jump · Drag/Scroll Camera · V Zoom${hud.characterId === 'riley_kano' ? ' · T Shades' : ''} · G Car Doors · F Interact`}
          </div>
        </div>
      )}
    </div>
  );
}
