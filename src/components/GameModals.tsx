import React from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { GameSettings, HudSnapshot } from '../game/types';

interface GameModalsProps {
  hud: HudSnapshot;
  settings: GameSettings;
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
  onUpdateSettings: (partial: Partial<GameSettings>) => void;
}

function formatDuration(sec: number): string {
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem < 10 ? '0' : ''}${rem}s`;
}

export const GameModals: React.FC<GameModalsProps> = ({
  hud,
  settings,
  onResume,
  onRestart,
  onMainMenu,
  onUpdateSettings,
}) => {
  if (hud.phase === 'paused') {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#090d12]/78 px-4">
        <div className="w-full max-w-md bg-[#111720] border border-white/15 rounded-lg p-7 shadow-2xl">
          <h2 className="font-display text-2xl font-bold tracking-wider uppercase text-white mb-1">
            Match Paused
          </h2>
          <p className="text-xs text-slate-400 mb-6">
            {hud.aliveCount} operatives remaining · {hud.kills} eliminations
          </p>

          {/* Sensitivity Control */}
          <div className="mb-5">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-slate-300 font-medium">Mouse Aim Sensitivity</span>
              <span className="font-mono-hud text-amber-400 font-bold">
                {settings.sensitivity.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              min="0.35"
              max="2.2"
              step="0.05"
              value={settings.sensitivity}
              onChange={(e) => onUpdateSettings({ sensitivity: parseFloat(e.target.value) })}
              className="w-full accent-amber-500 cursor-pointer"
            />
          </div>

          {/* Audio Toggle */}
          <div className="flex items-center justify-between py-3 border-y border-white/10 mb-6">
            <span className="text-xs text-slate-300 font-medium">Battlefield Audio</span>
            <button
              type="button"
              onClick={() => onUpdateSettings({ muted: !settings.muted })}
              className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-slate-100 bg-white/10 hover:bg-white/15 rounded cursor-pointer transition-colors"
            >
              {settings.muted ? (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                  <span>Muted</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                  <span>Active</span>
                </>
              )}
            </button>
          </div>

          {/* Controls Summary */}
          <div className="grid grid-cols-2 gap-y-1.5 gap-x-4 text-[11px] text-slate-400 font-mono-hud mb-6">
            <div>WASD — Move</div>
            <div>Mouse — Aim &amp; Fire</div>
            <div>Right-Click / Q — Scope</div>
            <div>Shift — Sprint</div>
            <div>1–4 / Wheel — Guns</div>
            <div>R — Reload</div>
            <div>C — Crouch</div>
            <div>H — Use Medkit</div>
          </div>

          {/* Actions */}
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="font-display w-full py-3 text-sm font-bold tracking-wider uppercase bg-amber-500 hover:bg-amber-400 text-[#0c1015] rounded-md transition-colors cursor-pointer"
            >
              Resume Match
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onRestart}
                className="py-2.5 text-xs font-semibold text-slate-200 bg-white/10 hover:bg-white/15 rounded-md transition-colors cursor-pointer"
              >
                Restart Match
              </button>
              <button
                type="button"
                onClick={onMainMenu}
                className="py-2.5 text-xs font-semibold text-slate-300 bg-white/5 hover:bg-white/10 border border-white/10 rounded-md transition-colors cursor-pointer"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (hud.phase === 'victory' || hud.phase === 'gameover') {
    const isWin = hud.phase === 'victory';
    const accuracy =
      hud.shotsFired > 0 ? Math.round((hud.shotsHit / hud.shotsFired) * 100) : 0;

    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#090d12]/82 px-4">
        <div className="w-full max-w-lg bg-[#111720] border border-white/15 rounded-lg p-8 shadow-2xl">
          <div className="flex items-baseline justify-between mb-2">
            <span
              className={`text-xs font-mono-hud font-bold tracking-widest uppercase ${
                isWin ? 'text-amber-400' : 'text-red-400'
              }`}
            >
              {isWin ? 'WINNER WINNER — LAST STANDING' : 'ELIMINATED IN COMBAT'}
            </span>
            <span className="font-mono-hud text-sm font-bold text-slate-300">
              Rank #{hud.placement} / {hud.totalCombatants}
            </span>
          </div>

          <h2 className="font-display text-3xl md:text-4xl font-bold tracking-wide uppercase text-white mb-6">
            {isWin ? 'Match Victory' : 'Match Over'}
          </h2>

          {/* Clean Tabular Match Stats Grid */}
          <div className="grid grid-cols-3 gap-4 py-5 border-y border-white/10 mb-7">
            <div>
              <div className="text-[11px] text-slate-400 mb-1">Eliminations</div>
              <div className="font-mono-hud text-2xl font-bold text-amber-400">{hud.kills}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 mb-1">Damage Dealt</div>
              <div className="font-mono-hud text-2xl font-bold text-white">{hud.damageDealt}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 mb-1">Headshots</div>
              <div className="font-mono-hud text-2xl font-bold text-white">{hud.headshots}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 mb-1">Accuracy</div>
              <div className="font-mono-hud text-lg font-bold text-slate-200">{accuracy}%</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 mb-1">Survived</div>
              <div className="font-mono-hud text-lg font-bold text-slate-200">
                {formatDuration(hud.survivalTime)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 mb-1">Shots Hit</div>
              <div className="font-mono-hud text-lg font-bold text-slate-200">
                {hud.shotsHit} / {hud.shotsFired}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <button
              type="button"
              onClick={onRestart}
              className="font-display flex-1 py-3.5 text-sm font-bold tracking-wider uppercase bg-amber-500 hover:bg-amber-400 text-[#0c1015] rounded-md transition-colors cursor-pointer"
            >
              Play Again
            </button>
            <button
              type="button"
              onClick={onMainMenu}
              className="px-6 py-3.5 text-xs font-semibold text-slate-200 bg-white/10 hover:bg-white/15 rounded-md transition-colors cursor-pointer"
            >
              Main Menu
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
