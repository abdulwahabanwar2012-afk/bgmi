import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Difficulty,
  GamePhase,
  GameSettings,
  HudSnapshot,
  KillFeedEntry,
  RadarBlip,
  WeaponId,
  WeaponState,
} from './types';
import { BOT_CALLSIGNS, WEAPON_ORDER, WEAPONS } from './weapons';
import { SoundEngine } from './sound';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import {
  buildBattlefieldWorld,
  ColliderAABB,
  groundHeightAt,
  MapStructureMarker,
  PLAYABLE_RADIUS,
} from './terrain';
import {
  CombatantRig,
  createCombatantMesh,
  createLootCrateMesh,
  createViewModelRig,
  ViewModelRig,
} from './models';

interface BotEntity {
  id: number;
  name: string;
  alive: boolean;
  deathTimer: number;
  health: number;
  maxHealth: number;
  weapon: WeaponId;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  targetYaw: number;
  speed: number;
  walkPhase: number;
  strafeDir: number;
  strafeTimer: number;
  fireCooldown: number;
  burstLeft: number;
  hitFlashTimer: number;
  muzzleFlashTimer: number;
  waypoint: THREE.Vector3;
  aiThinkTimer: number;
  rig: CombatantRig;
}

interface LootEntity {
  id: number;
  type: 'ammo' | 'medkit' | 'armor' | 'airdrop';
  pos: THREE.Vector3;
  mesh: THREE.Group;
  collected: boolean;
  bobPhase: number;
}

interface TracerPoolItem {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  maxLife: number;
}

interface ParticleItem {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  active: boolean;
  life: number;
  maxLife: number;
  gravity: number;
  spin: number;
}

const TOTAL_BOTS = 23;
const PLAYER_RADIUS = 0.48;
const PLAYER_EYE_STAND = 1.72;
const PLAYER_EYE_CROUCH = 1.12;
const GRAVITY = 24;

// Pre-allocated math helpers outside render loop (zero GC)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _raycaster = new THREE.Raycaster();
const _ndcCenter = new THREE.Vector2(0, 0);

const ZONE_PHASES = [
  { wait: 22, shrink: 28, radius: 102, dps: 2.5 },
  { wait: 18, shrink: 25, radius: 58, dps: 5.5 },
  { wait: 16, shrink: 24, radius: 24, dps: 9.5 },
  { wait: 14, shrink: 22, radius: 6, dps: 15 },
];

export class VanguardEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private textures: ProceduralTextureSet;
  private sound = new SoundEngine();

  private sunLight: THREE.DirectionalLight;
  private viewModel: ViewModelRig;
  private worldGroup!: THREE.Group;
  private colliders: ColliderAABB[] = [];
  private shootableEnv: THREE.Object3D[] = [];
  private structures: MapStructureMarker[] = [];
  private spawnPoints: THREE.Vector3[] = [];
  private lootSpots: THREE.Vector3[] = [];
  private cargoPlane!: THREE.Group;

  // Blue Zone visual wall
  private zoneMesh!: THREE.Mesh;
  private zoneMaterial!: THREE.ShaderMaterial;

  // Dynamic match entities
  private matchGroup = new THREE.Group();
  private bots: BotEntity[] = [];
  private botHitMeshes: THREE.Mesh[] = [];
  private loots: LootEntity[] = [];
  private nextLootId = 1;

  // Pooled VFX
  private tracers: TracerPoolItem[] = [];
  private particles: ParticleItem[] = [];

  // Core game state
  private phase: GamePhase = 'title';
  private settings: GameSettings = {
    sensitivity: 1.0,
    muted: false,
    difficulty: 'standard',
  };
  private pointerLocked = false;
  private dragLooking = false;
  private lastDragX = 0;
  private lastDragY = 0;

  // Player state
  private playerPos = new THREE.Vector3(0, 0, 8);
  private playerVel = new THREE.Vector3();
  private playerYaw = 0;
  private playerPitch = 0;
  private recoilPitch = 0;
  private recoilYaw = 0;
  private currentEyeHeight = PLAYER_EYE_STAND;
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private footstepTimer = 0;
  private walkBobPhase = 0;
  private swayX = 0;
  private swayY = 0;
  private weaponKickZ = 0;
  private weaponKickRot = 0;
  private muzzleFlashTimer = 0;
  private cameraShake = 0;
  private hitstopTimer = 0;

  private health = 100;
  private maxHealth = 100;
  private armor = 50;
  private maxArmor = 100;
  private medkits = 2;
  private healingTimer = 0;
  private readonly healDuration = 2.4;

  private activeWeapon: WeaponId = 'm416';
  private weapons!: Record<WeaponId, WeaponState>;
  private fireCooldown = 0;
  private reloading = false;
  private reloadTimer = 0;
  private isAds = false;
  private adsBlend = 0;
  private currentFov = 74;

  // Match telemetry
  private kills = 0;
  private damageDealt = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private headshots = 0;
  private survivalTime = 0;
  private placement = TOTAL_BOTS + 1;
  private killFeed: KillFeedEntry[] = [];
  private killFeedSeq = 1;
  private hitMarkerType: 'none' | 'body' | 'head' | 'kill' = 'none';
  private hitMarkerSeq = 0;
  private damageFlash = 0;
  private damageDirectionDeg: number | null = null;
  private damageDirTimer = 0;
  private pickupHint: string | null = null;
  private statusBanner: string | null = null;
  private statusBannerTimer = 0;
  private radarBlips: RadarBlip[] = [];

  // Zone state
  private zonePhaseIndex = 0;
  private zoneShrinking = false;
  private zoneTimer = ZONE_PHASES[0].wait;
  private zoneRadius = PLAYABLE_RADIUS;
  private zoneCenter = new THREE.Vector2(0, 0);
  private startZoneRadius = PLAYABLE_RADIUS;
  private startZoneCenter = new THREE.Vector2(0, 0);
  private nextZoneRadius = ZONE_PHASES[0].radius;
  private nextZoneCenter = new THREE.Vector2(0, 0);
  private zoneDamageAccum = 0;

  // Airdrop state
  private airdropTimer = 34;
  private airdropActive = false;
  private airdropPos = new THREE.Vector3();

  // Inputs
  private keys = new Set<string>();
  private firingHeld = false;
  private semiAutoLocked = false;

  // Loop & callbacks
  private frameId = 0;
  private destroyed = false;
  private lastTime = performance.now();
  private hudEmitTimer = 0;
  private titleOrbitAngle = 0.4;
  private onHudUpdate: (snap: HudSnapshot) => void;
  private onPhaseChange: (phase: GamePhase) => void;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snap: HudSnapshot) => void,
    onPhaseChange: (phase: GamePhase) => void
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onPhaseChange = onPhaseChange;

    // 1. Software WebGL detection (by renderer string, never userAgent)
    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // 2. Renderer with ACESFilmic & SRGBColorSpace
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // 3. Scene, Environment Reflection Map & Horizon-Matched Atmospheric Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xc5d6e4);
    this.scene.fog = new THREE.FogExp2(0xc5d6e4, 0.0042);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmrem.dispose();

    // 4. Camera (added to scene so attached 1st-person viewmodel renders cleanly)
    this.camera = new THREE.PerspectiveCamera(
      74,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.08,
      520
    );
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // 5. Warm Sun + Cool Hemisphere Fill Lighting Rig
    const hemi = new THREE.HemisphereLight(0x9bc4e8, 0x5c5340, 0.85);
    hemi.position.set(0, 80, 0);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.15);
    this.sunLight.position.set(78, 92, -88);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    const d = 68;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Subtle cool rim backlight from opposite horizon
    const rimLight = new THREE.DirectionalLight(0x8bb6db, 0.45);
    rimLight.position.set(-60, 35, 70);
    this.scene.add(rimLight);

    // 6. Procedural PBR Textures & Battlefield World
    this.textures = createProceduralTextures(this.renderer);
    const built = buildBattlefieldWorld(this.textures);
    this.worldGroup = built.worldGroup;
    this.colliders = built.colliders;
    this.shootableEnv = built.shootableEnv;
    this.structures = built.structures;
    this.spawnPoints = built.spawnPoints;
    this.lootSpots = built.lootSpots;
    this.cargoPlane = built.cargoPlane;
    this.scene.add(this.worldGroup);
    this.scene.add(this.matchGroup);

    // 7. First-Person ViewModel attached to Camera
    this.viewModel = createViewModelRig(this.textures);
    this.viewModel.root.position.set(0.24, -0.22, -0.42);
    this.viewModel.root.visible = false;
    this.camera.add(this.viewModel.root);

    // 8. Luminous Blue Zone Energy Wall Shader
    this.initBlueZoneVisual();

    // 9. Pooled Tracers & Particles
    this.initPools();

    // 10. Reset initial weapon state & spawn decorative preview bots on title screen
    this.resetWeapons();
    this.spawnMatchEntities();

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHud();
    this.lastTime = performance.now();
    this.loop();
  }

  public getMapStructures(): MapStructureMarker[] {
    return this.structures;
  }

  public updateSettings(partial: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...partial };
    this.sound.setMuted(this.settings.muted);
  }

  public startMatch(difficulty?: Difficulty): void {
    if (difficulty) {
      this.settings.difficulty = difficulty;
    }
    this.sound.unlock();
    this.clearInputs();

    // Reset player stats
    this.health = this.maxHealth;
    this.armor = 50;
    this.medkits = 2;
    this.healingTimer = 0;
    this.kills = 0;
    this.damageDealt = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.headshots = 0;
    this.survivalTime = 0;
    this.placement = TOTAL_BOTS + 1;
    this.killFeed = [];
    this.radarBlips = [];
    this.damageFlash = 0;
    this.damageDirectionDeg = null;
    this.reloading = false;
    this.reloadTimer = 0;
    this.isAds = false;
    this.adsBlend = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.cameraShake = 0;
    this.hitstopTimer = 0;

    this.resetWeapons();
    this.switchWeapon('m416');

    // Spawn player at clear tactical landing spot near south road overlooking central outpost
    const startX = -3;
    const startZ = 44;
    this.playerPos.set(startX, groundHeightAt(startX, startZ), startZ);
    this.playerVel.set(0, 0, 0);
    this.playerYaw = 0.08;
    this.playerPitch = -0.02;
    this.grounded = true;

    // Reset Blue Zone phases
    this.zonePhaseIndex = 0;
    this.zoneShrinking = false;
    this.zoneTimer = ZONE_PHASES[0].wait;
    this.zoneRadius = PLAYABLE_RADIUS;
    this.zoneCenter.set(0, 0);
    this.startZoneRadius = PLAYABLE_RADIUS;
    this.startZoneCenter.set(0, 0);
    this.pickNextSafeZone(ZONE_PHASES[0].radius);

    // Reset Airdrop
    this.airdropTimer = 28;
    this.airdropActive = false;

    this.spawnMatchEntities();
    this.viewModel.root.visible = true;
    this.setPhase('playing');
    this.showStatusBanner('SAFE ZONE MARKED — ELIMINATE ALL HOSTILES', 3.4);
    this.requestPointerLock();
    this.emitHud();
  }

  public resumeMatch(): void {
    if (this.phase !== 'paused') return;
    this.sound.unlock();
    this.clearInputs();
    this.setPhase('playing');
    this.requestPointerLock();
    this.emitHud();
  }

  public pauseMatch(): void {
    if (this.phase !== 'playing') return;
    this.clearInputs();
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }
    this.setPhase('paused');
    this.emitHud();
  }

  public returnToTitle(): void {
    this.clearInputs();
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }
    this.viewModel.root.visible = false;
    this.setPhase('title');
    this.emitHud();
  }

  public requestPointerLock(): void {
    try {
      const el = this.renderer.domElement;
      if (el && el.requestPointerLock) {
        const res = el.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      }
    } catch {
      // Fallback drag-aim handles locked-down sandboxes smoothly
    }
  }

  private setPhase(p: GamePhase): void {
    this.phase = p;
    this.onPhaseChange(p);
  }

  private showStatusBanner(text: string, duration = 2.8): void {
    this.statusBanner = text;
    this.statusBannerTimer = duration;
  }

  private resetWeapons(): void {
    this.weapons = {
      m416: {
        id: 'm416',
        mag: WEAPONS.m416.magSize,
        reserve: WEAPONS.m416.startReserve,
        unlocked: true,
      },
      akm: {
        id: 'akm',
        mag: WEAPONS.akm.magSize,
        reserve: WEAPONS.akm.startReserve,
        unlocked: true,
      },
      ump45: {
        id: 'ump45',
        mag: WEAPONS.ump45.magSize,
        reserve: WEAPONS.ump45.startReserve,
        unlocked: true,
      },
      kar98k: {
        id: 'kar98k',
        mag: WEAPONS.kar98k.magSize,
        reserve: WEAPONS.kar98k.startReserve,
        unlocked: true,
      },
    };
  }

  private initBlueZoneVisual(): void {
    const geo = new THREE.CylinderGeometry(1, 1, 95, 64, 1, true);
    this.zoneMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(0x2895ff) },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          float scan = sin(vUv.y * 90.0 - uTime * 3.5) * 0.5 + 0.5;
          float grid = smoothstep(0.92, 1.0, sin(vUv.x * 240.0) * 0.5 + 0.5);
          float fadeTop = 1.0 - smoothstep(0.45, 1.0, vUv.y);
          float baseGlow = smoothstep(0.18, 0.0, vUv.y) * 0.35;
          float alpha = (0.14 + scan * 0.07 + grid * 0.12 + baseGlow) * fadeTop;
          gl_FragColor = vec4(uColor + vec3(0.2, 0.35, 0.5) * grid, alpha);
        }
      `,
    });
    this.zoneMesh = new THREE.Mesh(geo, this.zoneMaterial);
    this.zoneMesh.position.y = 38;
    this.zoneMesh.scale.set(PLAYABLE_RADIUS, 1, PLAYABLE_RADIUS);
    this.scene.add(this.zoneMesh);
  }

  private initPools(): void {
    // Pooled Tracer Beams
    const tracerGeo = new THREE.BoxGeometry(0.032, 0.032, 1);
    const tracerMat = new THREE.MeshBasicMaterial({
      color: 0xffe48a,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < 36; i++) {
      const mesh = new THREE.Mesh(tracerGeo, tracerMat.clone());
      mesh.visible = false;
      this.scene.add(mesh);
      this.tracers.push({ mesh, active: false, life: 0, maxLife: 0.09 });
    }

    // Pooled Impact Sparks / Blood / Brass Shells
    const partGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    for (let i = 0; i < 84; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(partGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(),
        active: false,
        life: 0,
        maxLife: 0.4,
        gravity: 14,
        spin: 6,
      });
    }
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex = 0xffe48a): void {
    const item = this.tracers.find((t) => !t.active);
    if (!item) return;
    const dist = start.distanceTo(end);
    if (dist < 0.2) return;
    item.active = true;
    item.life = 0;
    item.maxLife = 0.075;
    item.mesh.visible = true;
    item.mesh.position.copy(start).lerp(end, 0.5);
    item.mesh.scale.set(1, 1, Math.min(dist, 95));
    item.mesh.lookAt(end);
    const mat = item.mesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(colorHex);
    mat.opacity = 0.92;
  }

  private spawnParticles(
    origin: THREE.Vector3,
    count: number,
    colorHex: number,
    speed: number,
    scale = 1,
    gravity = 16
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.24 + Math.random() * 0.26;
      p.gravity = gravity;
      p.spin = (Math.random() - 0.5) * 14;
      p.mesh.visible = true;
      p.mesh.position.copy(origin);
      p.mesh.scale.setScalar(scale * (0.7 + Math.random() * 0.6));
      p.vel.set(
        (Math.random() - 0.5) * speed * 2,
        (0.25 + Math.random() * 0.9) * speed,
        (Math.random() - 0.5) * speed * 2
      );
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(colorHex);
      mat.opacity = 1;
      spawned++;
    }
  }

  private spawnShellCasing(): void {
    const p = this.particles.find((item) => !item.active);
    if (!p) return;
    this.viewModel.ejectionPoint.getWorldPosition(_v1);
    p.active = true;
    p.life = 0;
    p.maxLife = 0.55;
    p.gravity = 15;
    p.spin = 18;
    p.mesh.visible = true;
    p.mesh.position.copy(_v1);
    p.mesh.scale.set(0.35, 0.35, 1.0);
    // Eject to camera's right + slightly up
    _right.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    p.vel
      .copy(_right)
      .multiplyScalar(2.4 + Math.random() * 0.8)
      .addScaledVector(_up, 1.6 + Math.random() * 0.5);
    const mat = p.mesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(0xe3b852);
    mat.opacity = 1;
  }

  private clearMatchEntities(): void {
    while (this.matchGroup.children.length > 0) {
      this.matchGroup.remove(this.matchGroup.children[0]);
    }
    this.bots = [];
    this.botHitMeshes = [];
    this.loots = [];
  }

  private spawnMatchEntities(): void {
    this.clearMatchEntities();

    // Shuffle spawn points
    const pts = [...this.spawnPoints].sort(() => Math.random() - 0.5);
    const botWeapons: WeaponId[] = ['m416', 'akm', 'ump45', 'm416', 'akm', 'kar98k'];
    const uniformTints = [0xd6dcc8, 0xc9b99e, 0xa8b5a6, 0xbec4cc, 0xd4c6a8];

    for (let i = 0; i < TOTAL_BOTS; i++) {
      const sp = pts[i % pts.length].clone();
      // Keep bots at least 30m away from player's initial landing spot
      if (sp.distanceTo(this.playerPos) < 32) {
        sp.x = -sp.x;
        sp.z = -sp.z;
        sp.y = groundHeightAt(sp.x, sp.z);
      }
      const id = i + 1;
      const rig = createCombatantMesh(id, this.textures, uniformTints[i % uniformTints.length]);
      rig.root.position.copy(sp);
      this.matchGroup.add(rig.root);
      this.botHitMeshes.push(...rig.hitMeshes);

      const bot: BotEntity = {
        id,
        name: BOT_CALLSIGNS[i % BOT_CALLSIGNS.length],
        alive: true,
        deathTimer: 0,
        health: 100,
        maxHealth: 100,
        weapon: botWeapons[i % botWeapons.length],
        pos: sp,
        vel: new THREE.Vector3(),
        yaw: Math.random() * Math.PI * 2,
        targetYaw: 0,
        speed: 4.5 + Math.random() * 1.15,
        walkPhase: Math.random() * 6,
        strafeDir: Math.random() > 0.5 ? 1 : -1,
        strafeTimer: 1.5 + Math.random() * 2,
        fireCooldown: 0.6 + Math.random() * 1.4,
        burstLeft: 0,
        hitFlashTimer: 0,
        muzzleFlashTimer: 0,
        waypoint: this.pickRandomPointInZone(PLAYABLE_RADIUS * 0.78),
        aiThinkTimer: Math.random() * 0.5,
        rig,
      };
      this.bots.push(bot);
    }

    // Spawn Tactical Loot Crates across compounds & valley
    const lootTypes: ('ammo' | 'medkit' | 'armor')[] = ['ammo', 'medkit', 'armor', 'ammo', 'medkit'];
    this.lootSpots.forEach((pt, idx) => {
      this.spawnLoot(pt.x, pt.z, lootTypes[idx % lootTypes.length]);
    });
  }

  private spawnLoot(x: number, z: number, type: 'ammo' | 'medkit' | 'armor' | 'airdrop'): void {
    const y = groundHeightAt(x, z);
    const mesh = createLootCrateMesh(type, this.textures);
    mesh.position.set(x, y, z);
    this.matchGroup.add(mesh);
    this.loots.push({
      id: this.nextLootId++,
      type,
      pos: new THREE.Vector3(x, y, z),
      mesh,
      collected: false,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  private pickRandomPointInZone(maxR: number): THREE.Vector3 {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * Math.max(4, maxR);
    const x = THREE.MathUtils.clamp(this.zoneCenter.x + Math.cos(a) * r, -PLAYABLE_RADIUS + 10, PLAYABLE_RADIUS - 10);
    const z = THREE.MathUtils.clamp(this.zoneCenter.y + Math.sin(a) * r, -PLAYABLE_RADIUS + 10, PLAYABLE_RADIUS - 10);
    return new THREE.Vector3(x, groundHeightAt(x, z), z);
  }

  private pickNextSafeZone(targetRadius: number): void {
    const maxShift = Math.max(0, this.zoneRadius - targetRadius - 4);
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.random() * maxShift * 0.75;
    this.nextZoneRadius = targetRadius;
    this.nextZoneCenter.set(
      this.zoneCenter.x + Math.cos(angle) * dist,
      this.zoneCenter.y + Math.sin(angle) * dist
    );
  }

  private clearInputs(): void {
    this.keys.clear();
    this.firingHeld = false;
    this.isAds = false;
    this.dragLooking = false;
    this.semiAutoLocked = false;
  }

  // Input Event Listeners
  private onKeyDown = (e: KeyboardEvent) => {
    if (this.phase === 'title') {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.startMatch();
      }
      return;
    }

    if (e.code === 'KeyM') {
      this.settings.muted = !this.settings.muted;
      this.sound.setMuted(this.settings.muted);
      this.emitHud();
      return;
    }

    if (e.code === 'Escape') {
      if (this.phase === 'playing') {
        this.pauseMatch();
      } else if (this.phase === 'paused') {
        this.resumeMatch();
      }
      return;
    }

    if (this.phase !== 'playing') return;

    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }

    const wasDown = this.keys.has(e.code);
    this.keys.add(e.code);

    if (!wasDown) {
      if (e.code === 'Space') this.jumpBufferTimer = 0.14;
      if (e.code === 'Digit1') this.switchWeapon('m416');
      if (e.code === 'Digit2') this.switchWeapon('akm');
      if (e.code === 'Digit3') this.switchWeapon('ump45');
      if (e.code === 'Digit4') this.switchWeapon('kar98k');
      if (e.code === 'KeyR') this.startReload();
      if (e.code === 'KeyH' || e.code === 'Digit5') this.startHealing();
      if (e.code === 'KeyQ' || e.code === 'KeyE') this.isAds = !this.isAds;
      if (e.code === 'KeyF') this.tryManualPickupOrHeal();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.phase !== 'playing') return;
    if (e.target !== this.renderer.domElement) return;
    this.sound.unlock();

    if (e.button === 0) {
      if (!this.pointerLocked) {
        this.requestPointerLock();
        this.dragLooking = true;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
      }
      this.firingHeld = true;
      this.semiAutoLocked = false;
    } else if (e.button === 2) {
      this.isAds = true;
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.firingHeld = false;
      this.semiAutoLocked = false;
      this.dragLooking = false;
    } else if (e.button === 2) {
      this.isAds = false;
    }
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.phase !== 'playing') return;
    const adsSensMult = this.isAds ? (WEAPONS[this.activeWeapon].isScopedSniper ? 0.28 : 0.62) : 1.0;
    const sens = 0.0021 * this.settings.sensitivity * adsSensMult;

    let dx = 0;
    let dy = 0;
    if (this.pointerLocked) {
      dx = e.movementX || 0;
      dy = e.movementY || 0;
    } else if (this.dragLooking) {
      dx = e.clientX - this.lastDragX;
      dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
    } else {
      return;
    }

    // Clamp huge single-frame mouse jumps (browser pointer lock artifact guard)
    dx = THREE.MathUtils.clamp(dx, -160, 160);
    dy = THREE.MathUtils.clamp(dy, -160, 160);

    this.playerYaw -= dx * sens;
    this.playerPitch = THREE.MathUtils.clamp(this.playerPitch - dy * sens, -1.35, 1.35);

    // Subtle procedural weapon sway
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00028, -0.04, 0.04);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.00022, -0.03, 0.03);
  };

  private onWheel = (e: WheelEvent) => {
    if (this.phase !== 'playing') return;
    const idx = WEAPON_ORDER.indexOf(this.activeWeapon);
    const nextIdx = (idx + (e.deltaY > 0 ? 1 : -1) + WEAPON_ORDER.length) % WEAPON_ORDER.length;
    this.switchWeapon(WEAPON_ORDER[nextIdx]);
  };

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onPointerLockChange = () => {
    const locked = document.pointerLockElement === this.renderer.domElement;
    const wasLocked = this.pointerLocked;
    this.pointerLocked = locked;
    if (wasLocked && !locked && this.phase === 'playing') {
      // User pressed Esc to unlock pointer -> cleanly pause
      this.pauseMatch();
    }
    this.emitHud();
  };

  private onWindowBlur = () => {
    this.clearInputs();
    if (this.phase === 'playing') {
      this.pauseMatch();
    }
  };

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
  }

  private switchWeapon(id: WeaponId): void {
    if (this.activeWeapon === id && this.viewModel.models[id].visible) return;
    this.activeWeapon = id;
    this.reloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0.22;
    this.weaponKickZ = 0.08;
    WEAPON_ORDER.forEach((w) => {
      this.viewModel.models[w].visible = w === id;
    });
    this.emitHud();
  }

  private startReload(): void {
    if (this.reloading) return;
    const spec = WEAPONS[this.activeWeapon];
    const st = this.weapons[this.activeWeapon];
    if (st.mag >= spec.magSize || st.reserve <= 0) return;
    this.reloading = true;
    this.reloadTimer = spec.reloadTime;
    this.isAds = false;
    this.sound.playReloadStart();
  }

  private startHealing(): void {
    if (this.healingTimer > 0 || this.medkits <= 0 || this.health >= this.maxHealth) return;
    this.healingTimer = this.healDuration;
    this.isAds = false;
    this.showStatusBanner('APPLYING MEDKIT...', 2.2);
  }

  private tryManualPickupOrHeal(): void {
    // Check nearby loot first, otherwise use medkit if injured
    for (const l of this.loots) {
      if (!l.collected && l.pos.distanceTo(this.playerPos) < 4.2) {
        this.collectLoot(l);
        return;
      }
    }
    if (this.health < this.maxHealth && this.medkits > 0) {
      this.startHealing();
    }
  }

  private collectLoot(l: LootEntity): void {
    l.collected = true;
    l.mesh.visible = false;
    this.sound.playPickup();

    if (l.type === 'medkit') {
      this.medkits = Math.min(5, this.medkits + 1);
      this.showStatusBanner('+1 MEDKIT ACQUIRED', 1.8);
    } else if (l.type === 'armor') {
      this.armor = Math.min(this.maxArmor, this.armor + 55);
      this.showStatusBanner('TACTICAL VEST REPAIRED (+55 ARMOR)', 1.8);
    } else if (l.type === 'airdrop') {
      this.armor = this.maxArmor;
      this.medkits = Math.min(5, this.medkits + 2);
      this.weapons.kar98k.reserve = Math.min(WEAPONS.kar98k.maxReserve, this.weapons.kar98k.reserve + 15);
      this.weapons.m416.reserve = Math.min(WEAPONS.m416.maxReserve, this.weapons.m416.reserve + 60);
      this.weapons.akm.reserve = Math.min(WEAPONS.akm.maxReserve, this.weapons.akm.reserve + 60);
      this.airdropActive = false;
      this.showStatusBanner('SUPPLY DROP SECURED — FULL ARMOR & AMMO', 2.8);
    } else {
      // Ammo crate replenishes all weapons
      this.weapons.m416.reserve = Math.min(WEAPONS.m416.maxReserve, this.weapons.m416.reserve + 45);
      this.weapons.akm.reserve = Math.min(WEAPONS.akm.maxReserve, this.weapons.akm.reserve + 45);
      this.weapons.ump45.reserve = Math.min(WEAPONS.ump45.maxReserve, this.weapons.ump45.reserve + 50);
      this.weapons.kar98k.reserve = Math.min(WEAPONS.kar98k.maxReserve, this.weapons.kar98k.reserve + 8);
      this.showStatusBanner('AMMO RESUPPLIED', 1.6);
    }
  }

  // Main Simulation & Render Loop (with Software WebGL fenceSync pacing)
  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (this.destroyed) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private loop = () => {
    if (this.destroyed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.update(dt, now * 0.001);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.loop);
    } else {
      this.frameId = requestAnimationFrame(this.loop);
    }
  };

  private update(dt: number, elapsedSec: number): void {
    // Animate overhead cargo plane & blue zone energy shader regardless of phase
    this.zoneMaterial.uniforms.uTime.value = elapsedSec;
    const planeAngle = elapsedSec * 0.095;
    this.cargoPlane.position.set(Math.cos(planeAngle) * 145, 76, Math.sin(planeAngle) * 145);
    this.cargoPlane.rotation.y = -planeAngle;
    this.cargoPlane.rotation.z = 0.14;

    if (this.phase === 'title') {
      // Atmospheric sweeping camera pan across the sunlit military outpost valley
      this.titleOrbitAngle += dt * 0.085;
      const r = 56;
      const cx = Math.cos(this.titleOrbitAngle) * r;
      const cz = Math.sin(this.titleOrbitAngle) * r;
      this.camera.position.set(cx, 17.5 + Math.sin(elapsedSec * 0.35) * 1.6, cz);
      this.camera.lookAt(0, 4.2, -4);
      this.sunLight.target.position.set(0, 0, 0);
      this.sunLight.position.set(78, 92, -88);
      return;
    }

    if (this.phase !== 'playing') {
      return;
    }

    // Brief 35ms hitstop freeze on heavy headshot kills
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    this.survivalTime += dt;

    // Timers
    if (this.statusBannerTimer > 0) {
      this.statusBannerTimer -= dt;
      if (this.statusBannerTimer <= 0) this.statusBanner = null;
    }
    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
    }
    if (this.damageDirTimer > 0) {
      this.damageDirTimer -= dt;
      if (this.damageDirTimer <= 0) this.damageDirectionDeg = null;
    }

    this.updatePlayer(dt);
    this.updateWeapons(dt);
    this.updateZone(dt);
    this.updateBots(dt);
    this.updateLootAndAirdrop(dt);
    this.updateVfx(dt);

    // Keep shadow map centered around player for razor-sharp nearby shadows everywhere
    this.sunLight.target.position.set(this.playerPos.x, this.playerPos.y, this.playerPos.z);
    this.sunLight.position.set(
      this.playerPos.x + 62,
      this.playerPos.y + 84,
      this.playerPos.z - 72
    );

    // Decay radar blips
    for (let i = this.radarBlips.length - 1; i >= 0; i--) {
      this.radarBlips[i].alpha -= dt * 0.45;
      if (this.radarBlips[i].alpha <= 0) {
        this.radarBlips.splice(i, 1);
      }
    }

    // Throttled HUD snapshot emit (~20Hz)
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.05) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private updatePlayer(dt: number): void {
    const isCrouching = this.keys.has('KeyC') || this.keys.has('ControlLeft');
    const moveFwd = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
                    (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const moveSide = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
                     (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

    const wantsSprint =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) &&
      moveFwd > 0 &&
      !isCrouching &&
      !this.isAds &&
      this.healingTimer <= 0;

    // Cancel healing if player starts sprinting or firing
    if (this.healingTimer > 0) {
      if (this.firingHeld || wantsSprint) {
        this.healingTimer = 0;
        this.showStatusBanner('HEALING CANCELLED', 1.2);
      } else {
        this.healingTimer -= dt;
        if (this.healingTimer <= 0) {
          this.healingTimer = 0;
          this.medkits = Math.max(0, this.medkits - 1);
          this.health = Math.min(this.maxHealth, this.health + 65);
          this.sound.playHealComplete();
          this.showStatusBanner('HEALTH RESTORED (+65 HP)', 1.8);
        }
      }
    }

    const spec = WEAPONS[this.activeWeapon];
    let targetSpeed = 6.2 * spec.moveSpeedMult;
    if (wantsSprint) targetSpeed = 9.4 * spec.moveSpeedMult;
    else if (isCrouching) targetSpeed = 3.4;
    else if (this.isAds) targetSpeed = 3.8;
    if (this.healingTimer > 0) targetSpeed *= 0.45;

    // Horizontal movement vector
    _forward.set(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    _right.set(Math.cos(this.playerYaw), 0, -Math.sin(this.playerYaw));
    _dir.set(0, 0, 0).addScaledVector(_forward, moveFwd).addScaledVector(_right, moveSide);
    if (_dir.lengthSq() > 0.0001) {
      _dir.normalize().multiplyScalar(targetSpeed);
    }

    const accel = this.grounded ? 14 : 4.5;
    this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, _dir.x, accel, dt);
    this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, _dir.z, accel, dt);

    // Jump with coyote time & jump buffer
    if (this.grounded) {
      this.coyoteTimer = 0.12;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }
    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer -= dt;
      if (this.coyoteTimer > 0) {
        this.playerVel.y = 8.4;
        this.grounded = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
      }
    }

    // Gravity
    this.playerVel.y -= GRAVITY * dt;

    // Sliding collision resolution (X then Z)
    const nextX = this.playerPos.x + this.playerVel.x * dt;
    if (!this.collidesWorld(nextX, this.playerPos.y, this.playerPos.z, PLAYER_RADIUS)) {
      this.playerPos.x = nextX;
    } else {
      this.playerVel.x = 0;
    }

    const nextZ = this.playerPos.z + this.playerVel.z * dt;
    if (!this.collidesWorld(this.playerPos.x, this.playerPos.y, nextZ, PLAYER_RADIUS)) {
      this.playerPos.z = nextZ;
    } else {
      this.playerVel.z = 0;
    }

    // Clamp to natural cliff perimeter
    const distFromCenter = Math.hypot(this.playerPos.x, this.playerPos.z);
    if (distFromCenter > PLAYABLE_RADIUS - 2) {
      const clampScale = (PLAYABLE_RADIUS - 2) / distFromCenter;
      this.playerPos.x *= clampScale;
      this.playerPos.z *= clampScale;
    }

    // Terrain grounding
    this.playerPos.y += this.playerVel.y * dt;
    const floorY = groundHeightAt(this.playerPos.x, this.playerPos.z);
    if (this.playerPos.y <= floorY) {
      this.playerPos.y = floorY;
      this.playerVel.y = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }

    // Smooth crouch eye height & walk bob
    const targetEye = isCrouching ? PLAYER_EYE_CROUCH : PLAYER_EYE_STAND;
    this.currentEyeHeight = THREE.MathUtils.damp(this.currentEyeHeight, targetEye, 12, dt);

    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (this.grounded && horizSpeed > 0.8) {
      const bobFreq = wantsSprint ? 12.5 : 8.5;
      this.walkBobPhase += dt * bobFreq;
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        this.sound.playFootstep(wantsSprint);
        this.footstepTimer = wantsSprint ? 0.31 : isCrouching ? 0.54 : 0.43;
      }
    } else {
      this.footstepTimer = 0.08;
    }

    // Recoil spring decay & camera shake
    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 11, dt);
    this.recoilYaw = THREE.MathUtils.damp(this.recoilYaw, 0, 11, dt);
    this.cameraShake = Math.max(0, this.cameraShake - dt * 5.2);

    const shakeX = (Math.random() - 0.5) * this.cameraShake * 0.045;
    const shakeY = (Math.random() - 0.5) * this.cameraShake * 0.045;
    const bobAmp = this.isAds ? 0.008 : wantsSprint ? 0.055 : 0.028;
    const bobOffsetY = this.grounded && horizSpeed > 0.8 ? Math.sin(this.walkBobPhase * 2) * bobAmp : 0;

    this.camera.position.set(
      this.playerPos.x,
      this.playerPos.y + this.currentEyeHeight + bobOffsetY,
      this.playerPos.z
    );
    this.camera.rotation.y = this.playerYaw + this.recoilYaw + shakeX;
    this.camera.rotation.x = THREE.MathUtils.clamp(
      this.playerPitch + this.recoilPitch + shakeY,
      -1.45,
      1.45
    );
    this.camera.rotation.z = THREE.MathUtils.damp(
      this.camera.rotation.z,
      -moveSide * (this.isAds ? 0.005 : 0.018),
      10,
      dt
    );

    // Smooth ADS FOV damping
    const targetFov = this.isAds ? spec.adsFov : wantsSprint ? 79 : 74;
    this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 13, dt);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private collidesWorld(x: number, y: number, z: number, radius: number): boolean {
    const feetY = y + 0.35;
    const headY = y + 1.75;
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (headY < c.minY || feetY > c.maxY) continue;
      if (
        x + radius > c.minX &&
        x - radius < c.maxX &&
        z + radius > c.minZ &&
        z - radius < c.maxZ
      ) {
        return true;
      }
    }
    return false;
  }

  private updateWeapons(dt: number): void {
    const spec = WEAPONS[this.activeWeapon];
    const st = this.weapons[this.activeWeapon];

    if (this.fireCooldown > 0) this.fireCooldown -= dt;

    // Reload timer
    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        const needed = spec.magSize - st.mag;
        const loaded = Math.min(needed, st.reserve);
        st.mag += loaded;
        st.reserve -= loaded;
        this.sound.playReloadComplete();
      }
    }

    // Trigger fire
    if (this.firingHeld && !this.reloading && this.fireCooldown <= 0) {
      if (spec.automatic || !this.semiAutoLocked) {
        if (st.mag > 0) {
          this.firePlayerWeapon();
          if (!spec.automatic) this.semiAutoLocked = true;
        } else {
          this.sound.playEmptyClick();
          this.fireCooldown = 0.25;
          if (st.reserve > 0) this.startReload();
        }
      }
    }

    // Viewmodel smooth ADS centering, recoil kick recovery, reload tilt & sway
    const targetAds = this.isAds && !this.reloading ? 1 : 0;
    this.adsBlend = THREE.MathUtils.damp(this.adsBlend, targetAds, 15, dt);
    this.swayX = THREE.MathUtils.damp(this.swayX, 0, 10, dt);
    this.swayY = THREE.MathUtils.damp(this.swayY, 0, 10, dt);
    this.weaponKickZ = THREE.MathUtils.damp(this.weaponKickZ, 0, 18, dt);
    this.weaponKickRot = THREE.MathUtils.damp(this.weaponKickRot, 0, 16, dt);

    // Hide 3D sniper model when fully zoomed into 4x scope reticle
    this.viewModel.root.visible = !(spec.isScopedSniper && this.adsBlend > 0.62);

    const hipX = 0.24;
    const hipY = -0.22;
    const hipZ = -0.42;
    const adsX = 0.0;
    const adsY = -0.102;
    const adsZ = -0.32;

    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const bobScale = (1 - this.adsBlend * 0.85) * Math.min(1, horizSpeed / 6);
    const bobX = Math.cos(this.walkBobPhase) * 0.012 * bobScale;
    const bobY = Math.abs(Math.sin(this.walkBobPhase)) * 0.012 * bobScale;

    const reloadDip = this.reloading ? Math.sin((this.reloadTimer / spec.reloadTime) * Math.PI) : 0;

    this.viewModel.root.position.set(
      THREE.MathUtils.lerp(hipX, adsX, this.adsBlend) + this.swayX + bobX,
      THREE.MathUtils.lerp(hipY, adsY, this.adsBlend) + this.swayY - bobY - reloadDip * 0.16,
      THREE.MathUtils.lerp(hipZ, adsZ, this.adsBlend) + this.weaponKickZ
    );
    this.viewModel.root.rotation.set(
      this.weaponKickRot - reloadDip * 0.55,
      this.swayX * 1.4,
      reloadDip * 0.45
    );

    // Muzzle flash decay
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      const alpha = Math.max(0, this.muzzleFlashTimer / 0.045);
      (this.viewModel.muzzleFlashSprite.material as THREE.SpriteMaterial).opacity = alpha;
      this.viewModel.muzzleLight.intensity = alpha * 4.5;
    } else {
      (this.viewModel.muzzleFlashSprite.material as THREE.SpriteMaterial).opacity = 0;
      this.viewModel.muzzleLight.intensity = 0;
    }
  }

  private firePlayerWeapon(): void {
    const spec = WEAPONS[this.activeWeapon];
    const st = this.weapons[this.activeWeapon];
    st.mag--;
    this.shotsFired++;
    this.fireCooldown = 1 / spec.fireRate;
    this.sound.playGunshot(spec.id, 0);

    // Recoil kick & muzzle flash
    const crouchMult = this.keys.has('KeyC') || this.keys.has('ControlLeft') ? 0.7 : 1.0;
    this.recoilPitch += spec.recoilPitch * crouchMult;
    this.recoilYaw += (Math.random() - 0.5) * spec.recoilYaw * 2 * crouchMult;
    this.playerPitch = THREE.MathUtils.clamp(this.playerPitch + spec.recoilPitch * 0.45 * crouchMult, -1.35, 1.35);
    this.weaponKickZ = spec.id === 'kar98k' ? 0.12 : 0.048;
    this.weaponKickRot = spec.id === 'kar98k' ? 0.18 : 0.065;
    this.cameraShake = Math.min(1, this.cameraShake + (spec.id === 'kar98k' ? 0.65 : 0.22));
    this.muzzleFlashTimer = 0.045;
    this.viewModel.muzzleFlashSprite.material.rotation = Math.random() * Math.PI * 2;
    this.spawnShellCasing();

    // Calculate ray with movement & ADS spread
    const speedFactor = Math.min(1.5, Math.hypot(this.playerVel.x, this.playerVel.z) / 6);
    const spread =
      THREE.MathUtils.lerp(spec.spreadHip, spec.spreadAds, this.adsBlend) *
      (1 + speedFactor * (this.isAds ? 0.35 : 0.85)) *
      crouchMult;

    _raycaster.setFromCamera(_ndcCenter, this.camera);
    _raycaster.ray.direction.x += (Math.random() - 0.5) * spread;
    _raycaster.ray.direction.y += (Math.random() - 0.5) * spread;
    _raycaster.ray.direction.z += (Math.random() - 0.5) * spread;
    _raycaster.ray.direction.normalize();
    _raycaster.far = spec.range;

    // Check environment obstruction first
    const envHits = _raycaster.intersectObjects(this.shootableEnv, true);
    let maxDist = spec.range;
    let impactPoint = _v2
      .copy(_raycaster.ray.origin)
      .addScaledVector(_raycaster.ray.direction, spec.range);
    let hitEnv = false;

    if (envHits.length > 0) {
      maxDist = envHits[0].distance;
      impactPoint.copy(envHits[0].point);
      hitEnv = true;
    }

    // Check AI bot hitboxes closer than environment wall
    const botHits = _raycaster.intersectObjects(this.botHitMeshes, false);
    let hitBot: BotEntity | null = null;
    let isHeadshot = false;

    for (let i = 0; i < botHits.length; i++) {
      const h = botHits[i];
      if (h.distance >= maxDist) break;
      const botId = h.object.userData.botId as number | undefined;
      if (!botId) continue;
      const candidate = this.bots.find((b) => b.id === botId && b.alive);
      if (candidate) {
        hitBot = candidate;
        isHeadshot = h.object.userData.zone === 'head';
        impactPoint.copy(h.point);
        break;
      }
    }

    // Tracer beam from gun muzzle to impact
    this.viewModel.muzzlePoint.getWorldPosition(_v1);
    if (spec.isScopedSniper && this.adsBlend > 0.6) {
      _v1.copy(this.camera.position).addScaledVector(_up, -0.14);
    }
    this.spawnTracer(_v1, impactPoint, spec.id === 'kar98k' ? 0xfff3b0 : 0xffd97d);

    if (hitBot) {
      this.shotsHit++;
      const dmg = Math.round(spec.damage * (isHeadshot ? spec.headshotMult : 1));
      this.damageDealt += dmg;
      if (isHeadshot) this.headshots++;
      this.spawnParticles(impactPoint, isHeadshot ? 12 : 7, isHeadshot ? 0xff453a : 0xd93838, 4.5, 1.0, 14);
      const killed = this.damageBot(hitBot, dmg, 'YOU', spec.name, isHeadshot, true);
      this.sound.playHitmarker(isHeadshot, killed);
      this.hitMarkerType = killed ? 'kill' : isHeadshot ? 'head' : 'body';
      this.hitMarkerSeq++;
      if (killed && isHeadshot) {
        this.hitstopTimer = 0.036;
      }
    } else if (hitEnv) {
      // Concrete/metal dust spark burst
      this.spawnParticles(impactPoint, 6, 0xe8dcc4, 3.8, 0.85, 16);
    }

    // Auto-reload when magazine hits 0
    if (st.mag === 0 && st.reserve > 0) {
      this.startReload();
    }
  }

  private damageBot(
    bot: BotEntity,
    dmg: number,
    killerName: string,
    weaponName: string,
    headshot: boolean,
    killerIsPlayer: boolean
  ): boolean {
    if (!bot.alive) return false;
    bot.health -= dmg;
    bot.hitFlashTimer = 0.12;

    if (bot.health <= 0) {
      bot.alive = false;
      bot.deathTimer = 0;
      // Drop a loot crate where bot fell
      const dropType = Math.random() < 0.42 ? 'medkit' : Math.random() < 0.72 ? 'ammo' : 'armor';
      this.spawnLoot(bot.pos.x, bot.pos.z, dropType);

      if (killerIsPlayer) {
        this.kills++;
      }

      this.pushKillFeed({
        id: this.killFeedSeq++,
        killer: killerName,
        victim: bot.name,
        weapon: weaponName,
        headshot,
        killerIsPlayer,
        victimIsPlayer: false,
        timestamp: performance.now(),
      });

      this.checkVictoryCondition();
      return true;
    }

    // Alert bot to face player if shot by player
    if (killerIsPlayer) {
      bot.targetYaw = Math.atan2(this.playerPos.x - bot.pos.x, this.playerPos.z - bot.pos.z);
    }
    return false;
  }

  private damagePlayer(dmg: number, attackerPos: THREE.Vector3 | null, killerName: string, weaponName: string): void {
    if (this.phase !== 'playing') return;

    // Armor absorbs 40% damage while intact
    let remaining = dmg;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, Math.ceil(dmg * 0.42));
      this.armor -= absorbed;
      remaining = Math.max(1, dmg - absorbed);
    }

    this.health = Math.max(0, this.health - remaining);
    this.damageFlash = Math.min(1, this.damageFlash + 0.65);
    this.cameraShake = Math.min(1, this.cameraShake + 0.32);
    this.sound.playPlayerHit();

    if (attackerPos) {
      const angleToAttacker = Math.atan2(
        attackerPos.x - this.playerPos.x,
        attackerPos.z - this.playerPos.z
      );
      // Player looks along (-sin(yaw), -cos(yaw)), so forward world angle is yaw + PI
      const forwardAngle = this.playerYaw + Math.PI;
      let rel = THREE.MathUtils.radToDeg(forwardAngle - angleToAttacker);
      rel = ((rel + 540) % 360) - 180;
      this.damageDirectionDeg = rel;
      this.damageDirTimer = 1.1;
    }

    if (this.health <= 0) {
      this.placement = this.getAliveCount();
      this.pushKillFeed({
        id: this.killFeedSeq++,
        killer: killerName,
        victim: 'YOU',
        weapon: weaponName,
        headshot: false,
        killerIsPlayer: false,
        victimIsPlayer: true,
        timestamp: performance.now(),
      });
      this.clearInputs();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
      this.setPhase('gameover');
      this.emitHud();
    }
  }

  private checkVictoryCondition(): void {
    const aliveBots = this.bots.reduce((acc, b) => acc + (b.alive ? 1 : 0), 0);
    if (aliveBots === 0 && this.phase === 'playing') {
      this.placement = 1;
      this.sound.playVictory();
      this.clearInputs();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
      this.setPhase('victory');
      this.emitHud();
    }
  }

  private pushKillFeed(entry: KillFeedEntry): void {
    this.killFeed.unshift(entry);
    if (this.killFeed.length > 5) {
      this.killFeed.pop();
    }
  }

  private updateZone(dt: number): void {
    const phaseCfg = ZONE_PHASES[Math.min(this.zonePhaseIndex, ZONE_PHASES.length - 1)];
    this.zoneTimer -= dt;

    if (!this.zoneShrinking) {
      if (this.zoneTimer <= 0) {
        this.zoneShrinking = true;
        this.zoneTimer = phaseCfg.shrink;
        this.startZoneRadius = this.zoneRadius;
        this.startZoneCenter.copy(this.zoneCenter);
        this.showStatusBanner(`BLUE ZONE PHASE ${this.zonePhaseIndex + 1} CLOSING IN`, 3.2);
      }
    } else {
      const t = 1 - Math.max(0, this.zoneTimer) / phaseCfg.shrink;
      this.zoneRadius = THREE.MathUtils.lerp(this.startZoneRadius, this.nextZoneRadius, t);
      this.zoneCenter.lerpVectors(this.startZoneCenter, this.nextZoneCenter, t);

      if (this.zoneTimer <= 0) {
        this.zoneShrinking = false;
        this.zoneRadius = this.nextZoneRadius;
        this.zoneCenter.copy(this.nextZoneCenter);
        if (this.zonePhaseIndex < ZONE_PHASES.length - 1) {
          this.zonePhaseIndex++;
          const nextCfg = ZONE_PHASES[this.zonePhaseIndex];
          this.zoneTimer = nextCfg.wait;
          this.pickNextSafeZone(nextCfg.radius);
          this.showStatusBanner(`NEW SAFE ZONE ESTABLISHED — PHASE ${this.zonePhaseIndex + 1}`, 3.0);
        } else {
          this.zoneTimer = 999;
        }
      }
    }

    // Update 3D luminous Blue Zone wall mesh
    this.zoneMesh.position.set(this.zoneCenter.x, 38, this.zoneCenter.y);
    this.zoneMesh.scale.set(Math.max(1.5, this.zoneRadius), 1, Math.max(1.5, this.zoneRadius));

    // Apply Blue Zone tick damage to player if outside
    const playerDist = Math.hypot(
      this.playerPos.x - this.zoneCenter.x,
      this.playerPos.z - this.zoneCenter.y
    );
    if (playerDist > this.zoneRadius) {
      this.zoneDamageAccum += phaseCfg.dps * dt;
      if (this.zoneDamageAccum >= 1) {
        const tick = Math.floor(this.zoneDamageAccum);
        this.zoneDamageAccum -= tick;
        this.damagePlayer(tick, null, 'Blue Zone', 'Zone');
      }
    } else {
      this.zoneDamageAccum = 0;
    }
  }

  private updateBots(dt: number): void {
    const isVet = this.settings.difficulty === 'veteran';
    const engageRange = isVet ? 86 : 74;
    const accuracySpread = isVet ? 0.068 : 0.105;
    const phaseDps = ZONE_PHASES[Math.min(this.zonePhaseIndex, ZONE_PHASES.length - 1)].dps;

    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];

      // Animate fall-over upon elimination
      if (!b.alive) {
        if (b.deathTimer < 1.2) {
          b.deathTimer += dt;
          const fall = Math.min(1, b.deathTimer / 0.35);
          b.rig.root.rotation.x = -fall * (Math.PI / 2);
          b.rig.root.position.y = groundHeightAt(b.pos.x, b.pos.z) + (1 - fall) * 0.15 + 0.12;
        } else if (b.deathTimer < 8) {
          b.deathTimer += dt;
          if (b.deathTimer >= 8) {
            b.rig.root.visible = false;
          }
        }
        continue;
      }

      // Hit flash feedback
      if (b.hitFlashTimer > 0) {
        b.hitFlashTimer -= dt;
        const em = b.hitFlashTimer > 0 ? 0x661a14 : 0x000000;
        b.rig.materialsToFlash.forEach((m) => m.emissive.setHex(em));
      }

      // Muzzle flash decay
      if (b.muzzleFlashTimer > 0) {
        b.muzzleFlashTimer -= dt;
        (b.rig.muzzleFlash.material as THREE.SpriteMaterial).opacity =
          Math.max(0, b.muzzleFlashTimer / 0.06);
      } else {
        (b.rig.muzzleFlash.material as THREE.SpriteMaterial).opacity = 0;
      }

      // Blue zone damage to bots
      const botZoneDist = Math.hypot(b.pos.x - this.zoneCenter.x, b.pos.z - this.zoneCenter.y);
      if (botZoneDist > this.zoneRadius) {
        b.health -= phaseDps * 0.75 * dt;
        if (b.health <= 0) {
          this.damageBot(b, 999, 'Blue Zone', 'Zone', false, false);
          continue;
        }
      }

      // Find nearest visible hostile (player OR another bot for authentic BR action!)
      b.aiThinkTimer -= dt;
      b.strafeTimer -= dt;
      if (b.strafeTimer <= 0) {
        b.strafeDir = -b.strafeDir;
        b.strafeTimer = 1.4 + Math.random() * 2.2;
      }

      const distToPlayer = b.pos.distanceTo(this.playerPos);
      let targetPos: THREE.Vector3 | null = null;
      let targetBot: BotEntity | null = null;
      let targetDist = engageRange;

      if (distToPlayer < targetDist) {
        targetDist = distToPlayer;
        targetPos = this.playerPos;
      }

      // Check other bots for AI vs AI gunfights
      for (let j = 0; j < this.bots.length; j++) {
        if (i === j || !this.bots[j].alive) continue;
        const d = b.pos.distanceTo(this.bots[j].pos);
        if (d < targetDist * 0.92) {
          targetDist = d;
          targetPos = this.bots[j].pos;
          targetBot = this.bots[j];
        }
      }

      // Urgent safe-zone rotation if outside next safe zone
      const urgentZoneMove =
        botZoneDist > this.zoneRadius - 8 ||
        Math.hypot(b.pos.x - this.nextZoneCenter.x, b.pos.z - this.nextZoneCenter.y) >
          this.nextZoneRadius + 18;

      let moveX = 0;
      let moveZ = 0;

      if (targetPos && !urgentZoneMove && targetDist < engageRange) {
        // Face target & tactical strafe
        const dx = targetPos.x - b.pos.x;
        const dz = targetPos.z - b.pos.z;
        b.targetYaw = Math.atan2(dx, dz);

        const invD = 1 / Math.max(0.01, targetDist);
        const nx = dx * invD;
        const nz = dz * invD;

        if (targetDist > 26) {
          moveX = nx * 0.65 - nz * b.strafeDir * 0.72;
          moveZ = nz * 0.65 + nx * b.strafeDir * 0.72;
        } else if (targetDist < 12) {
          moveX = -nx * 0.5 - nz * b.strafeDir * 0.85;
          moveZ = -nz * 0.5 + nx * b.strafeDir * 0.85;
        } else {
          moveX = -nz * b.strafeDir;
          moveZ = nx * b.strafeDir;
        }

        // Fire burst if cooldown ready and line of sight is clear
        b.fireCooldown -= dt;
        if (b.fireCooldown <= 0) {
          if (this.hasLineOfSight(b.pos, targetPos)) {
            this.fireBotWeapon(b, targetPos, targetBot, accuracySpread);
            b.burstLeft = b.burstLeft > 0 ? b.burstLeft - 1 : 2 + Math.floor(Math.random() * 3);
            b.fireCooldown =
              b.burstLeft > 0
                ? b.weapon === 'kar98k'
                  ? 1.35
                  : 0.16 + Math.random() * 0.08
                : (isVet ? 0.75 : 1.15) + Math.random() * 0.85;
          } else {
            b.fireCooldown = 0.45;
          }
        }
      } else {
        // Patrol or rotate inside Safe Zone
        if (urgentZoneMove || b.pos.distanceTo(b.waypoint) < 4.5) {
          const aimRadius = Math.max(6, this.nextZoneRadius * 0.78);
          const a = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * aimRadius;
          b.waypoint.set(
            this.nextZoneCenter.x + Math.cos(a) * r,
            0,
            this.nextZoneCenter.y + Math.sin(a) * r
          );
          b.waypoint.y = groundHeightAt(b.waypoint.x, b.waypoint.z);
        }
        const dx = b.waypoint.x - b.pos.x;
        const dz = b.waypoint.z - b.pos.z;
        const len = Math.hypot(dx, dz) || 1;
        moveX = dx / len;
        moveZ = dz / len;
        b.targetYaw = Math.atan2(moveX, moveZ);
      }

      // Smooth yaw turning
      let yawDiff = b.targetYaw - b.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      b.yaw += yawDiff * Math.min(1, dt * 7);

      // Apply movement with AABB obstacle avoidance
      const stepSpeed = b.speed * (urgentZoneMove ? 1.18 : 1.0);
      const nx = b.pos.x + moveX * stepSpeed * dt;
      const nz = b.pos.z + moveZ * stepSpeed * dt;
      let moved = false;

      if (!this.collidesWorld(nx, b.pos.y, b.pos.z, 0.52)) {
        b.pos.x = nx;
        moved = true;
      } else {
        b.strafeDir = -b.strafeDir;
      }
      if (!this.collidesWorld(b.pos.x, b.pos.y, nz, 0.52)) {
        b.pos.z = nz;
        moved = true;
      } else {
        b.strafeDir = -b.strafeDir;
      }

      b.pos.y = groundHeightAt(b.pos.x, b.pos.z);

      // Sync 3D composite soldier rig & leg stride animation
      b.rig.root.position.copy(b.pos);
      b.rig.root.rotation.y = b.yaw;
      if (moved) {
        b.walkPhase += dt * stepSpeed * 2.1;
        const swing = Math.sin(b.walkPhase) * 0.55;
        b.rig.leftLeg.rotation.x = swing;
        b.rig.rightLeg.rotation.x = -swing;
        b.rig.upperBody.position.y = 0.86 + Math.abs(Math.sin(b.walkPhase)) * 0.04;
      } else {
        b.rig.leftLeg.rotation.x = THREE.MathUtils.damp(b.rig.leftLeg.rotation.x, 0, 8, dt);
        b.rig.rightLeg.rotation.x = THREE.MathUtils.damp(b.rig.rightLeg.rotation.x, 0, 8, dt);
      }
    }
  }

  private hasLineOfSight(fromPos: THREE.Vector3, toPos: THREE.Vector3): boolean {
    _v1.set(fromPos.x, fromPos.y + 1.5, fromPos.z);
    _v2.set(toPos.x, toPos.y + 1.35, toPos.z);
    _dir.subVectors(_v2, _v1);
    const dist = _dir.length();
    if (dist < 0.5) return true;
    _dir.divideScalar(dist);

    _raycaster.set(_v1, _dir);
    _raycaster.far = dist - 0.6;
    const hits = _raycaster.intersectObjects(this.shootableEnv, true);
    return hits.length === 0;
  }

  private fireBotWeapon(
    bot: BotEntity,
    targetPos: THREE.Vector3,
    targetBot: BotEntity | null,
    spread: number
  ): void {
    const spec = WEAPONS[bot.weapon];
    bot.muzzleFlashTimer = 0.06;
    bot.rig.muzzleFlash.material.rotation = Math.random() * Math.PI * 2;

    const distToPlayer = bot.pos.distanceTo(this.playerPos);
    this.sound.playGunshot(bot.weapon, distToPlayer);

    // Add gunfire blip to player's tactical radar
    this.radarBlips.push({
      x: bot.pos.x,
      z: bot.pos.z,
      type: 'enemy_fire',
      alpha: 1.0,
    });

    bot.rig.weaponMuzzle.getWorldPosition(_v1);
    _v2.set(targetPos.x, targetPos.y + 1.25, targetPos.z);
    _dir.subVectors(_v2, _v1).normalize();
    _dir.x += (Math.random() - 0.5) * spread;
    _dir.y += (Math.random() - 0.5) * spread * 0.7;
    _dir.z += (Math.random() - 0.5) * spread;
    _dir.normalize();

    const dist = _v1.distanceTo(_v2);
    _v3.copy(_v1).addScaledVector(_dir, Math.min(dist + 8, spec.range));
    this.spawnTracer(_v1, _v3, 0xffaa44);

    // Determine hit probability based on angular accuracy & distance
    const idealDir = _v2.clone().sub(_v1).normalize();
    const dot = _dir.dot(idealDir);
    const hitCone = Math.cos(Math.atan2(0.72, Math.max(4, dist)));

    if (dot >= hitCone) {
      if (targetBot) {
        const dmg = Math.round(spec.damage * 0.72);
        this.damageBot(targetBot, dmg, bot.name, spec.name, Math.random() < 0.16, false);
      } else {
        // Player hit (scaled fairly so firefights feel tense and tactical, never instant-delete)
        const playerDmg = Math.round(
          spec.damage * (this.settings.difficulty === 'veteran' ? 0.34 : 0.24)
        );
        this.damagePlayer(playerDmg, bot.pos, bot.name, spec.name);
      }
    }
  }

  private updateLootAndAirdrop(dt: number): void {
    // Periodic Air Supply Drop inside next safe zone
    if (!this.airdropActive) {
      this.airdropTimer -= dt;
      if (this.airdropTimer <= 0) {
        const pt = this.pickRandomPointInZone(Math.max(12, this.nextZoneRadius * 0.72));
        this.airdropPos.copy(pt);
        this.airdropActive = true;
        this.airdropTimer = 55;
        this.spawnLoot(pt.x, pt.z, 'airdrop');
        this.showStatusBanner('AIR SUPPLY DROP LANDED — FOLLOW THE RED SMOKE', 3.6);
      }
    }

    let nearestHint: string | null = null;
    for (let i = 0; i < this.loots.length; i++) {
      const l = this.loots[i];
      if (l.collected) continue;

      if (l.type !== 'airdrop') {
        l.bobPhase += dt * 2.4;
        l.mesh.rotation.y += dt * 0.75;
        l.mesh.position.y = l.pos.y + Math.sin(l.bobPhase) * 0.06 + 0.06;
      }

      const d = Math.hypot(l.pos.x - this.playerPos.x, l.pos.z - this.playerPos.z);
      const autoRadius = l.type === 'airdrop' ? 2.6 : 1.75;
      if (d < autoRadius) {
        this.collectLoot(l);
      } else if (d < 4.5 && !nearestHint) {
        const label =
          l.type === 'airdrop'
            ? 'Supply Drop Crate'
            : l.type === 'medkit'
              ? 'Medkit'
              : l.type === 'armor'
                ? 'Tactical Armor Vest'
                : 'Ammo Crate';
        nearestHint = `[F] Pick up ${label}`;
      }
    }
    this.pickupHint = nearestHint;
  }

  private updateVfx(dt: number): void {
    for (let i = 0; i < this.tracers.length; i++) {
      const t = this.tracers[i];
      if (!t.active) continue;
      t.life += dt;
      if (t.life >= t.maxLife) {
        t.active = false;
        t.mesh.visible = false;
      } else {
        (t.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t.life / t.maxLife;
      }
    }

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
      } else {
        p.vel.y -= p.gravity * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.rotation.x += p.spin * dt;
        p.mesh.rotation.z += p.spin * 0.7 * dt;
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - p.life / p.maxLife;
      }
    }
  }

  private getAliveCount(): number {
    const aliveBots = this.bots.reduce((acc, b) => acc + (b.alive ? 1 : 0), 0);
    return aliveBots + (this.health > 0 ? 1 : 0);
  }

  private emitHud(): void {
    const spec = WEAPONS[this.activeWeapon];
    const isCrouching = this.keys.has('KeyC') || this.keys.has('ControlLeft');
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const isSprinting =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) &&
      horizSpeed > 6.8 &&
      !isCrouching &&
      !this.isAds;

    // Compass heading: yaw=0 looks toward -Z (North = 0 deg), yaw=-PI/2 looks +X (East = 90 deg)
    const rawDeg = THREE.MathUtils.radToDeg(-this.playerYaw);
    const headingDeg = ((rawDeg % 360) + 360) % 360;

    const outsideZone =
      Math.hypot(this.playerPos.x - this.zoneCenter.x, this.playerPos.z - this.zoneCenter.y) >
      this.zoneRadius;

    const baseSpreadPx = this.isAds ? 5 : 14;
    const spreadPx = Math.round(
      (baseSpreadPx + horizSpeed * (this.isAds ? 0.6 : 2.1) + Math.abs(this.recoilPitch) * 260) *
        (isCrouching ? 0.72 : 1)
    );

    // Prune killfeed entries older than 6.5s
    const now = performance.now();
    this.killFeed = this.killFeed.filter((k) => now - k.timestamp < 6500);

    const snapshot: HudSnapshot = {
      phase: this.phase,
      pointerLocked: this.pointerLocked,
      health: Math.ceil(this.health),
      maxHealth: this.maxHealth,
      armor: Math.ceil(this.armor),
      maxArmor: this.maxArmor,
      medkits: this.medkits,
      healingProgress:
        this.healingTimer > 0 ? 1 - this.healingTimer / this.healDuration : 0,
      aliveCount: this.getAliveCount(),
      totalCombatants: TOTAL_BOTS + 1,
      kills: this.kills,
      damageDealt: this.damageDealt,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      headshots: this.headshots,
      survivalTime: this.survivalTime,
      placement: this.placement,
      activeWeapon: this.activeWeapon,
      weapons: {
        m416: { ...this.weapons.m416 },
        akm: { ...this.weapons.akm },
        ump45: { ...this.weapons.ump45 },
        kar98k: { ...this.weapons.kar98k },
      },
      reloading: this.reloading,
      reloadProgress: this.reloading ? 1 - this.reloadTimer / spec.reloadTime : 0,
      isAds: this.isAds && this.adsBlend > 0.35,
      isCrouching,
      isSprinting,
      crosshairSpread: spreadPx,
      headingDeg,
      playerX: this.playerPos.x,
      playerZ: this.playerPos.z,
      zonePhase: this.zonePhaseIndex + 1,
      zoneRadius: this.zoneRadius,
      zoneCenterX: this.zoneCenter.x,
      zoneCenterZ: this.zoneCenter.y,
      nextZoneRadius: this.nextZoneRadius,
      nextZoneCenterX: this.nextZoneCenter.x,
      nextZoneCenterZ: this.nextZoneCenter.y,
      zoneTimer: Math.max(0, Math.ceil(this.zoneTimer)),
      zoneShrinking: this.zoneShrinking,
      outsideZone,
      hitMarkerType: this.hitMarkerType,
      hitMarkerSeq: this.hitMarkerSeq,
      damageFlash: this.damageFlash,
      damageDirectionDeg: this.damageDirectionDeg,
      killFeed: [...this.killFeed],
      pickupHint: this.pickupHint,
      statusBanner: this.statusBanner,
      radarBlips: this.radarBlips.map((r) => ({ ...r })),
      airdropActive: this.airdropActive,
      airdropX: this.airdropPos.x,
      airdropZ: this.airdropPos.z,
    };

    this.onHudUpdate(snapshot);
  }

  public dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });

    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
