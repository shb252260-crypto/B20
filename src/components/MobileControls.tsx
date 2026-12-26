import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Car,
  DoorOpen,
  Flashlight,
  Glasses,
  LogOut,
  Power,
  RotateCcw,
  RotateCw,
  Zap,
} from 'lucide-react';
import { GameEngine } from '../game/GameEngine';
import { PlayerCharacterId } from '../game/playerTypes';
import { ControlMode, InteractionAction } from '../types/game';

interface MobileControlsProps {
  engineRef: React.MutableRefObject<GameEngine | null>;
  mode: ControlMode;
  characterId: PlayerCharacterId;
  sunglassesDown: boolean;
  runMode: boolean;
  isSwimming?: boolean;
  isVehicleTransition: boolean;
  canEnterCar: boolean;
  doorsOpen: boolean;
  interaction: InteractionAction;
  heliEngineState?: 'off' | 'starting' | 'running' | 'stopping';
  heliSearchlightOn?: boolean;
  heliCanExit?: boolean;
  onInteract: () => void;
  onToggleVehicleDoors: () => void;
  onToggleHeliEngine: () => void;
  onToggleHeliSearchlight: () => void;
  onToggleSunglasses: () => void;
  onToggleRunMode: () => void;
}

type HeliButtonKey = 'ascend' | 'descend' | 'yawLeft' | 'yawRight';

export function MobileControls({
  engineRef,
  mode,
  characterId,
  sunglassesDown,
  runMode,
  isSwimming = false,
  isVehicleTransition,
  canEnterCar,
  doorsOpen,
  interaction,
  heliEngineState = 'off',
  heliSearchlightOn = false,
  heliCanExit = true,
  onInteract,
  onToggleVehicleDoors,
  onToggleHeliEngine,
  onToggleHeliSearchlight,
  onToggleSunglasses,
  onToggleRunMode,
}: MobileControlsProps) {
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [joystickActive, setJoystickActive] = useState(false);
  const [activeHeliBtns, setActiveHeliBtns] = useState<Record<HeliButtonKey, boolean>>({
    ascend: false,
    descend: false,
    yawLeft: false,
    yawRight: false,
  });

  const joystickPointerId = useRef<number | null>(null);
  const joystickOrigin = useRef({ x: 0, y: 0 });
  const joystickRadiusRef = useRef(44);

  const heliBtnPointers = useRef<Record<HeliButtonKey, number | null>>({
    ascend: null,
    descend: null,
    yawLeft: null,
    yawRight: null,
  });

  const camPointerId = useRef<number | null>(null);
  const camLastPos = useRef({ x: 0, y: 0 });

  // Reset analog/button state cleanly on mode switches or boarding transitions
  useEffect(() => {
    joystickPointerId.current = null;
    setJoystickActive(false);
    setKnobOffset({ x: 0, y: 0 });
    heliBtnPointers.current = {
      ascend: null,
      descend: null,
      yawLeft: null,
      yawRight: null,
    };
    setActiveHeliBtns({
      ascend: false,
      descend: false,
      yawLeft: false,
      yawRight: false,
    });

    const engine = engineRef.current;
    if (engine) {
      engine.touchInput.moveX = 0;
      engine.touchInput.moveY = 0;
      engine.touchInput.swimUp = false;
      engine.touchInput.swimDive = false;
      engine.touchInput.heliPitch = 0;
      engine.touchInput.heliRoll = 0;
      engine.touchInput.heliAscend = false;
      engine.touchInput.heliDescend = false;
      engine.touchInput.heliYawLeft = false;
      engine.touchInput.heliYawRight = false;
    }
  }, [mode, isVehicleTransition, engineRef]);

  const applyJoystickToEngine = (normX: number, normY: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    if (mode === 'helicopter') {
      engine.touchInput.heliRoll = normX;
      engine.touchInput.heliPitch = normY;
    } else {
      engine.touchInput.moveX = normX;
      engine.touchInput.moveY = normY;
    }
  };

  const updateJoystick = (clientX: number, clientY: number) => {
    const maxRadius = joystickRadiusRef.current;
    const dx = clientX - joystickOrigin.current.x;
    const dy = clientY - joystickOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0.001 ? Math.cos(angle) * clamped : 0;
    const ky = dist > 0.001 ? Math.sin(angle) * clamped : 0;

    setKnobOffset({ x: kx, y: ky });
    applyJoystickToEngine(kx / maxRadius, -ky / maxRadius);
  };

  const handleJoystickDown = (
    e: React.PointerEvent<HTMLDivElement>,
    maxRadius = 44
  ) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joystickPointerId.current = e.pointerId;
    joystickRadiusRef.current = maxRadius;
    setJoystickActive(true);
    engineRef.current?.audio.unlock();
    const rect = e.currentTarget.getBoundingClientRect();
    joystickOrigin.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoystickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joystickPointerId.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoystickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joystickPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    joystickPointerId.current = null;
    setJoystickActive(false);
    setKnobOffset({ x: 0, y: 0 });
    applyJoystickToEngine(0, 0);
  };

  const handleCamDown = (e: React.PointerEvent<HTMLDivElement>) => {
    camPointerId.current = e.pointerId;
    camLastPos.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    engineRef.current?.audio.unlock();
  };

  const handleCamMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (camPointerId.current !== e.pointerId) return;
    const dx = e.clientX - camLastPos.current.x;
    const dy = e.clientY - camLastPos.current.y;
    camLastPos.current = { x: e.clientX, y: e.clientY };
    const engine = engineRef.current;
    if (engine) {
      engine.touchInput.lookDeltaX += dx;
      engine.touchInput.lookDeltaY += dy;
    }
  };

  const handleCamUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (camPointerId.current !== e.pointerId) return;
    camPointerId.current = null;
  };

  const setCarControl = (
    key: 'throttle' | 'brakeReverse' | 'steerLeft' | 'steerRight',
    value: number | boolean
  ) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.audio.unlock();
    if (key === 'throttle') engine.touchInput.throttle = value as number;
    else if (key === 'brakeReverse') engine.touchInput.brakeReverse = value as number;
    else if (key === 'steerLeft') engine.touchInput.steerLeft = value as boolean;
    else if (key === 'steerRight') engine.touchInput.steerRight = value as boolean;
  };

  const setHeliControl = (key: HeliButtonKey, pressed: boolean) => {
    const engine = engineRef.current;
    if (engine) {
      if (pressed) engine.audio.unlock();
      if (key === 'ascend') engine.touchInput.heliAscend = pressed;
      else if (key === 'descend') engine.touchInput.heliDescend = pressed;
      else if (key === 'yawLeft') engine.touchInput.heliYawLeft = pressed;
      else if (key === 'yawRight') engine.touchInput.heliYawRight = pressed;
    }
    setActiveHeliBtns((prev) => (prev[key] === pressed ? prev : { ...prev, [key]: pressed }));
  };

  const handleHeliBtnDown = (key: HeliButtonKey) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    heliBtnPointers.current[key] = e.pointerId;
    setHeliControl(key, true);
  };

  const handleHeliBtnUp = (key: HeliButtonKey) => (e: React.PointerEvent<HTMLButtonElement>) => {
    if (heliBtnPointers.current[key] !== e.pointerId) return;
    e.stopPropagation();
    heliBtnPointers.current[key] = null;
    setHeliControl(key, false);
  };

  const toggleSprint = () => {
    engineRef.current?.audio.unlock();
    onToggleRunMode();
  };

  const triggerJump = () => {
    if (engineRef.current && !isVehicleTransition) {
      engineRef.current.audio.unlock();
      engineRef.current.touchInput.jumpPressed = true;
    }
  };

  const showDoorToggle =
    !isVehicleTransition && (mode === 'car' || mode === 'helicopter' || canEnterCar);
  const heliEngActive = heliEngineState === 'starting' || heliEngineState === 'running';

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 z-10 pointer-events-none select-none touch-none"
    >
      {/* Camera Control Area */}
      <div
        onPointerDown={handleCamDown}
        onPointerMove={handleCamMove}
        onPointerUp={handleCamUp}
        onPointerCancel={handleCamUp}
        className={`pointer-events-auto absolute top-16 right-0 w-1/2 touch-none ${
          mode === 'helicopter' ? 'bottom-[176px]' : 'bottom-44'
        }`}
        aria-label="Camera Look Control Area"
      />

      {/* Context-Aware Action Buttons (>= 44px Android touch targets) */}
      <div
        className={`absolute right-4 flex flex-col items-end gap-2 ${
          mode === 'helicopter' ? 'bottom-[168px]' : isSwimming ? 'bottom-48' : 'bottom-44'
        }`}
      >
        {characterId === 'riley_kano' && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onToggleSunglasses();
            }}
            className={`pointer-events-auto flex items-center gap-1.5 min-h-[44px] min-w-[44px] px-3.5 py-2.5 rounded-xl active:scale-95 font-display font-semibold text-[11px] tracking-wider uppercase shadow-md border ${
              sunglassesDown
                ? 'bg-amber-500 border-amber-300 text-slate-950'
                : 'bg-slate-900/90 border-white/20 text-slate-100'
            }`}
            aria-label="Toggle Sunglasses"
          >
            <Glasses className="w-3.5 h-3.5" />
            {sunglassesDown ? 'Shades On' : 'Shades'}
          </button>
        )}

        {mode === 'helicopter' && !isVehicleTransition && (
          <>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onToggleHeliSearchlight();
              }}
              className={`pointer-events-auto flex items-center gap-1.5 min-h-[44px] min-w-[44px] px-3.5 py-2.5 rounded-xl active:scale-95 font-display font-semibold text-[11px] tracking-wider uppercase shadow-md border ${
                heliSearchlightOn
                  ? 'bg-sky-500 border-sky-200 text-slate-950'
                  : 'bg-slate-900/90 border-white/20 text-slate-200'
              }`}
              aria-label="Toggle Helicopter Searchlight"
            >
              <Flashlight className="w-3.5 h-3.5" />
              {heliSearchlightOn ? 'Light On' : 'Light'}
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onToggleHeliEngine();
              }}
              className={`pointer-events-auto flex items-center gap-1.5 min-h-[44px] min-w-[44px] px-3.5 py-2.5 rounded-xl active:scale-95 font-display font-semibold text-[11px] tracking-wider uppercase shadow-md border ${
                heliEngActive
                  ? 'bg-emerald-700/90 border-emerald-300/40 text-white'
                  : 'bg-slate-900/90 border-white/20 text-slate-200'
              }`}
              aria-label="Toggle Helicopter Engine"
            >
              <Power className="w-3.5 h-3.5" />
              {heliEngineState === 'starting'
                ? 'Spooling'
                : heliEngineState === 'running'
                  ? 'Engine On'
                  : 'Engine Off'}
            </button>
          </>
        )}

        {showDoorToggle && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onToggleVehicleDoors();
            }}
            className="pointer-events-auto flex items-center gap-1.5 min-h-[44px] min-w-[44px] px-3.5 py-2.5 rounded-xl bg-slate-900/90 active:bg-slate-800 active:scale-95 text-sky-200 font-display font-semibold text-[11px] tracking-wider uppercase shadow-md border border-sky-400/30"
            aria-label={doorsOpen ? 'Close Vehicle Doors' : 'Open Vehicle Doors'}
          >
            <DoorOpen className="w-3.5 h-3.5" />
            {doorsOpen ? 'Close Door' : mode === 'helicopter' ? 'Heli Door' : 'Car Doors'}
          </button>
        )}

        {!isVehicleTransition && interaction && (
          <button
            type="button"
            disabled={mode === 'helicopter' && !heliCanExit}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (mode === 'helicopter' && !heliCanExit) return;
              onInteract();
            }}
            className={`pointer-events-auto flex items-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2.5 rounded-xl font-display font-bold text-xs tracking-wider uppercase shadow-lg border ${
              mode === 'helicopter' && !heliCanExit
                ? 'bg-slate-900/75 border-white/15 text-slate-400 cursor-not-allowed'
                : 'bg-orange-600 active:bg-orange-500 active:scale-95 text-white border-orange-300/30'
            }`}
            aria-label={interaction.label}
          >
            {interaction.type === 'exit_car' ? (
              <LogOut className="w-4 h-4" />
            ) : interaction.type === 'toggle_door' ? (
              <DoorOpen className="w-4 h-4" />
            ) : (
              <Car className="w-4 h-4" />
            )}
            {mode === 'helicopter' && !heliCanExit ? 'Land to Exit' : interaction.label}
          </button>
        )}
      </div>

      {/* ON-FOOT TOUCH CONTROLS */}
      {mode === 'foot' && !isVehicleTransition && (
        <>
          <div
            onPointerDown={(e) => handleJoystickDown(e, 44)}
            onPointerMove={handleJoystickMove}
            onPointerUp={handleJoystickUp}
            onPointerCancel={handleJoystickUp}
            className="pointer-events-auto absolute left-5 bottom-6 w-32 h-32 rounded-full bg-slate-950/45 border-2 border-white/20 flex items-center justify-center touch-none"
            aria-label="Movement Joystick"
          >
            <div className="w-20 h-20 rounded-full border border-white/10 pointer-events-none" />
            <div
              style={{
                transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
              }}
              className={`absolute w-12 h-12 rounded-full bg-white/85 shadow-md border border-slate-300 pointer-events-none ${
                joystickActive ? 'transition-none' : 'transition-transform duration-150 ease-out'
              }`}
            />
          </div>

          <div className="pointer-events-auto absolute right-5 bottom-6 flex items-end gap-3">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                toggleSprint();
              }}
              className={`flex flex-col items-center justify-center w-14 h-14 rounded-2xl border transition-colors ${
                runMode
                  ? 'bg-sky-500 border-sky-300 text-slate-950'
                  : 'bg-slate-950/75 border-white/20 text-slate-100'
              }`}
              aria-label="Toggle Run Mode"
            >
              <Zap className="w-5 h-5" />
              <span className="text-[10px] font-bold uppercase mt-0.5">
                {runMode ? (isSwimming ? 'Fast' : 'Run On') : isSwimming ? 'Stroke' : 'Run'}
              </span>
            </button>

            {isSwimming ? (
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    if (engineRef.current) {
                      engineRef.current.audio.unlock();
                      engineRef.current.touchInput.swimUp = true;
                    }
                  }}
                  onPointerUp={() => {
                    if (engineRef.current) engineRef.current.touchInput.swimUp = false;
                  }}
                  onPointerCancel={() => {
                    if (engineRef.current) engineRef.current.touchInput.swimUp = false;
                  }}
                  className="flex flex-col items-center justify-center w-16 h-14 rounded-2xl bg-cyan-600/90 active:bg-cyan-400 border border-cyan-200/45 text-white active:scale-95"
                  aria-label="Swim Up"
                >
                  <ArrowUp className="w-5 h-5" />
                  <span className="text-[10px] font-bold uppercase mt-0.5">Surface</span>
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    if (engineRef.current) {
                      engineRef.current.audio.unlock();
                      engineRef.current.touchInput.swimDive = true;
                    }
                  }}
                  onPointerUp={() => {
                    if (engineRef.current) engineRef.current.touchInput.swimDive = false;
                  }}
                  onPointerCancel={() => {
                    if (engineRef.current) engineRef.current.touchInput.swimDive = false;
                  }}
                  className="flex flex-col items-center justify-center w-16 h-14 rounded-2xl bg-slate-950/85 active:bg-cyan-800 border border-cyan-400/35 text-cyan-100 active:scale-95"
                  aria-label="Dive Down"
                >
                  <ArrowDown className="w-5 h-5" />
                  <span className="text-[10px] font-bold uppercase mt-0.5">Dive</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  triggerJump();
                }}
                className="flex flex-col items-center justify-center w-16 h-16 rounded-2xl bg-slate-950/75 active:bg-slate-800 border border-white/25 text-white active:scale-95"
                aria-label="Jump"
              >
                <ArrowUp className="w-5 h-5" />
                <span className="text-[10px] font-bold uppercase mt-0.5">Jump</span>
              </button>
            )}
          </div>
        </>
      )}

      {/* DRIVING TOUCH CONTROLS */}
      {mode === 'car' && !isVehicleTransition && (
        <>
          <div className="pointer-events-auto absolute left-4 bottom-6 flex items-center gap-3">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                setCarControl('steerLeft', true);
              }}
              onPointerUp={() => setCarControl('steerLeft', false)}
              onPointerCancel={() => setCarControl('steerLeft', false)}
              className="flex items-center justify-center w-16 h-16 rounded-2xl bg-slate-950/80 active:bg-slate-800 border border-white/20 text-white active:scale-95"
              aria-label="Steer Left"
            >
              <ArrowLeft className="w-7 h-7" />
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                setCarControl('steerRight', true);
              }}
              onPointerUp={() => setCarControl('steerRight', false)}
              onPointerCancel={() => setCarControl('steerRight', false)}
              className="flex items-center justify-center w-16 h-16 rounded-2xl bg-slate-950/80 active:bg-slate-800 border border-white/20 text-white active:scale-95"
              aria-label="Steer Right"
            >
              <ArrowRight className="w-7 h-7" />
            </button>
          </div>

          <div className="pointer-events-auto absolute right-4 bottom-6 flex items-end gap-3">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                setCarControl('brakeReverse', 1);
              }}
              onPointerUp={() => setCarControl('brakeReverse', 0)}
              onPointerCancel={() => setCarControl('brakeReverse', 0)}
              className="flex flex-col items-center justify-center w-16 h-20 rounded-2xl bg-rose-950/85 active:bg-rose-700 border border-rose-400/35 text-rose-100 active:scale-95"
              aria-label="Brake or Reverse"
            >
              <ArrowDown className="w-6 h-6" />
              <span className="text-[10px] font-bold uppercase tracking-wider mt-1">
                Brake
              </span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                setCarControl('throttle', 1);
              }}
              onPointerUp={() => setCarControl('throttle', 0)}
              onPointerCancel={() => setCarControl('throttle', 0)}
              className="flex flex-col items-center justify-center w-16 h-24 rounded-2xl bg-emerald-700/90 active:bg-emerald-500 border border-emerald-300/40 text-white active:scale-95"
              aria-label="Accelerate"
            >
              <ArrowUp className="w-6 h-6" />
              <span className="text-[10px] font-bold uppercase tracking-wider mt-1">
                Gas
              </span>
            </button>
          </div>
        </>
      )}

      {/* HELICOPTER MOBILE-FIRST FLIGHT TOUCH CONTROLS */}
      {mode === 'helicopter' && !isVehicleTransition && (
        <>
          {/* Left Thumb: Proportional Virtual Cyclic Joystick (Forward/Back + Lateral L/R) */}
          <div
            onPointerDown={(e) => handleJoystickDown(e, 48)}
            onPointerMove={handleJoystickMove}
            onPointerUp={handleJoystickUp}
            onPointerCancel={handleJoystickUp}
            className="pointer-events-auto absolute left-5 bottom-5 w-36 h-36 rounded-full bg-slate-950/55 border-2 border-sky-300/35 flex items-center justify-center touch-none shadow-lg"
            aria-label="Helicopter Cyclic Joystick"
          >
            <div className="w-24 h-24 rounded-full border border-white/12 pointer-events-none" />
            <span className="absolute top-1.5 text-[9px] font-display font-bold uppercase tracking-wider text-sky-200/75 pointer-events-none">
              Fwd
            </span>
            <span className="absolute bottom-1.5 text-[9px] font-display font-bold uppercase tracking-wider text-sky-200/75 pointer-events-none">
              Back
            </span>
            <span className="absolute left-2 text-[9px] font-display font-bold uppercase text-sky-200/75 pointer-events-none">
              L
            </span>
            <span className="absolute right-2 text-[9px] font-display font-bold uppercase text-sky-200/75 pointer-events-none">
              R
            </span>
            <div
              style={{
                transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
              }}
              className={`absolute w-14 h-14 rounded-full shadow-md border pointer-events-none ${
                joystickActive
                  ? 'bg-sky-300 border-white transition-none'
                  : 'bg-white/85 border-slate-300 transition-transform duration-150 ease-out'
              }`}
            />
          </div>

          {/* Right Thumb: Distinct Multi-Touch Yaw L/R + Collective Ascend/Descend Pad */}
          <div className="pointer-events-auto absolute right-4 bottom-5 flex items-end gap-3 touch-none">
            {/* Horizontal Yaw Turn Pair */}
            <div className="flex items-center gap-2 pb-1">
              <button
                type="button"
                onPointerDown={handleHeliBtnDown('yawLeft')}
                onPointerUp={handleHeliBtnUp('yawLeft')}
                onPointerCancel={handleHeliBtnUp('yawLeft')}
                className={`flex flex-col items-center justify-center w-[68px] h-[60px] rounded-2xl border shadow-md touch-none transition-colors ${
                  activeHeliBtns.yawLeft
                    ? 'bg-sky-500 border-sky-200 text-slate-950 scale-95'
                    : 'bg-slate-950/85 border-sky-400/35 text-sky-100'
                }`}
                aria-label="Yaw Left"
              >
                <RotateCcw className="w-5 h-5" />
                <span className="text-[10px] font-display font-bold uppercase tracking-wider mt-1">
                  Yaw L
                </span>
              </button>

              <button
                type="button"
                onPointerDown={handleHeliBtnDown('yawRight')}
                onPointerUp={handleHeliBtnUp('yawRight')}
                onPointerCancel={handleHeliBtnUp('yawRight')}
                className={`flex flex-col items-center justify-center w-[68px] h-[60px] rounded-2xl border shadow-md touch-none transition-colors ${
                  activeHeliBtns.yawRight
                    ? 'bg-sky-500 border-sky-200 text-slate-950 scale-95'
                    : 'bg-slate-950/85 border-sky-400/35 text-sky-100'
                }`}
                aria-label="Yaw Right"
              >
                <RotateCw className="w-5 h-5" />
                <span className="text-[10px] font-display font-bold uppercase tracking-wider mt-1">
                  Yaw R
                </span>
              </button>
            </div>

            {/* Vertical Collective Climb / Descend Column */}
            <div className="flex flex-col items-center gap-2.5">
              <button
                type="button"
                onPointerDown={handleHeliBtnDown('ascend')}
                onPointerUp={handleHeliBtnUp('ascend')}
                onPointerCancel={handleHeliBtnUp('ascend')}
                className={`flex flex-col items-center justify-center w-[78px] h-[62px] rounded-2xl border shadow-lg touch-none transition-colors ${
                  activeHeliBtns.ascend
                    ? 'bg-emerald-500 border-emerald-200 text-slate-950 scale-95'
                    : 'bg-emerald-700/90 border-emerald-300/45 text-white'
                }`}
                aria-label="Ascend"
              >
                <ArrowUp className="w-6 h-6" />
                <span className="text-[10px] font-display font-bold uppercase tracking-wider mt-0.5">
                  Ascend
                </span>
              </button>

              <button
                type="button"
                onPointerDown={handleHeliBtnDown('descend')}
                onPointerUp={handleHeliBtnUp('descend')}
                onPointerCancel={handleHeliBtnUp('descend')}
                className={`flex flex-col items-center justify-center w-[78px] h-[62px] rounded-2xl border shadow-lg touch-none transition-colors ${
                  activeHeliBtns.descend
                    ? 'bg-amber-500 border-amber-200 text-slate-950 scale-95'
                    : 'bg-amber-900/90 border-amber-300/40 text-amber-50'
                }`}
                aria-label="Descend"
              >
                <ArrowDown className="w-6 h-6" />
                <span className="text-[10px] font-display font-bold uppercase tracking-wider mt-0.5">
                  Descend
                </span>
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
