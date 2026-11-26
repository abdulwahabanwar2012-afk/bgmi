import React, { useEffect, useRef } from 'react';
import { Crosshair, Heart, Pause, Shield, Volume2, VolumeX } from 'lucide-react';
import { HudSnapshot } from '../game/types';
import { WEAPON_ORDER, WEAPONS } from '../game/weapons';
import { MapStructureMarker, PLAYABLE_RADIUS } from '../game/terrain';

interface GameHUDProps {
  hud: HudSnapshot;
  structures: MapStructureMarker[];
  muted: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onLockPointer: () => void;
}

const COMPASS_POINTS: { deg: number; label: string; major: boolean }[] = [
  { deg: 0, label: 'N', major: true },
  { deg: 45, label: 'NE', major: false },
  { deg: 90, label: 'E', major: true },
  { deg: 135, label: 'SE', major: false },
  { deg: 180, label: 'S', major: true },
  { deg: 225, label: 'SW', major: false },
  { deg: 270, label: 'W', major: true },
  { deg: 315, label: 'NW', major: false },
];

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  structures,
  muted,
  onToggleMute,
  onPause,
  onLockPointer,
}) => {
  const radarRef = useRef<HTMLCanvasElement | null>(null);
  const activeSpec = WEAPONS[hud.activeWeapon];
  const activeState = hud.weapons[hud.activeWeapon];
  const showSniperScope = activeSpec.isScopedSniper && hud.isAds && !hud.reloading;

  // Draw crisp 2D Tactical Minimap Radar
  useEffect(() => {
    const canvas = radarRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 148;
    const half = size / 2;
    const scale = (half - 6) / PLAYABLE_RADIUS;

    ctx.clearRect(0, 0, size, size);

    // Terrain backdrop
    ctx.fillStyle = '#141c18';
    ctx.fillRect(0, 0, size, size);

    // Subtle tactical grid
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let g = 24; g < size; g += 24) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, g);
      ctx.lineTo(size, g);
      ctx.stroke();
    }

    // Crossroads dirt roads
    ctx.fillStyle = 'rgba(165,152,128,0.22)';
    ctx.fillRect(half - 2.5, 6, 5, size - 12);
    ctx.fillRect(6, half - 2.5, size - 12, 5);

    // Structures (hangars, containers, watchtowers)
    for (let i = 0; i < structures.length; i++) {
      const s = structures[i];
      const rx = half + s.x * scale;
      const rz = half + s.z * scale;
      const rw = Math.max(2.2, s.w * scale);
      const rd = Math.max(2.2, s.d * scale);
      ctx.fillStyle =
        s.kind === 'hangar'
          ? 'rgba(210,218,224,0.52)'
          : s.kind === 'tower'
            ? 'rgba(245,180,65,0.65)'
            : 'rgba(148,163,184,0.42)';
      ctx.fillRect(rx - rw * 0.5, rz - rd * 0.5, rw, rd);
    }

    // Next Safe Zone (White Dashed Circle)
    ctx.save();
    ctx.strokeStyle = 'rgba(248,250,252,0.85)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(
      half + hud.nextZoneCenterX * scale,
      half + hud.nextZoneCenterZ * scale,
      Math.max(2, hud.nextZoneRadius * scale),
      0,
      Math.PI * 2
    );
    ctx.stroke();
    ctx.restore();

    // Active Blue Zone Circle
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(
      half + hud.zoneCenterX * scale,
      half + hud.zoneCenterZ * scale,
      Math.max(2, hud.zoneRadius * scale),
      0,
      Math.PI * 2
    );
    ctx.stroke();

    // Air Supply Drop Marker
    if (hud.airdropActive) {
      const ax = half + hud.airdropX * scale;
      const az = half + hud.airdropZ * scale;
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(ax - 3.5, az - 3.5, 7, 7);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.strokeRect(ax - 3.5, az - 3.5, 7, 7);
    }

    // Gunfire Radar Blips
    for (let i = 0; i < hud.radarBlips.length; i++) {
      const b = hud.radarBlips[i];
      const bx = half + b.x * scale;
      const bz = half + b.z * scale;
      ctx.fillStyle = `rgba(248, 113, 113, ${Math.min(1, b.alpha)})`;
      ctx.beginPath();
      ctx.arc(bx, bz, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player Position + Vision Cone
    const px = half + hud.playerX * scale;
    const pz = half + hud.playerZ * scale;
    const rad = ((hud.headingDeg - 90) * Math.PI) / 180;

    ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
    ctx.beginPath();
    ctx.moveTo(px, pz);
    ctx.arc(px, pz, 18, rad - 0.45, rad + 0.45);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(px, pz, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0c1015';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }, [hud, structures]);

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {/* Damage Red Edge Vignette */}
      {hud.damageFlash > 0.02 && (
        <div
          className="absolute inset-0"
          style={{
            opacity: hud.damageFlash * 0.72,
            background:
              'radial-gradient(circle at center, transparent 48%, rgba(220,38,38,0.68) 100%)',
          }}
        />
      )}

      {/* Outside Blue Zone Edge Vignette */}
      {hud.outsideZone && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at center, transparent 54%, rgba(37,140,255,0.48) 100%)',
          }}
        />
      )}

      {/* 4x Tactical Kar98k Sniper Scope Overlay */}
      {showSniperScope && (
        <div className="absolute inset-0 flex items-center justify-center">
          <svg
            viewBox="0 0 1000 1000"
            className="w-full h-full object-cover"
            preserveAspectRatio="xMidYMid slice"
          >
            <defs>
              <mask id="scopeMask">
                <rect width="1000" height="1000" fill="white" />
                <circle cx="500" cy="500" r="335" fill="black" />
              </mask>
            </defs>
            <rect width="1000" height="1000" fill="#06080b" mask="url(#scopeMask)" />
            <circle cx="500" cy="500" r="335" fill="none" stroke="#11161d" strokeWidth="14" />
            <circle cx="500" cy="500" r="326" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1.5" />
            {/* Crosshair wires */}
            <line x1="165" y1="500" x2="835" y2="500" stroke="rgba(15,20,25,0.88)" strokeWidth="1.6" />
            <line x1="500" y1="165" x2="500" y2="835" stroke="rgba(15,20,25,0.88)" strokeWidth="1.6" />
            {/* Heavy outer posts */}
            <line x1="165" y1="500" x2="345" y2="500" stroke="#0b0e12" strokeWidth="5" />
            <line x1="655" y1="500" x2="835" y2="500" stroke="#0b0e12" strokeWidth="5" />
            <line x1="500" y1="655" x2="500" y2="835" stroke="#0b0e12" strokeWidth="5" />
            {/* Mil-dot rangefinder ticks */}
            {[-120, -80, -40, 40, 80, 120].map((offset) => (
              <g key={offset}>
                <line x1={500 + offset} y1="493" x2={500 + offset} y2="507" stroke="#0b0e12" strokeWidth="2" />
                <line x1="493" y1={500 + offset} x2="507" y2={500 + offset} stroke="#0b0e12" strokeWidth="2" />
              </g>
            ))}
            <circle cx="500" cy="500" r="3" fill="#ef4444" />
          </svg>
        </div>
      )}

      {/* Top-Center: Military Tactical Compass Strip */}
      <div className="absolute top-3.5 left-1/2 -translate-x-1/2 flex flex-col items-center">
        <div className="relative w-72 h-7 bg-[#0d1218]/78 border border-white/12 rounded overflow-hidden">
          {COMPASS_POINTS.map((pt) => {
            let diff = ((pt.deg - hud.headingDeg + 540) % 360) - 180;
            if (Math.abs(diff) > 88) return null;
            const xPct = 50 + (diff / 85) * 50;
            return (
              <div
                key={pt.label}
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 font-mono-hud"
                style={{ left: `${xPct}%` }}
              >
                <span
                  className={
                    pt.major
                      ? pt.label === 'N'
                        ? 'text-xs font-bold text-amber-400'
                        : 'text-xs font-bold text-white'
                      : 'text-[10px] font-medium text-slate-400'
                  }
                >
                  {pt.label}
                </span>
              </div>
            );
          })}
          {/* Center Heading Indicator Needle */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-0.5 h-2 bg-amber-400" />
        </div>
        <div className="mt-0.5 px-2 py-0.5 text-[11px] font-mono-hud font-bold text-amber-300 bg-[#0d1218]/80 rounded-b">
          {Math.round(hud.headingDeg).toString().padStart(3, '0')}°
        </div>
      </div>

      {/* Status Banner (Zone Warning / Airdrop / Heal) */}
      {hud.statusBanner && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 px-4 py-1.5 bg-[#0e141b]/88 border border-amber-400/40 rounded text-xs font-display font-bold tracking-wider uppercase text-amber-300 whitespace-nowrap">
          {hud.statusBanner}
        </div>
      )}

      {/* Pointer Unlock Prompt (only if playing without pointer lock) */}
      {!hud.pointerLocked && hud.phase === 'playing' && (
        <div className="absolute top-28 left-1/2 -translate-x-1/2 pointer-events-auto">
          <button
            type="button"
            onClick={onLockPointer}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-[#0d1218]/90 border border-white/25 rounded hover:bg-[#1a2430] transition-colors cursor-pointer whitespace-nowrap"
          >
            Click to Lock Mouse Aim (or Drag to Look)
          </button>
        </div>
      )}

      {/* Top-Right: ALIVE / KILLS + Tactical Radar + Kill Feed */}
      <div className="absolute top-3.5 right-4 flex flex-col items-end gap-2">
        <div className="flex items-center gap-2">
          <div className="flex items-baseline gap-2 px-3 py-1.5 bg-[#0d1218]/82 border border-white/12 rounded">
            <span className="text-[11px] font-semibold text-slate-400 tracking-wide">ALIVE</span>
            <span className="font-mono-hud text-lg font-bold text-white leading-none">
              {hud.aliveCount}
            </span>
          </div>
          <div className="flex items-baseline gap-2 px-3 py-1.5 bg-[#0d1218]/82 border border-white/12 rounded">
            <span className="text-[11px] font-semibold text-slate-400 tracking-wide">KILLS</span>
            <span className="font-mono-hud text-lg font-bold text-amber-400 leading-none">
              {hud.kills}
            </span>
          </div>
        </div>

        {/* Minimap Radar */}
        <div className="relative p-1 bg-[#0d1218]/85 border border-white/15 rounded">
          <canvas
            ref={radarRef}
            width={148}
            height={148}
            className="block w-[148px] h-[148px] rounded-sm"
          />
          <div className="mt-1 flex items-center justify-between px-1 text-[10px] font-mono-hud text-slate-300">
            <span className={hud.outsideZone ? 'text-sky-400 font-bold' : 'text-slate-300'}>
              {hud.outsideZone
                ? 'OUTSIDE ZONE'
                : hud.zoneShrinking
                  ? `ZONE ${hud.zonePhase} CLOSING`
                  : `PHASE ${hud.zonePhase}`}
            </span>
            <span className="text-amber-300 font-bold">
              {hud.zoneTimer < 900 ? formatTimer(hud.zoneTimer) : 'FINAL'}
            </span>
          </div>
        </div>

        {/* Kill Feed */}
        {hud.killFeed.length > 0 && (
          <div className="flex flex-col items-end gap-1 mt-1 max-w-[280px]">
            {hud.killFeed.map((entry) => (
              <div
                key={entry.id}
                className="animate-feed-in flex items-center gap-1.5 px-2.5 py-1 bg-[#0d1218]/80 border border-white/10 rounded text-[11px] whitespace-nowrap"
              >
                <span className={entry.killerIsPlayer ? 'font-bold text-amber-400' : 'text-slate-200'}>
                  {entry.killer}
                </span>
                <span className="text-slate-400 font-mono-hud text-[10px]">
                  [{entry.weapon}{entry.headshot ? ' HS' : ''}]
                </span>
                <span className={entry.victimIsPlayer ? 'font-bold text-red-400' : 'text-slate-300'}>
                  {entry.victim}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Center Reticle, Hitmarker, Directional Damage Arc & Pickup Prompt */}
      {!showSniperScope && (
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
          {/* Dynamic 4-tick Crosshair */}
          <div className="relative w-0 h-0">
            <div
              className="absolute w-0.5 h-2.5 bg-white/90 -translate-x-1/2 shadow-[0_0_2px_rgba(0,0,0,0.9)]"
              style={{ bottom: `${hud.crosshairSpread}px` }}
            />
            <div
              className="absolute w-0.5 h-2.5 bg-white/90 -translate-x-1/2 shadow-[0_0_2px_rgba(0,0,0,0.9)]"
              style={{ top: `${hud.crosshairSpread}px` }}
            />
            <div
              className="absolute h-0.5 w-2.5 bg-white/90 -translate-y-1/2 shadow-[0_0_2px_rgba(0,0,0,0.9)]"
              style={{ right: `${hud.crosshairSpread}px` }}
            />
            <div
              className="absolute h-0.5 w-2.5 bg-white/90 -translate-y-1/2 shadow-[0_0_2px_rgba(0,0,0,0.9)]"
              style={{ left: `${hud.crosshairSpread}px` }}
            />
            {/* Center dot */}
            <div className="absolute w-1 h-1 rounded-full bg-amber-400 -translate-x-1/2 -translate-y-1/2" />
          </div>
        </div>
      )}

      {/* Hitmarker X (flashes on every hit / headshot / kill) */}
      {hud.hitMarkerSeq > 0 && hud.hitMarkerType !== 'none' && (
        <div
          key={hud.hitMarkerSeq}
          className="animate-hitmarker absolute top-1/2 left-1/2 w-7 h-7"
        >
          <svg viewBox="0 0 28 28" className="w-full h-full">
            <g
              stroke={
                hud.hitMarkerType === 'kill'
                  ? '#ef4444'
                  : hud.hitMarkerType === 'head'
                    ? '#fbbf24'
                    : '#ffffff'
              }
              strokeWidth={hud.hitMarkerType === 'body' ? '2.2' : '2.8'}
              strokeLinecap="round"
            >
              <line x1="4" y1="4" x2="10" y2="10" />
              <line x1="24" y1="4" x2="18" y2="10" />
              <line x1="4" y1="24" x2="10" y2="18" />
              <line x1="24" y1="24" x2="18" y2="18" />
            </g>
          </svg>
        </div>
      )}

      {/* Directional Damage Indicator Arc */}
      {hud.damageDirectionDeg !== null && (
        <div
          className="absolute top-1/2 left-1/2 w-40 h-40 -translate-x-1/2 -translate-y-1/2"
          style={{ transform: `translate(-50%, -50%) rotate(${hud.damageDirectionDeg}deg)` }}
        >
          <svg viewBox="0 0 160 160" className="w-full h-full">
            <path
              d="M 55 18 A 66 66 0 0 1 105 18"
              fill="none"
              stroke="rgba(239,68,68,0.9)"
              strokeWidth="6"
              strokeLinecap="round"
            />
          </svg>
        </div>
      )}

      {/* Reloading or Healing Progress Strip below crosshair */}
      {(hud.reloading || hud.healingProgress > 0) && (
        <div className="absolute top-[57%] left-1/2 -translate-x-1/2 flex flex-col items-center gap-1">
          <span className="text-[11px] font-mono-hud font-bold tracking-wider text-amber-300 bg-[#0d1218]/80 px-2 py-0.5 rounded">
            {hud.healingProgress > 0 ? 'HEALING...' : 'RELOADING...'}
          </span>
          <div className="w-28 h-1.5 bg-[#0d1218]/85 rounded-full overflow-hidden border border-white/15">
            <div
              className={`h-full ${hud.healingProgress > 0 ? 'bg-emerald-400' : 'bg-amber-400'}`}
              style={{
                width: `${Math.round((hud.healingProgress > 0 ? hud.healingProgress : hud.reloadProgress) * 100)}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Loot Pickup Prompt */}
      {hud.pickupHint && (
        <div className="absolute top-[63%] left-1/2 -translate-x-1/2 px-3 py-1 bg-[#0d1218]/86 border border-amber-400/35 rounded text-xs font-medium text-white whitespace-nowrap">
          {hud.pickupHint}
        </div>
      )}

      {/* Bottom-Left: Utility Buttons (Mute & Pause) + Stance */}
      <div className="absolute bottom-4 left-4 flex items-center gap-2 pointer-events-auto">
        <button
          type="button"
          onClick={onPause}
          className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#0d1218]/82 border border-white/12 rounded hover:bg-[#1a222d] transition-colors cursor-pointer"
          aria-label="Pause game"
        >
          <Pause className="w-3.5 h-3.5" />
          <span>Esc</span>
        </button>
        <button
          type="button"
          onClick={onToggleMute}
          className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#0d1218]/82 border border-white/12 rounded hover:bg-[#1a222d] transition-colors cursor-pointer"
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
        >
          {muted ? <VolumeX className="w-3.5 h-3.5 text-slate-400" /> : <Volume2 className="w-3.5 h-3.5 text-amber-400" />}
          <span>M</span>
        </button>
        <div className="px-2.5 py-2 text-[11px] font-mono-hud text-slate-300 bg-[#0d1218]/75 border border-white/10 rounded pointer-events-none">
          {hud.isCrouching ? 'CROUCH' : hud.isSprinting ? 'SPRINT' : 'STAND'}
        </div>
      </div>

      {/* Bottom-Center: Health, Armor, Medkits & Active Weapon/Ammo */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 w-full max-w-[520px] px-4">
        {/* Compact 1-4 Weapon Slot Selector Strip */}
        <div className="flex items-center gap-1.5">
          {WEAPON_ORDER.map((wId) => {
            const sp = WEAPONS[wId];
            const st = hud.weapons[wId];
            const isActive = hud.activeWeapon === wId;
            return (
              <div
                key={wId}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-mono-hud border ${
                  isActive
                    ? 'bg-amber-500/20 border-amber-400/70 text-amber-200 font-bold'
                    : 'bg-[#0d1218]/75 border-white/10 text-slate-400'
                }`}
              >
                <span className={isActive ? 'text-amber-400' : 'text-slate-500'}>{sp.slot}</span>
                <span>{sp.name}</span>
                <span className="text-[10px] opacity-75">{st.mag}</span>
              </div>
            );
          })}
        </div>

        {/* Main Tactical Status Bar */}
        <div className="w-full flex items-center justify-between gap-4 px-4 py-2.5 bg-[#0d1218]/86 border border-white/14 rounded-md">
          {/* Health & Armor Bars */}
          <div className="flex-1 flex flex-col gap-1.5 min-w-[165px]">
            <div className="flex items-center gap-2">
              <Heart className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <div className="flex-1 h-2.5 bg-slate-800 rounded-sm overflow-hidden">
                <div
                  className={`h-full ${
                    hud.health <= 30 ? 'bg-red-500' : hud.health <= 60 ? 'bg-amber-400' : 'bg-emerald-400'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, (hud.health / hud.maxHealth) * 100))}%` }}
                />
              </div>
              <span className="font-mono-hud text-xs font-bold text-white w-8 text-right">
                {hud.health}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Shield className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <div className="flex-1 h-2 bg-slate-800 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-sky-400"
                  style={{ width: `${Math.max(0, Math.min(100, (hud.armor / hud.maxArmor) * 100))}%` }}
                />
              </div>
              <span className="font-mono-hud text-xs font-semibold text-sky-300 w-8 text-right">
                {hud.armor}
              </span>
            </div>
          </div>

          {/* Medkit Counter */}
          <div className="flex flex-col items-center px-3 border-x border-white/10">
            <span className="text-[10px] font-semibold text-slate-400">MEDKIT [H]</span>
            <span className="font-mono-hud text-base font-bold text-emerald-300 leading-tight">
              {hud.medkits}
            </span>
          </div>

          {/* Active Weapon & Ammo */}
          <div className="flex items-center gap-3 min-w-[140px] justify-end">
            <div className="text-right">
              <div className="flex items-center justify-end gap-1.5">
                <Crosshair className="w-3.5 h-3.5 text-amber-400" />
                <span className="font-display text-sm font-bold text-white tracking-wide">
                  {activeSpec.name}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 font-mono-hud">
                {activeSpec.caliber} · {activeSpec.automatic ? 'AUTO' : 'BOLT'}
              </div>
            </div>
            <div className="flex items-baseline gap-1 font-mono-hud">
              <span
                className={`text-2xl font-bold leading-none ${
                  activeState.mag === 0 ? 'text-red-400' : 'text-white'
                }`}
              >
                {activeState.mag}
              </span>
              <span className="text-xs text-slate-400">/ {activeState.reserve}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
