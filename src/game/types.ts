export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export type Difficulty = 'standard' | 'veteran';

export type WeaponId = 'm416' | 'akm' | 'ump45' | 'kar98k';

export interface WeaponSpec {
  id: WeaponId;
  slot: number;
  name: string;
  category: string;
  caliber: string;
  damage: number;
  headshotMult: number;
  fireRate: number; // rounds per second
  magSize: number;
  startReserve: number;
  maxReserve: number;
  reloadTime: number; // seconds
  spreadHip: number;
  spreadAds: number;
  recoilPitch: number;
  recoilYaw: number;
  adsFov: number;
  automatic: boolean;
  range: number;
  isScopedSniper: boolean;
  moveSpeedMult: number;
}

export interface WeaponState {
  id: WeaponId;
  mag: number;
  reserve: number;
  unlocked: boolean;
}

export interface KillFeedEntry {
  id: number;
  killer: string;
  victim: string;
  weapon: string;
  headshot: boolean;
  killerIsPlayer: boolean;
  victimIsPlayer: boolean;
  timestamp: number;
}

export interface RadarBlip {
  x: number;
  z: number;
  type: 'enemy_fire' | 'loot' | 'airdrop';
  alpha: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  pointerLocked: boolean;
  health: number;
  maxHealth: number;
  armor: number;
  maxArmor: number;
  medkits: number;
  healingProgress: number; // 0 to 1, 0 when not healing
  aliveCount: number;
  totalCombatants: number;
  kills: number;
  damageDealt: number;
  shotsFired: number;
  shotsHit: number;
  headshots: number;
  survivalTime: number;
  placement: number;
  activeWeapon: WeaponId;
  weapons: Record<WeaponId, WeaponState>;
  reloading: boolean;
  reloadProgress: number;
  isAds: boolean;
  isCrouching: boolean;
  isSprinting: boolean;
  crosshairSpread: number; // pixels
  headingDeg: number; // 0 = N, 90 = E, 180 = S, 270 = W
  playerX: number;
  playerZ: number;
  zonePhase: number;
  zoneRadius: number;
  zoneCenterX: number;
  zoneCenterZ: number;
  nextZoneRadius: number;
  nextZoneCenterX: number;
  nextZoneCenterZ: number;
  zoneTimer: number;
  zoneShrinking: boolean;
  outsideZone: boolean;
  hitMarkerType: 'none' | 'body' | 'head' | 'kill';
  hitMarkerSeq: number;
  damageFlash: number; // 0..1
  damageDirectionDeg: number | null; // relative angle to attacker
  killFeed: KillFeedEntry[];
  pickupHint: string | null;
  statusBanner: string | null;
  radarBlips: RadarBlip[];
  airdropActive: boolean;
  airdropX: number;
  airdropZ: number;
}

export interface GameSettings {
  sensitivity: number;
  muted: boolean;
  difficulty: Difficulty;
}
