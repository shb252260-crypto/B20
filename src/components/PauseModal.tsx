import { Download, Play, RotateCcw, Home, Volume2, VolumeX } from 'lucide-react';
import { GameSettings } from '../types/game';

interface PauseModalProps {
  settings: GameSettings;
  onResume: () => void;
  onRespawn: () => void;
  onBackToTitle: () => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
}

export function PauseModal({
  settings,
  onResume,
  onRespawn,
  onBackToTitle,
  onUpdateSettings,
}: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="w-full max-w-sm max-h-[92dvh] overflow-y-auto rounded-2xl bg-slate-900 border border-white/15 p-5 sm:p-6 shadow-2xl text-slate-100">
        <div className="flex items-center justify-between mb-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-orange-400">
              Game Paused
            </p>
            <h2 className="font-display text-2xl font-bold tracking-wide text-white mt-0.5">
              METRO DRIFT
            </h2>
          </div>

          <button
            type="button"
            onClick={() => onUpdateSettings({ muted: !settings.muted })}
            className="flex items-center justify-center w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-100 cursor-pointer"
            aria-label={settings.muted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {settings.muted ? (
              <VolumeX className="w-5 h-5" />
            ) : (
              <Volume2 className="w-5 h-5" />
            )}
          </button>
        </div>

        {/* Settings Controls */}
        <div className="space-y-4 mb-6 p-3.5 rounded-xl bg-slate-950/60 border border-white/10">
          <div>
            <div className="flex items-center justify-between text-xs font-medium text-slate-300 mb-1.5">
              <span>Camera Sensitivity</span>
              <span className="tabular-nums text-slate-100">
                {settings.cameraSensitivity.toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min="0.5"
              max="2.0"
              step="0.1"
              value={settings.cameraSensitivity}
              onChange={(e) =>
                onUpdateSettings({ cameraSensitivity: parseFloat(e.target.value) })
              }
              className="w-full accent-orange-500 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs font-medium text-slate-300 mb-1.5">
              <span>Camera Distance</span>
              <span className="tabular-nums text-slate-100">
                {settings.cameraDistanceScale.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              min="0.72"
              max="1.38"
              step="0.06"
              value={settings.cameraDistanceScale}
              onChange={(e) =>
                onUpdateSettings({ cameraDistanceScale: parseFloat(e.target.value) })
              }
              className="w-full accent-orange-500 cursor-pointer"
            />
          </div>

          <div>
            <div className="text-xs font-medium text-slate-300 mb-1.5">
              Playable Character
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'male_suit', label: 'Agent (Suit)' },
                  { id: 'riley_kano', label: 'Riley Kano' },
                ] as const
              ).map((char) => (
                <button
                  key={char.id}
                  type="button"
                  onClick={() => onUpdateSettings({ characterId: char.id })}
                  className={`py-1.5 rounded-lg text-xs font-semibold uppercase tracking-wider border cursor-pointer transition-colors ${
                    settings.characterId === char.id
                      ? 'bg-sky-500 border-sky-300 text-slate-950'
                      : 'bg-slate-800/80 border-white/10 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {char.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-300 mb-1.5">
              On-Screen Touch Controls
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['auto', 'always', 'off'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onUpdateSettings({ touchControlsMode: opt })}
                  className={`min-h-[40px] py-1.5 rounded-lg text-xs font-semibold uppercase tracking-wider border cursor-pointer transition-colors whitespace-nowrap ${
                    settings.touchControlsMode === opt
                      ? 'bg-orange-600 border-orange-400 text-white'
                      : 'bg-slate-800/80 border-white/10 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-300 mb-1.5">
              Graphics Quality
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'performance', label: 'Perf' },
                  { id: 'balanced', label: 'Bal' },
                  { id: 'high', label: 'High' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onUpdateSettings({ graphicsQuality: preset.id })}
                  className={`min-h-[40px] py-1.5 rounded-lg text-xs font-semibold uppercase tracking-wider border cursor-pointer transition-colors whitespace-nowrap ${
                    settings.graphicsQuality === preset.id
                      ? 'bg-sky-500 border-sky-300 text-slate-950'
                      : 'bg-slate-800/80 border-white/10 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-300 mb-1.5">
              Frame Rate Cap
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { cap: 60, label: '60 FPS' },
                  { cap: 30, label: '30 FPS Save' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.cap}
                  type="button"
                  onClick={() => onUpdateSettings({ fpsCap: opt.cap })}
                  className={`min-h-[40px] py-1.5 rounded-lg text-xs font-semibold uppercase tracking-wider border cursor-pointer transition-colors whitespace-nowrap tabular-nums ${
                    settings.fpsCap === opt.cap
                      ? 'bg-emerald-500 border-emerald-300 text-slate-950'
                      : 'bg-slate-800/80 border-white/10 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Primary Modal Actions */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-orange-600 hover:bg-orange-500 active:scale-[0.99] text-white font-display font-bold text-sm tracking-wider uppercase cursor-pointer transition-all"
          >
            <Play className="w-4 h-4 fill-current" />
            Resume
          </button>

          <button
            type="button"
            onClick={onRespawn}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium text-sm border border-white/10 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            Reset Position
          </button>

          <button
            type="button"
            onClick={onBackToTitle}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-800/60 hover:bg-slate-800 text-slate-300 font-medium text-sm border border-white/10 cursor-pointer transition-colors"
          >
            <Home className="w-4 h-4" />
            Main Menu
          </button>

          <a
            href="/metro-drift-open-world-3d-backup.zip"
            download="metro-drift-open-world-3d-backup.zip"
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 font-medium text-sm border border-emerald-400/30 cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4" />
            Download Backup (.zip)
          </a>
        </div>
      </div>
    </div>
  );
}
