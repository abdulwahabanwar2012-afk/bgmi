import React from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { Difficulty } from '../game/types';

interface TitleScreenProps {
  difficulty: Difficulty;
  muted: boolean;
  onDifficultyChange: (d: Difficulty) => void;
  onToggleMute: () => void;
  onStart: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  difficulty,
  muted,
  onDifficultyChange,
  onToggleMute,
  onStart,
}) => {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none">
      {/* Measured directional gradient scrim so title lockup reads cleanly over sunlit sky without hiding the 3D valley */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(105deg, rgba(10,14,19,0.76) 0%, rgba(10,14,19,0.34) 44%, rgba(10,14,19,0.08) 76%, rgba(10,14,19,0.28) 100%)',
        }}
      />

      {/* Top Bar: Audio Toggle Only (Zero clutter) */}
      <div className="relative z-10 flex items-center justify-end px-8 pt-7">
        <button
          type="button"
          onClick={onToggleMute}
          className="pointer-events-auto flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#0f141b]/85 border border-white/15 rounded-md hover:bg-[#1a222d] transition-colors cursor-pointer whitespace-nowrap"
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
        >
          {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-amber-400" />}
          <span>{muted ? 'Audio Off' : 'Audio On'}</span>
        </button>
      </div>

      {/* Main Hero Lockup & Primary CTA positioned over left calm space */}
      <div className="relative z-10 px-8 md:px-14 max-w-xl my-auto">
        {/* Bespoke inline SVG Tactical Emblem + Title Lockup */}
        <div className="mb-5">
          <svg
            viewBox="0 0 460 118"
            className="w-full max-w-[440px] h-auto overflow-visible"
            role="img"
            aria-label="Vanguard Zone"
          >
            {/* Tactical Sight Emblem */}
            <g transform="translate(0, 12)">
              <polygon
                points="28,2 54,17 54,47 28,62 2,47 2,17"
                fill="rgba(245,158,11,0.14)"
                stroke="#f59e0b"
                strokeWidth="2.2"
              />
              <line x1="28" y1="12" x2="28" y2="24" stroke="#f59e0b" strokeWidth="2.2" />
              <line x1="28" y1="40" x2="28" y2="52" stroke="#f59e0b" strokeWidth="2.2" />
              <line x1="12" y1="32" x2="22" y2="32" stroke="#f59e0b" strokeWidth="2.2" />
              <line x1="34" y1="32" x2="44" y2="32" stroke="#f59e0b" strokeWidth="2.2" />
              <circle cx="28" cy="32" r="3.2" fill="#fef3c7" />
            </g>

            {/* Primary Title Typography */}
            <text
              x="72"
              y="54"
              fill="#f8fafc"
              fontFamily="Chakra Petch, sans-serif"
              fontWeight="700"
              fontSize="46"
              letterSpacing="2.5"
            >
              VANGUARD
            </text>
            <text
              x="74"
              y="92"
              fill="#f59e0b"
              fontFamily="Chakra Petch, sans-serif"
              fontWeight="700"
              fontSize="30"
              letterSpacing="11"
            >
              ZONE
            </text>
            <line x1="74" y1="104" x2="284" y2="104" stroke="rgba(248,250,252,0.28)" strokeWidth="1.5" />
          </svg>
        </div>

        <p className="text-sm md:text-base text-slate-200/90 leading-relaxed max-w-md mb-6">
          24 combatants drop into an open military valley. Outmaneuver hostile squads, secure supply drops, and stay inside the shrinking Blue Zone to be the last operative standing.
        </p>

        {/* Compact Unboxed Arsenal Preview Metadata */}
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300/85 mb-7 font-mono-hud">
          <span>M416</span>
          <span aria-hidden="true" className="text-amber-500/70">·</span>
          <span>AKM</span>
          <span aria-hidden="true" className="text-amber-500/70">·</span>
          <span>UMP45</span>
          <span aria-hidden="true" className="text-amber-500/70">·</span>
          <span>Kar98k 4x</span>
        </div>

        {/* Difficulty Selector + Primary Play CTA */}
        <div className="pointer-events-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 max-w-md">
          <button
            type="button"
            onClick={onStart}
            className="font-display px-8 py-3.5 text-base font-bold tracking-wider uppercase bg-amber-500 hover:bg-amber-400 active:scale-[0.99] text-[#0c1015] rounded-md transition-all cursor-pointer shadow-lg shadow-black/40 whitespace-nowrap"
          >
            Play Match
          </button>

          <div
            className="flex items-center p-1 bg-[#0e131a]/90 border border-white/15 rounded-md"
            role="group"
            aria-label="Difficulty"
          >
            <button
              type="button"
              onClick={() => onDifficultyChange('standard')}
              className={`px-3.5 py-2 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                difficulty === 'standard'
                  ? 'bg-white/15 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Standard
            </button>
            <button
              type="button"
              onClick={() => onDifficultyChange('veteran')}
              className={`px-3.5 py-2 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                difficulty === 'veteran'
                  ? 'bg-amber-500/25 text-amber-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Veteran
            </button>
          </div>
        </div>
      </div>

      {/* Single Flat Control-Hint Footer Line */}
      <div className="relative z-10 px-8 md:px-14 pb-6">
        <p className="text-xs text-slate-300/80 font-mono-hud tracking-wide">
          WASD Move · Mouse Aim &amp; Fire · Right-Click Scope · R Reload · 1–4 Weapons · C Crouch · H Medkit · Esc Pause
        </p>
      </div>
    </div>
  );
};
