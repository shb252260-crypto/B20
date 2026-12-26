import { useCallback, useEffect, useRef, useState } from 'react';
import { GameCanvas } from './components/GameCanvas';
import { GameHUD } from './components/GameHUD';
import { MobileControls } from './components/MobileControls';
import { PauseModal } from './components/PauseModal';
import { TitleScreen } from './components/TitleScreen';
import { GameEngine } from './game/GameEngine';
import { GameSettings, HudSnapshot } from './types/game';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  mode: 'foot',
  characterId: 'male_suit',
  sunglassesDown: false,
  activeVehicleId: 'bmw_i8',
  activeVehicleName: 'BMW i8 Coupe',
  speedKmh: 0,
  gear: 'N',
  canEnterCar: false,
  isSprinting: false,
  runMode: false,
  isVehicleTransition: false,
  isInsideHouse: false,
  houseDoorOpen: false,
  doorsOpen: false,
  interaction: null,
  cameraZoomLabel: 'Std',
  districtName: 'Southside Plaza',
  playerX: 17.0,
  playerZ: 11.8,
};

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches
  );
}

export default function App() {
  const engineRef = useRef<GameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(detectTouchDevice);
  const [settings, setSettings] = useState<GameSettings>({
    characterId: 'male_suit',
    muted: false,
    cameraSensitivity: 1.0,
    cameraDistanceScale: 1.0,
    touchControlsMode: 'auto',
    graphicsQuality: 'auto',
    fpsCap: 60,
  });

  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)');
    const update = () => setIsTouchDevice(detectTouchDevice());
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const showTouchControls =
    settings.touchControlsMode === 'always' ||
    (settings.touchControlsMode === 'auto' && isTouchDevice);

  const handleStart = useCallback(() => {
    engineRef.current?.setPhase('playing');
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.setPhase('paused');
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.setPhase('playing');
  }, []);

  const handleRespawn = useCallback(() => {
    engineRef.current?.respawn();
    engineRef.current?.setPhase('playing');
  }, []);

  const handleBackToTitle = useCallback(() => {
    engineRef.current?.respawn();
    engineRef.current?.setPhase('title');
  }, []);

  const handleInteract = useCallback(() => {
    engineRef.current?.performPrimaryInteraction();
  }, []);

  const handleToggleVehicleDoors = useCallback(() => {
    engineRef.current?.toggleVehicleDoors();
  }, []);

  const handleToggleHeliEngine = useCallback(() => {
    engineRef.current?.toggleHelicopterEngine();
  }, []);

  const handleToggleHeliSearchlight = useCallback(() => {
    engineRef.current?.toggleHelicopterSearchlight();
  }, []);

  const handleCycleHeliCameraMode = useCallback(() => {
    engineRef.current?.toggleHelicopterCameraMode();
  }, []);

  const handleCycleCameraZoom = useCallback(() => {
    engineRef.current?.cycleCameraDistance();
  }, []);

  const handleToggleSunglasses = useCallback(() => {
    engineRef.current?.toggleSunglasses();
  }, []);

  const handleToggleRunMode = useCallback(() => {
    engineRef.current?.toggleRunMode();
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<GameSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (patch.characterId !== undefined) {
        engineRef.current?.setCharacter(next.characterId);
      }
      if (patch.muted !== undefined) {
        engineRef.current?.audio.setMuted(next.muted);
      }
      if (patch.cameraSensitivity !== undefined) {
        engineRef.current?.setCameraSensitivity(next.cameraSensitivity);
      }
      if (patch.cameraDistanceScale !== undefined) {
        engineRef.current?.setCameraDistanceScale(next.cameraDistanceScale);
      }
      if (patch.graphicsQuality !== undefined) {
        engineRef.current?.setGraphicsQuality(next.graphicsQuality);
      }
      if (patch.fpsCap !== undefined) {
        engineRef.current?.setFpsCap(next.fpsCap);
      }
      return next;
    });
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden">
      <GameCanvas engineRef={engineRef} onHudUpdate={setHud} />

      {hud.phase === 'title' && (
        <TitleScreen
          characterId={settings.characterId}
          muted={settings.muted}
          onSelectCharacter={(id) => handleUpdateSettings({ characterId: id })}
          onToggleMute={() => handleUpdateSettings({ muted: !settings.muted })}
          onStart={handleStart}
        />
      )}

      {hud.phase === 'playing' && (
        <>
          <GameHUD
            hud={hud}
            muted={settings.muted}
            showTouchControls={showTouchControls}
            onToggleMute={() => handleUpdateSettings({ muted: !settings.muted })}
            onPause={handlePause}
            onInteract={handleInteract}
            onToggleVehicleDoors={handleToggleVehicleDoors}
            onToggleHeliEngine={handleToggleHeliEngine}
            onToggleHeliSearchlight={handleToggleHeliSearchlight}
            onCycleHeliCameraMode={handleCycleHeliCameraMode}
            onCycleCameraZoom={handleCycleCameraZoom}
            onToggleSunglasses={handleToggleSunglasses}
            onToggleRunMode={handleToggleRunMode}
          />
          {showTouchControls && (
            <MobileControls
              engineRef={engineRef}
              mode={hud.mode}
              characterId={hud.characterId}
              sunglassesDown={hud.sunglassesDown}
              runMode={hud.runMode}
              isSwimming={Boolean(hud.isSwimming)}
              isVehicleTransition={hud.isVehicleTransition}
              canEnterCar={hud.canEnterCar}
              doorsOpen={hud.doorsOpen}
              interaction={hud.interaction}
              heliEngineState={hud.heliEngineState}
              heliSearchlightOn={Boolean(hud.heliSearchlightOn)}
              heliCanExit={hud.heliCanExit}
              onInteract={handleInteract}
              onToggleVehicleDoors={handleToggleVehicleDoors}
              onToggleHeliEngine={handleToggleHeliEngine}
              onToggleHeliSearchlight={handleToggleHeliSearchlight}
              onToggleSunglasses={handleToggleSunglasses}
              onToggleRunMode={handleToggleRunMode}
            />
          )}
        </>
      )}

      {hud.phase === 'paused' && (
        <PauseModal
          settings={settings}
          onResume={handleResume}
          onRespawn={handleRespawn}
          onBackToTitle={handleBackToTitle}
          onUpdateSettings={handleUpdateSettings}
        />
      )}
    </main>
  );
}
