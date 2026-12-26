import { useEffect, useRef, useState } from 'react';
import { GameEngine } from '../game/GameEngine';
import { HudSnapshot } from '../types/game';

interface GameCanvasProps {
  engineRef: React.MutableRefObject<GameEngine | null>;
  onHudUpdate: (snapshot: HudSnapshot) => void;
}

export function GameCanvas({ engineRef, onHudUpdate }: GameCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const hudCallbackRef = useRef(onHudUpdate);
  const [contextLost, setContextLost] = useState(false);

  hudCallbackRef.current = onHudUpdate;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GameEngine(
      container,
      (snapshot) => hudCallbackRef.current(snapshot),
      (lost) => setContextLost(lost)
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [engineRef]);

  return (
    <div
      ref={mountRef}
      className="fixed inset-0 w-full h-full overflow-hidden bg-[#c2dcf2]"
      aria-label="3D Open World Game Viewport"
    >
      {contextLost && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/92 text-slate-100">
          <div className="px-5 py-3.5 rounded-xl bg-slate-900 border border-white/15 text-center shadow-xl">
            <p className="font-display text-sm font-bold uppercase tracking-wider text-sky-300">
              Restoring 3D Graphics
            </p>
            <p className="mt-1 text-xs text-slate-300">
              Resuming WebGL context cleanly...
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
