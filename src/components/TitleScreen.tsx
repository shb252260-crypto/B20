import { useEffect } from 'react';
import { Download, Volume2, VolumeX, Play, User } from 'lucide-react';
import { PlayerCharacterId } from '../game/playerTypes';

interface TitleScreenProps {
  characterId: PlayerCharacterId;
  muted: boolean;
  onSelectCharacter: (id: PlayerCharacterId) => void;
  onToggleMute: () => void;
  onStart: () => void;
}

export function TitleScreen({
  characterId,
  muted,
  onSelectCharacter,
  onToggleMute,
  onStart,
}: TitleScreenProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onStart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStart]);

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none p-5 sm:p-8">
      {/* Top Bar: Backup Download & Sound Toggle */}
      <div className="flex items-center justify-end gap-2">
        <a
          href="/metro-drift-open-world-3d-backup.zip"
          download="metro-drift-open-world-3d-backup.zip"
          className="pointer-events-auto flex items-center gap-1.5 px-3 h-11 rounded-xl bg-slate-950/80 border border-white/15 text-slate-100 hover:bg-slate-900 active:scale-95 transition-transform text-xs font-semibold uppercase tracking-wider"
          aria-label="Download Project Backup ZIP"
          title="Download Project Backup (ZIP)"
        >
          <Download className="w-4 h-4 text-emerald-400" />
          <span className="hidden sm:inline">Backup ZIP</span>
        </a>

        <button
          type="button"
          onClick={onToggleMute}
          className="pointer-events-auto flex items-center justify-center w-11 h-11 rounded-xl bg-slate-950/80 border border-white/15 text-slate-100 hover:bg-slate-900 active:scale-95 transition-transform"
          aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
        >
          {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
        </button>
      </div>

      {/* Bottom-Left Title Lockup over calm negative space */}
      <div className="max-w-lg mb-2 sm:mb-6">
        <div className="inline-block px-3 py-1 mb-3 text-[11px] font-semibold tracking-[0.22em] uppercase text-amber-300 bg-slate-950/85 border border-amber-400/30 rounded-md">
          AAA Visual Upgrade · Open World City
        </div>

        {/* Bespoke inline SVG Title Lockup */}
        <svg
          viewBox="0 0 460 112"
          className="w-full max-w-[380px] sm:max-w-[440px] h-auto drop-shadow-[0_4px_16px_rgba(8,12,24,0.65)]"
          role="img"
          aria-label="Metro Drift"
        >
          <defs>
            <linearGradient id="metroGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#cbd5e1" />
            </linearGradient>
            <linearGradient id="driftGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#f97316" />
              <stop offset="100%" stopColor="#f59e0b" />
            </linearGradient>
          </defs>
          <text
            x="2"
            y="48"
            fill="url(#metroGrad)"
            fontFamily="Chakra Petch, sans-serif"
            fontWeight="700"
            fontSize="50"
            letterSpacing="4"
          >
            METRO
          </text>
          <rect x="4" y="59" width="118" height="4" rx="2" fill="url(#driftGrad)" />
          <text
            x="2"
            y="102"
            fill="url(#driftGrad)"
            fontFamily="Chakra Petch, sans-serif"
            fontWeight="700"
            fontSize="48"
            letterSpacing="7"
          >
            DRIFT
          </text>
        </svg>

        <p className="mt-2 mb-5 text-sm sm:text-base text-slate-100/95 font-medium drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]">
          Third-person open-world driving &amp; exploration. Walk the park, explore the villa, or drive the i8 &amp; sedan.
        </p>

        <div className="mb-4 pointer-events-auto">
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-200/90 mb-1.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
            Playable Character
          </div>
          <div className="inline-flex items-center gap-2">
            {(
              [
                { id: 'male_suit', label: 'Agent (Suit)' },
                { id: 'riley_kano', label: 'Riley Kano' },
              ] as const
            ).map((char) => (
              <button
                key={char.id}
                type="button"
                onClick={() => onSelectCharacter(char.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-display font-bold uppercase tracking-wider border transition-all cursor-pointer ${
                  characterId === char.id
                    ? 'bg-sky-500 border-sky-300 text-slate-950 shadow-md'
                    : 'bg-slate-950/80 border-white/15 text-slate-200 hover:bg-slate-900'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                {char.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onStart}
            className="pointer-events-auto inline-flex items-center gap-2.5 px-7 py-3.5 rounded-xl bg-orange-600 hover:bg-orange-500 active:scale-95 text-white font-display font-bold text-base tracking-wider uppercase shadow-lg shadow-orange-950/40 transition-all cursor-pointer"
          >
            <Play className="w-5 h-5 fill-current" />
            Start Exploring
          </button>
        </div>

        <p className="mt-4 text-xs text-slate-100/85 font-medium tracking-wide drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]">
          WASD / Joystick Move · Drag Camera · G Car Doors · F Drive / Enter House · Esc Pause
        </p>
      </div>
    </div>
  );
}
