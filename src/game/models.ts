import * as THREE from 'three';
import { WeaponId } from './types';
import { ProceduralTextureSet } from './textures';

export interface ViewModelRig {
  root: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlashSprite: THREE.Sprite;
  muzzleLight: THREE.PointLight;
  ejectionPoint: THREE.Object3D;
  models: Record<WeaponId, THREE.Group>;
}

export interface CombatantRig {
  root: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  upperBody: THREE.Group;
  weaponMuzzle: THREE.Object3D;
  muzzleFlash: THREE.Sprite;
  hitMeshes: THREE.Mesh[];
  materialsToFlash: THREE.MeshStandardMaterial[];
}

function makeGunMaterials(textures: ProceduralTextureSet) {
  return {
    gunmetal: new THREE.MeshStandardMaterial({
      color: 0x24282e,
      roughness: 0.34,
      metalness: 0.85,
    }),
    darkSteel: new THREE.MeshStandardMaterial({
      color: 0x16191d,
      roughness: 0.28,
      metalness: 0.92,
    }),
    polymer: new THREE.MeshStandardMaterial({
      color: 0x2c3034,
      roughness: 0.78,
      metalness: 0.08,
    }),
    tanPolymer: new THREE.MeshStandardMaterial({
      color: 0x8d7b5c,
      roughness: 0.74,
      metalness: 0.08,
    }),
    wood: new THREE.MeshStandardMaterial({
      map: textures.woodAlbedo,
      roughness: 0.65,
      metalness: 0.06,
    }),
    opticGlass: new THREE.MeshStandardMaterial({
      color: 0x1a3a4a,
      roughness: 0.1,
      metalness: 0.8,
      transparent: true,
      opacity: 0.55,
    }),
    redDot: new THREE.MeshBasicMaterial({
      color: 0xff3b30,
    }),
  };
}

function buildM416(mats: ReturnType<typeof makeGunMaterials>): THREE.Group {
  const g = new THREE.Group();

  // Upper & lower receiver
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.095, 0.34), mats.gunmetal);
  receiver.position.set(0, 0, -0.02);
  g.add(receiver);

  // Picatinny top rail
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.016, 0.58), mats.darkSteel);
  rail.position.set(0, 0.054, -0.14);
  g.add(rail);

  // Quad-rail handguard (tan tactical accent)
  const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.074, 0.3), mats.tanPolymer);
  handguard.position.set(0, 0.008, -0.34);
  g.add(handguard);

  // Barrel & muzzle compensator
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.014, 0.24, 12), mats.darkSteel);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.012, -0.58);
  g.add(barrel);

  const comp = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.016, 0.065, 10), mats.gunmetal);
  comp.rotation.x = Math.PI / 2;
  comp.position.set(0, 0.012, -0.71);
  g.add(comp);

  // Magazine
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.19, 0.082), mats.polymer);
  mag.position.set(0, -0.125, -0.09);
  mag.rotation.x = 0.16;
  g.add(mag);

  // Pistol grip
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.13, 0.058), mats.polymer);
  grip.position.set(0, -0.095, 0.085);
  grip.rotation.x = -0.32;
  g.add(grip);

  // Telescopic buttstock
  const bufferTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 10), mats.darkSteel);
  bufferTube.rotation.x = Math.PI / 2;
  bufferTube.position.set(0, 0.012, 0.24);
  g.add(bufferTube);

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.11, 0.16), mats.tanPolymer);
  stock.position.set(0, -0.015, 0.32);
  g.add(stock);

  // Holographic Red Dot Optic (housing + glowing dot)
  const opticBase = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.018, 0.09), mats.darkSteel);
  opticBase.position.set(0, 0.07, -0.04);
  g.add(opticBase);

  const opticLeft = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.046, 0.076), mats.gunmetal);
  opticLeft.position.set(-0.022, 0.102, -0.04);
  g.add(opticLeft);

  const opticRight = opticLeft.clone();
  opticRight.position.x = 0.022;
  g.add(opticRight);

  const opticTop = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.008, 0.076), mats.gunmetal);
  opticTop.position.set(0, 0.124, -0.04);
  g.add(opticTop);

  const opticLens = new THREE.Mesh(new THREE.PlaneGeometry(0.036, 0.036), mats.opticGlass);
  opticLens.position.set(0, 0.102, -0.04);
  g.add(opticLens);

  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0026, 8, 8), mats.redDot);
  dot.position.set(0, 0.102, -0.038);
  g.add(dot);

  return g;
}

function buildAKM(mats: ReturnType<typeof makeGunMaterials>): THREE.Group {
  const g = new THREE.Group();

  // Stamped steel receiver
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.092, 0.36), mats.darkSteel);
  receiver.position.set(0, 0, -0.02);
  g.add(receiver);

  // Dust cover rib
  const dustCover = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.031, 0.32, 10), mats.gunmetal);
  dustCover.rotation.x = Math.PI / 2;
  dustCover.position.set(0, 0.046, -0.01);
  g.add(dustCover);

  // Wooden handguard (upper & lower)
  const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.076, 0.25), mats.wood);
  handguard.position.set(0, 0.006, -0.32);
  g.add(handguard);

  // Gas tube + barrel + slant muzzle brake
  const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 10), mats.gunmetal);
  gasTube.rotation.x = Math.PI / 2;
  gasTube.position.set(0, 0.042, -0.36);
  g.add(gasTube);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.015, 0.3, 12), mats.darkSteel);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.008, -0.57);
  g.add(barrel);

  // Front sight post
  const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.055, 0.026), mats.darkSteel);
  frontSight.position.set(0, 0.042, -0.66);
  g.add(frontSight);

  // Iconic curved banana magazine (2-segment curve)
  const magTop = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.13, 0.08), mats.gunmetal);
  magTop.position.set(0, -0.1, -0.12);
  magTop.rotation.x = 0.22;
  g.add(magTop);

  const magBot = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.12, 0.078), mats.gunmetal);
  magBot.position.set(0, -0.195, -0.16);
  magBot.rotation.x = 0.48;
  g.add(magBot);

  // Wooden grip & buttstock
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.125, 0.056), mats.wood);
  grip.position.set(0, -0.095, 0.09);
  grip.rotation.x = -0.3;
  g.add(grip);

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.11, 0.26), mats.wood);
  stock.position.set(0, -0.028, 0.28);
  stock.rotation.x = -0.1;
  g.add(stock);

  // Reflex sight
  const sightPost = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.042, 0.052), mats.darkSteel);
  sightPost.position.set(0, 0.088, -0.04);
  g.add(sightPost);

  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0028, 8, 8), mats.redDot);
  dot.position.set(0, 0.096, -0.036);
  g.add(dot);

  return g;
}

function buildUMP45(mats: ReturnType<typeof makeGunMaterials>): THREE.Group {
  const g = new THREE.Group();

  // Compact polymer receiver
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.105, 0.38), mats.polymer);
  receiver.position.set(0, 0.005, -0.08);
  g.add(receiver);

  // Top rail
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.015, 0.36), mats.darkSteel);
  rail.position.set(0, 0.064, -0.09);
  g.add(rail);

  // Suppressor-style tactical barrel shroud
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 12), mats.darkSteel);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.01, -0.37);
  g.add(barrel);

  // Straight .45 ACP stick magazine
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.22, 0.052), mats.darkSteel);
  mag.position.set(0, -0.145, -0.1);
  mag.rotation.x = 0.06;
  g.add(mag);

  // Vertical foregrip
  const foregrip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.016, 0.11, 10), mats.polymer);
  foregrip.position.set(0, -0.09, -0.22);
  g.add(foregrip);

  // Pistol grip & folding skeleton stock
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.125, 0.056), mats.polymer);
  grip.position.set(0, -0.095, 0.06);
  grip.rotation.x = -0.28;
  g.add(grip);

  const stockTop = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.024, 0.22), mats.polymer);
  stockTop.position.set(0, 0.026, 0.21);
  g.add(stockTop);

  const stockPad = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.11, 0.032), mats.polymer);
  stockPad.position.set(0, -0.018, 0.31);
  g.add(stockPad);

  // Compact micro red-dot
  const dotHood = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.055, 14, 1, true), mats.gunmetal);
  dotHood.rotation.x = Math.PI / 2;
  dotHood.position.set(0, 0.095, -0.04);
  g.add(dotHood);

  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0028, 8, 8), mats.redDot);
  dot.position.set(0, 0.095, -0.038);
  g.add(dot);

  return g;
}

function buildKar98k(mats: ReturnType<typeof makeGunMaterials>): THREE.Group {
  const g = new THREE.Group();

  // Full-length walnut stock
  const stockBody = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.078, 0.72), mats.wood);
  stockBody.position.set(0, -0.018, -0.14);
  g.add(stockBody);

  const buttStock = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.115, 0.28), mats.wood);
  buttStock.position.set(0, -0.042, 0.32);
  buttStock.rotation.x = -0.12;
  g.add(buttStock);

  // Steel bolt action receiver & long fluted barrel
  const receiver = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.26, 12), mats.darkSteel);
  receiver.rotation.x = Math.PI / 2;
  receiver.position.set(0, 0.028, -0.04);
  g.add(receiver);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.017, 0.62, 12), mats.darkSteel);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.026, -0.46);
  g.add(barrel);

  // Bolt handle on right side
  const boltStem = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.06, 8), mats.gunmetal);
  boltStem.rotation.z = Math.PI / 2;
  boltStem.position.set(0.045, 0.026, 0.01);
  g.add(boltStem);

  const boltKnob = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 10), mats.gunmetal);
  boltKnob.position.set(0.075, 0.018, 0.01);
  g.add(boltKnob);

  // 4x Tactical Sniper Scope (tube + objective bell + ocular bell + rings)
  const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.32, 14), mats.darkSteel);
  scopeTube.rotation.x = Math.PI / 2;
  scopeTube.position.set(0, 0.095, -0.09);
  g.add(scopeTube);

  const scopeFront = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.022, 0.09, 14), mats.gunmetal);
  scopeFront.rotation.x = Math.PI / 2;
  scopeFront.position.set(0, 0.095, -0.27);
  g.add(scopeFront);

  const scopeRear = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.08, 14), mats.gunmetal);
  scopeRear.rotation.x = Math.PI / 2;
  scopeRear.position.set(0, 0.095, 0.09);
  g.add(scopeRear);

  const ring1 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.055, 0.022), mats.gunmetal);
  ring1.position.set(0, 0.062, -0.02);
  g.add(ring1);

  const ring2 = ring1.clone();
  ring2.position.z = -0.18;
  g.add(ring2);

  return g;
}

export function createViewModelRig(textures: ProceduralTextureSet): ViewModelRig {
  const root = new THREE.Group();
  const mats = makeGunMaterials(textures);

  const models: Record<WeaponId, THREE.Group> = {
    m416: buildM416(mats),
    akm: buildAKM(mats),
    ump45: buildUMP45(mats),
    kar98k: buildKar98k(mats),
  };

  Object.values(models).forEach((m) => {
    m.visible = false;
    root.add(m);
  });
  models.m416.visible = true;

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.02, -0.76);
  root.add(muzzlePoint);

  const flashMat = new THREE.SpriteMaterial({
    map: textures.muzzleFlash,
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const muzzleFlashSprite = new THREE.Sprite(flashMat);
  muzzleFlashSprite.scale.set(0.32, 0.32, 1);
  muzzlePoint.add(muzzleFlashSprite);

  const muzzleLight = new THREE.PointLight(0xffaa44, 0, 7, 2);
  muzzlePoint.add(muzzleLight);

  const ejectionPoint = new THREE.Object3D();
  ejectionPoint.position.set(0.05, 0.02, -0.04);
  root.add(ejectionPoint);

  return {
    root,
    muzzlePoint,
    muzzleFlashSprite,
    muzzleLight,
    ejectionPoint,
    models,
  };
}

export function createCombatantMesh(
  botId: number,
  textures: ProceduralTextureSet,
  tintHex: number
): CombatantRig {
  const root = new THREE.Group();
  const hitMeshes: THREE.Mesh[] = [];
  const materialsToFlash: THREE.MeshStandardMaterial[] = [];

  const uniformMat = new THREE.MeshStandardMaterial({
    map: textures.camoAlbedo,
    color: tintHex,
    roughness: 0.84,
    metalness: 0.05,
  });
  const vestMat = new THREE.MeshStandardMaterial({
    color: 0x2a2f2a,
    roughness: 0.72,
    metalness: 0.14,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: 0x262c32,
    roughness: 0.42,
    metalness: 0.58,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x161a1f,
    roughness: 0.2,
    metalness: 0.85,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x1f1c19,
    roughness: 0.88,
    metalness: 0.08,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xc99c7c,
    roughness: 0.76,
    metalness: 0.02,
  });
  const rifleMat = new THREE.MeshStandardMaterial({
    color: 0x1b1e23,
    roughness: 0.36,
    metalness: 0.82,
  });

  materialsToFlash.push(uniformMat, vestMat, helmetMat);

  // Soft contact shadow disc at ground pivot (Y = 0.03 to avoid Z-fighting)
  const shadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 1.15),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.48,
    })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.03;
  root.add(shadowMesh);

  // Left & Right articulated legs (pivoted at hip Y = 0.86)
  const buildLeg = (xOffset: number): THREE.Group => {
    const legGroup = new THREE.Group();
    legGroup.position.set(xOffset, 0.86, 0);

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.48, 0.22), uniformMat);
    thigh.position.y = -0.24;
    thigh.castShadow = true;
    thigh.userData = { botId, zone: 'body' };
    legGroup.add(thigh);
    hitMeshes.push(thigh);

    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.34, 0.19), uniformMat);
    shin.position.y = -0.62;
    shin.castShadow = true;
    shin.userData = { botId, zone: 'body' };
    legGroup.add(shin);
    hitMeshes.push(shin);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.28), bootMat);
    boot.position.set(0, -0.79, 0.04);
    boot.castShadow = true;
    legGroup.add(boot);

    return legGroup;
  };

  const leftLeg = buildLeg(-0.14);
  const rightLeg = buildLeg(0.14);
  root.add(leftLeg, rightLeg);

  // Upper Body Group (Torso + Plate Carrier + Backpack + Arms + Rifle + Head/Helmet)
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.86, 0);
  root.add(upperBody);

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.28), uniformMat);
  torso.position.y = 0.31;
  torso.castShadow = true;
  torso.receiveShadow = true;
  torso.userData = { botId, zone: 'body' };
  upperBody.add(torso);
  hitMeshes.push(torso);

  // Armored Plate Carrier Vest
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.44, 0.34), vestMat);
  vest.position.y = 0.34;
  vest.castShadow = true;
  vest.userData = { botId, zone: 'body' };
  upperBody.add(vest);
  hitMeshes.push(vest);

  // Tactical Backpack
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.18), vestMat);
  pack.position.set(0, 0.34, -0.24);
  pack.castShadow = true;
  pack.userData = { botId, zone: 'body' };
  upperBody.add(pack);
  hitMeshes.push(pack);

  // Shoulders & Arms angled forward holding rifle
  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.46, 0.16), uniformMat);
  rightArm.position.set(0.32, 0.34, 0.14);
  rightArm.rotation.x = -1.15;
  rightArm.castShadow = true;
  rightArm.userData = { botId, zone: 'body' };
  upperBody.add(rightArm);
  hitMeshes.push(rightArm);

  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.46, 0.16), uniformMat);
  leftArm.position.set(-0.22, 0.32, 0.24);
  leftArm.rotation.x = -1.25;
  leftArm.rotation.z = -0.35;
  leftArm.castShadow = true;
  leftArm.userData = { botId, zone: 'body' };
  upperBody.add(leftArm);
  hitMeshes.push(leftArm);

  // Composite Rifle held by AI
  const rifleBody = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.72), rifleMat);
  rifleBody.position.set(0.16, 0.32, 0.44);
  rifleBody.castShadow = true;
  upperBody.add(rifleBody);

  const rifleMag = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.18, 0.07), rifleMat);
  rifleMag.position.set(0.16, 0.22, 0.46);
  rifleMag.rotation.x = 0.2;
  upperBody.add(rifleMag);

  const weaponMuzzle = new THREE.Object3D();
  weaponMuzzle.position.set(0.16, 0.34, 0.85);
  upperBody.add(weaponMuzzle);

  const flashMat = new THREE.SpriteMaterial({
    map: textures.muzzleFlash,
    color: 0xffcc66,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const muzzleFlash = new THREE.Sprite(flashMat);
  muzzleFlash.scale.set(0.55, 0.55, 1);
  weaponMuzzle.add(muzzleFlash);

  // Head + Iconic Spetsnaz Level 3 Helmet
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.24), skinMat);
  head.position.set(0, 0.76, 0.01);
  head.castShadow = true;
  head.userData = { botId, zone: 'head' };
  upperBody.add(head);
  hitMeshes.push(head);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.195, 14, 12), helmetMat);
  helmet.position.set(0, 0.82, 0);
  helmet.scale.set(1.02, 0.94, 1.08);
  helmet.castShadow = true;
  helmet.userData = { botId, zone: 'head' };
  upperBody.add(helmet);
  hitMeshes.push(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.11, 0.08), visorMat);
  visor.position.set(0, 0.78, 0.155);
  visor.userData = { botId, zone: 'head' };
  upperBody.add(visor);
  hitMeshes.push(visor);

  return {
    root,
    leftLeg,
    rightLeg,
    upperBody,
    weaponMuzzle,
    muzzleFlash,
    hitMeshes,
    materialsToFlash,
  };
}

export function createLootCrateMesh(
  type: 'ammo' | 'medkit' | 'armor' | 'airdrop',
  textures: ProceduralTextureSet
): THREE.Group {
  const g = new THREE.Group();

  if (type === 'airdrop') {
    // Iconic Red & Blue PUBG-style Air Supply Crate
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 1.35, 1.5),
      new THREE.MeshStandardMaterial({ color: 0xb52b27, roughness: 0.55, metalness: 0.2 })
    );
    body.position.y = 0.675;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const tarp = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 0.36, 1.56),
      new THREE.MeshStandardMaterial({ color: 0x214a8a, roughness: 0.72, metalness: 0.1 })
    );
    tarp.position.y = 1.24;
    tarp.castShadow = true;
    g.add(tarp);

    const strapMat = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.75, metalness: 0.2 });
    const strap1 = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 0.14), strapMat);
    strap1.position.y = 0.7;
    g.add(strap1);

    const strap2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.4, 1.6), strapMat);
    strap2.position.y = 0.7;
    g.add(strap2);

    // Tall translucent red smoke column beacon for long-range visibility
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.22, 42, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xe63946,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beacon.position.y = 22;
    g.add(beacon);

    return g;
  }

  if (type === 'medkit') {
    const caseMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.26, 0.42),
      new THREE.MeshStandardMaterial({ color: 0xe6ecee, roughness: 0.45, metalness: 0.12 })
    );
    caseMesh.position.y = 0.13;
    caseMesh.castShadow = true;
    g.add(caseMesh);

    const crossMat = new THREE.MeshStandardMaterial({
      color: 0xd93838,
      roughness: 0.35,
      emissive: 0x4a0b0b,
      emissiveIntensity: 0.4,
    });
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.07), crossMat);
    crossH.position.y = 0.265;
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.24), crossMat);
    crossV.position.y = 0.265;
    g.add(crossH, crossV);

    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.05, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x262a2e, roughness: 0.6 })
    );
    handle.position.set(0, 0.14, 0.23);
    g.add(handle);
    return g;
  }

  if (type === 'armor') {
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.32, 0.42),
      new THREE.MeshStandardMaterial({ color: 0x2d4a66, roughness: 0.42, metalness: 0.45 })
    );
    plate.position.y = 0.16;
    plate.castShadow = true;
    g.add(plate);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.08, 0.46),
      new THREE.MeshStandardMaterial({ color: 0x4da3ff, roughness: 0.3, metalness: 0.5, emissive: 0x0f2d4d })
    );
    trim.position.y = 0.22;
    g.add(trim);
    return g;
  }

  // Military Ammo Crate
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.66, 0.36, 0.44),
    new THREE.MeshStandardMaterial({ map: textures.crateAlbedo, roughness: 0.72, metalness: 0.12 })
  );
  box.position.y = 0.18;
  box.castShadow = true;
  g.add(box);

  const latchMat = new THREE.MeshStandardMaterial({ color: 0xd4a843, roughness: 0.35, metalness: 0.75 });
  const latchL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.04), latchMat);
  latchL.position.set(-0.18, 0.22, 0.23);
  const latchR = latchL.clone();
  latchR.position.x = 0.18;
  g.add(latchL, latchR);

  return g;
}
