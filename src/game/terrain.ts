import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';

export interface ColliderAABB {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface MapStructureMarker {
  x: number;
  z: number;
  w: number;
  d: number;
  rotY: number;
  kind: 'hangar' | 'container' | 'tower' | 'truck';
}

export interface WorldBuildResult {
  worldGroup: THREE.Group;
  colliders: ColliderAABB[];
  shootableEnv: THREE.Object3D[];
  structures: MapStructureMarker[];
  spawnPoints: THREE.Vector3[];
  lootSpots: THREE.Vector3[];
  cargoPlane: THREE.Group;
  playableRadius: number;
}

export const PLAYABLE_RADIUS = 152;
const TERRAIN_SIZE = 460;

// Deterministic continuous heightfield for Erangel-inspired valley with flat outpost compounds and natural perimeter ridges
export function groundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);

  // Keep central military compound & road crossroads relatively flat for clean building grounding
  const centerFlat = THREE.MathUtils.smoothstep(dist, 24, 58);

  // Rolling hills
  const h1 = Math.sin(x * 0.022) * Math.cos(z * 0.024) * 4.4;
  const h2 = Math.sin(x * 0.052 + 1.4) * Math.sin(z * 0.048 - 0.8) * 1.85;
  const h3 = Math.cos((x + z) * 0.015) * 2.2;

  let h = (h1 + h2 + h3) * centerFlat;

  // Flatten around 4 outlying tactical compounds
  const compounds: [number, number][] = [
    [-72, -62],
    [76, -58],
    [-68, 72],
    [74, 68],
  ];
  for (const [cx, cz] of compounds) {
    const cd = Math.hypot(x - cx, z - cz);
    if (cd < 26) {
      const f = THREE.MathUtils.smoothstep(cd, 14, 26);
      h *= f;
    }
  }

  // Natural perimeter cliff ridge beyond playable radius
  if (dist > PLAYABLE_RADIUS - 4) {
    const ridgeT = THREE.MathUtils.clamp((dist - (PLAYABLE_RADIUS - 4)) / 56, 0, 1);
    const crag =
      Math.sin(Math.atan2(z, x) * 11) * 3.8 +
      Math.cos(Math.atan2(z, x) * 19 + 0.7) * 2.1;
    h += ridgeT * ridgeT * 28 + ridgeT * crag;
  }

  return h;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function addBoxCollider(
  colliders: ColliderAABB[],
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number
) {
  colliders.push({
    minX: cx - w * 0.5,
    maxX: cx + w * 0.5,
    minY: cy - h * 0.5,
    maxY: cy + h * 0.5,
    minZ: cz - d * 0.5,
    maxZ: cz + d * 0.5,
  });
}

export function buildBattlefieldWorld(textures: ProceduralTextureSet): WorldBuildResult {
  const worldGroup = new THREE.Group();
  const colliders: ColliderAABB[] = [];
  const shootableEnv: THREE.Object3D[] = [];
  const structures: MapStructureMarker[] = [];
  const rand = seededRandom(48271);

  // 1. Sky Dome with Atmospheric Gradient & Sun Halo
  const skyGeo = new THREE.SphereGeometry(360, 28, 18);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x3a6ea5) },
      midColor: { value: new THREE.Color(0x88b3d8) },
      horizonColor: { value: new THREE.Color(0xd2dfea) },
      sunDir: { value: new THREE.Vector3(0.58, 0.46, -0.66).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
        col = mix(col, topColor, smoothstep(0.25, 0.85, h));
        float sunAmt = max(dot(dir, sunDir), 0.0);
        col += vec3(1.0, 0.92, 0.74) * pow(sunAmt, 24.0) * 0.45;
        col += vec3(1.0, 0.98, 0.9) * pow(sunAmt, 360.0) * 0.95;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  worldGroup.add(skyDome);

  // 2. Sculpted Vertex-Colored Terrain
  const segs = 120;
  const terrainGeo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cGrass = new THREE.Color(0x8fa16c);
  const cDry = new THREE.Color(0xb8a678);
  const cRoad = new THREE.Color(0x8f8879);
  const cRock = new THREE.Color(0x6c7072);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = groundHeightAt(x, z);
    posAttr.setY(i, y);

    const dist = Math.hypot(x, z);
    const onRoadX = Math.abs(z) < 5.5 && Math.abs(x) < 138;
    const onRoadZ = Math.abs(x) < 5.5 && Math.abs(z) < 138;

    tmpColor.copy(cGrass);
    const dryBlend = THREE.MathUtils.clamp((y + 1.5) / 7.5, 0, 1);
    tmpColor.lerp(cDry, dryBlend * 0.48);

    if (onRoadX || onRoadZ) {
      tmpColor.lerp(cRoad, 0.78);
    }
    if (dist > PLAYABLE_RADIUS - 2) {
      const rockBlend = THREE.MathUtils.clamp((dist - (PLAYABLE_RADIUS - 2)) / 22, 0, 1);
      tmpColor.lerp(cRock, rockBlend * 0.85);
    }
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.terrainAlbedo,
    bumpMap: textures.terrainBump,
    bumpScale: 0.14,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  worldGroup.add(terrainMesh);
  shootableEnv.push(terrainMesh);

  // Shared Architectural PBR Materials
  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.concreteAlbedo,
    bumpMap: textures.concreteBump,
    bumpScale: 0.08,
    roughness: 0.84,
    metalness: 0.06,
  });
  const darkConcreteMat = new THREE.MeshStandardMaterial({
    map: textures.concreteAlbedo,
    color: 0x676d6b,
    roughness: 0.88,
    metalness: 0.08,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x3b424a,
    roughness: 0.42,
    metalness: 0.78,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.corrugatedAlbedo,
    bumpMap: textures.corrugatedBump,
    bumpScale: 0.09,
    color: 0x5c666e,
    roughness: 0.52,
    metalness: 0.56,
  });
  const sandbagMat = new THREE.MeshStandardMaterial({
    map: textures.sandbagAlbedo,
    roughness: 0.92,
    metalness: 0.02,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.woodAlbedo,
    roughness: 0.78,
    metalness: 0.04,
  });

  const containerColors = [0x4c6042, 0x8c3c32, 0x314e6b, 0x9b7a3c];
  const containerMats = containerColors.map(
    (hex) =>
      new THREE.MeshStandardMaterial({
        map: textures.corrugatedAlbedo,
        bumpMap: textures.corrugatedBump,
        bumpScale: 0.1,
        color: hex,
        roughness: 0.58,
        metalness: 0.46,
      })
  );

  // 3. Composite Military Hangars (walk-through bay doors, steel trusses, concrete floor slab)
  const buildHangar = (x: number, z: number, rotate90 = false) => {
    const baseY = groundHeightAt(x, z);
    const group = new THREE.Group();
    group.position.set(x, baseY, z);
    if (rotate90) group.rotation.y = Math.PI / 2;

    const W = 13;
    const D = 18;
    const H = 6.2;

    // Concrete slab foundation (sunk slightly so edges never float on slopes)
    const slab = new THREE.Mesh(new THREE.BoxGeometry(W + 0.8, 0.7, D + 0.8), darkConcreteMat);
    slab.position.y = -0.22;
    slab.receiveShadow = true;
    group.add(slab);

    // Left & right structural walls
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.65, H, D), concreteMat);
    leftWall.position.set(-W * 0.5, H * 0.5, 0);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    group.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.65, H, D), concreteMat);
    rightWall.position.set(W * 0.5, H * 0.5, 0);
    rightWall.castShadow = true;
    rightWall.receiveShadow = true;
    group.add(rightWall);

    // Front & back header lintels + side framing leaving a wide 6.6m walk-through door
    const sideWingW = 3.2;
    for (const zSign of [-1, 1]) {
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(sideWingW, H, 0.65), concreteMat);
      wingL.position.set(-W * 0.5 + sideWingW * 0.5, H * 0.5, zSign * (D * 0.5));
      wingL.castShadow = true;
      wingL.receiveShadow = true;
      group.add(wingL);

      const wingR = wingL.clone();
      wingR.position.x = W * 0.5 - sideWingW * 0.5;
      group.add(wingR);

      const lintel = new THREE.Mesh(new THREE.BoxGeometry(W, 1.5, 0.72), steelMat);
      lintel.position.set(0, H - 0.75, zSign * (D * 0.5));
      lintel.castShadow = true;
      group.add(lintel);
    }

    // Pitched corrugated steel roof panels (2 sloped halves + ridge beam)
    const slopeW = W * 0.56;
    const roofL = new THREE.Mesh(new THREE.BoxGeometry(slopeW, 0.25, D + 1.2), roofMat);
    roofL.position.set(-W * 0.255, H + 0.78, 0);
    roofL.rotation.z = 0.22;
    roofL.castShadow = true;
    roofL.receiveShadow = true;
    group.add(roofL);

    const roofR = new THREE.Mesh(new THREE.BoxGeometry(slopeW, 0.25, D + 1.2), roofMat);
    roofR.position.set(W * 0.255, H + 0.78, 0);
    roofR.rotation.z = -0.22;
    roofR.castShadow = true;
    roofR.receiveShadow = true;
    group.add(roofR);

    // Interior Steel I-Beam Pillars (detail)
    for (let pz = -6; pz <= 6; pz += 6) {
      const colL = new THREE.Mesh(new THREE.BoxGeometry(0.42, H, 0.42), steelMat);
      colL.position.set(-W * 0.5 + 0.45, H * 0.5, pz);
      group.add(colL);
      const colR = colL.clone();
      colR.position.x = W * 0.5 - 0.45;
      group.add(colR);
    }

    worldGroup.add(group);
    shootableEnv.push(group);

    // Register solid wall AABBs (respecting rotation)
    const wallH = H + 1.5;
    if (!rotate90) {
      addBoxCollider(colliders, x - W * 0.5, baseY + wallH * 0.5, z, 0.9, wallH, D);
      addBoxCollider(colliders, x + W * 0.5, baseY + wallH * 0.5, z, 0.9, wallH, D);
      for (const zSign of [-1, 1]) {
        addBoxCollider(
          colliders,
          x - W * 0.5 + sideWingW * 0.5,
          baseY + wallH * 0.5,
          z + zSign * D * 0.5,
          sideWingW,
          wallH,
          0.9
        );
        addBoxCollider(
          colliders,
          x + W * 0.5 - sideWingW * 0.5,
          baseY + wallH * 0.5,
          z + zSign * D * 0.5,
          sideWingW,
          wallH,
          0.9
        );
      }
      structures.push({ x, z, w: W, d: D, rotY: 0, kind: 'hangar' });
    } else {
      addBoxCollider(colliders, x, baseY + wallH * 0.5, z - W * 0.5, D, wallH, 0.9);
      addBoxCollider(colliders, x, baseY + wallH * 0.5, z + W * 0.5, D, wallH, 0.9);
      for (const xSign of [-1, 1]) {
        addBoxCollider(
          colliders,
          x + xSign * D * 0.5,
          baseY + wallH * 0.5,
          z - W * 0.5 + sideWingW * 0.5,
          0.9,
          wallH,
          sideWingW
        );
        addBoxCollider(
          colliders,
          x + xSign * D * 0.5,
          baseY + wallH * 0.5,
          z + W * 0.5 - sideWingW * 0.5,
          0.9,
          wallH,
          sideWingW
        );
      }
      structures.push({ x, z, w: D, d: W, rotY: 0, kind: 'hangar' });
    }
  };

  // Place 5 Strategic Hangars across the valley
  buildHangar(-18, -16, false);
  buildHangar(20, 18, true);
  buildHangar(-72, -62, false);
  buildHangar(76, -58, true);
  buildHangar(-68, 72, true);

  // 4. Composite Guard Watchtowers (6-part elevated military landmarks)
  const buildWatchtower = (x: number, z: number) => {
    const baseY = groundHeightAt(x, z);
    const g = new THREE.Group();
    g.position.set(x, baseY, z);

    const legOffset = 1.8;
    const legH = 7.4;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, legH, 0.45), concreteMat);
        pillar.position.set(sx * legOffset, legH * 0.5 - 0.3, sz * legOffset);
        pillar.castShadow = true;
        pillar.receiveShadow = true;
        g.add(pillar);
      }
    }

    // Elevated deck + railing bunker walls + canopy roof
    const deck = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.4, 4.6), darkConcreteMat);
    deck.position.y = legH - 0.2;
    deck.castShadow = true;
    deck.receiveShadow = true;
    g.add(deck);

    const parapetH = 1.25;
    for (const s of [-1, 1]) {
      const pZ = new THREE.Mesh(new THREE.BoxGeometry(4.5, parapetH, 0.25), concreteMat);
      pZ.position.set(0, legH + parapetH * 0.5, s * 2.15);
      pZ.castShadow = true;
      g.add(pZ);

      const pX = new THREE.Mesh(new THREE.BoxGeometry(0.25, parapetH, 4.5), concreteMat);
      pX.position.set(s * 2.15, legH + parapetH * 0.5, 0);
      pX.castShadow = true;
      g.add(pX);
    }

    // Canopy posts & corrugated roof
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.5, 0.18), steelMat);
        post.position.set(sx * 2.05, legH + 1.8, sz * 2.05);
        g.add(post);
      }
    }
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.22, 5.1), roofMat);
    canopy.position.y = legH + 3.1;
    canopy.castShadow = true;
    g.add(canopy);

    worldGroup.add(g);
    shootableEnv.push(g);
    addBoxCollider(colliders, x, baseY + legH * 0.5, z, 4.1, legH + 3, 4.1);
    structures.push({ x, z, w: 4.6, d: 4.6, rotY: 0, kind: 'tower' });
  };

  buildWatchtower(18, -22);
  buildWatchtower(-24, 24);
  buildWatchtower(74, 68);
  buildWatchtower(-58, -50);
  buildWatchtower(66, -46);

  // 5. Corrugated Shipping Containers (Composite with corner castings & ribs)
  const buildContainer = (x: number, z: number, axisX: boolean, colorIdx: number, stacked = false) => {
    const baseY = groundHeightAt(x, z);
    const L = 7.4;
    const W = 2.8;
    const H = 2.95;

    const addSingle = (yOff: number, cIdx: number) => {
      const g = new THREE.Group();
      g.position.set(x, baseY + yOff, z);
      if (!axisX) g.rotation.y = Math.PI / 2;

      const hull = new THREE.Mesh(new THREE.BoxGeometry(L, H, W), containerMats[cIdx % containerMats.length]);
      hull.position.y = H * 0.5 - 0.15;
      hull.castShadow = true;
      hull.receiveShadow = true;
      g.add(hull);

      // Steel edge frame bars
      const frameTop = new THREE.Mesh(new THREE.BoxGeometry(L + 0.1, 0.16, W + 0.1), steelMat);
      frameTop.position.y = H - 0.18;
      g.add(frameTop);

      const frameBot = new THREE.Mesh(new THREE.BoxGeometry(L + 0.1, 0.18, W + 0.1), steelMat);
      frameBot.position.y = 0.05;
      g.add(frameBot);

      // Door locking bars on front end
      for (const zOff of [-0.5, 0.5]) {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, H - 0.3, 6), steelMat);
        bar.position.set(L * 0.5 + 0.04, H * 0.5 - 0.1, zOff);
        g.add(bar);
      }

      worldGroup.add(g);
      shootableEnv.push(g);
    };

    addSingle(0, colorIdx);
    const totalH = stacked ? H * 2 : H;
    if (stacked) {
      addSingle(H - 0.05, colorIdx + 1);
    }

    const bx = axisX ? L : W;
    const bz = axisX ? W : L;
    addBoxCollider(colliders, x, baseY + totalH * 0.5, z, bx, totalH, bz);
    structures.push({ x, z, w: bx, d: bz, rotY: 0, kind: 'container' });
  };

  const containerLayout: [number, number, boolean, number, boolean][] = [
    [-4, -28, true, 0, false],
    [6, -33, true, 1, true],
    [-34, -4, false, 2, false],
    [-38, 8, false, 3, true],
    [32, -10, false, 0, false],
    [36, 4, false, 1, false],
    [-8, 34, true, 2, true],
    [10, 38, true, 3, false],
    [-86, -54, false, 1, false],
    [-64, -78, true, 0, false],
    [88, -68, false, 2, true],
    [62, -74, true, 3, false],
    [-82, 62, false, 0, false],
    [-58, 84, true, 1, false],
    [62, 78, true, 2, false],
    [84, 58, false, 3, true],
    [0, -82, true, 1, false],
    [0, 86, true, 0, false],
    [-96, 6, false, 2, false],
    [96, -8, false, 3, false],
  ];
  containerLayout.forEach(([x, z, ax, c, st]) => buildContainer(x, z, ax, c, st));

  // 6. Composite Military Supply Trucks (Static Tactical Cover Props, 9 parts each)
  const buildMilitaryTruck = (x: number, z: number, axisX: boolean) => {
    const baseY = groundHeightAt(x, z);
    const g = new THREE.Group();
    g.position.set(x, baseY, z);
    if (!axisX) g.rotation.y = Math.PI / 2;

    const oliveMat = new THREE.MeshStandardMaterial({
      color: 0x424d36,
      roughness: 0.62,
      metalness: 0.34,
    });
    const tarpMat = new THREE.MeshStandardMaterial({
      map: textures.sandbagAlbedo,
      color: 0x736b52,
      roughness: 0.88,
      metalness: 0.04,
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x1a1c1e,
      roughness: 0.88,
      metalness: 0.08,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x20323c,
      roughness: 0.14,
      metalness: 0.85,
    });

    // Steel chassis
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.45, 2.2), steelMat);
    chassis.position.set(0, 0.82, 0);
    chassis.castShadow = true;
    g.add(chassis);

    // Armored cab + hood + windshield
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.55, 2.15), oliveMat);
    cab.position.set(1.75, 1.72, 0);
    cab.castShadow = true;
    g.add(cab);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.95, 1.9), oliveMat);
    hood.position.set(2.95, 1.38, 0);
    hood.castShadow = true;
    g.add(hood);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.65, 1.85), glassMat);
    windshield.position.set(2.6, 1.98, 0);
    g.add(windshield);

    // Cargo bed + ribbed canvas canopy
    const bed = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.85, 2.3), oliveMat);
    bed.position.set(-1.15, 1.42, 0);
    bed.castShadow = true;
    g.add(bed);

    const canopy = new THREE.Mesh(new THREE.CylinderGeometry(1.14, 1.16, 3.9, 10, 1, false, 0, Math.PI), tarpMat);
    canopy.rotation.z = Math.PI / 2;
    canopy.rotation.y = Math.PI / 2;
    canopy.position.set(-1.15, 1.85, 0);
    canopy.castShadow = true;
    g.add(canopy);

    // 4 heavy wheels
    const wheelGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.42, 14);
    wheelGeo.rotateX(Math.PI / 2);
    for (const wx of [-1.9, 2.2]) {
      for (const wz of [-1.1, 1.1]) {
        const w = new THREE.Mesh(wheelGeo, tireMat);
        w.position.set(wx, 0.56, wz);
        w.castShadow = true;
        g.add(w);
      }
    }

    worldGroup.add(g);
    shootableEnv.push(g);
    const bx = axisX ? 6.8 : 2.5;
    const bz = axisX ? 2.5 : 6.8;
    addBoxCollider(colliders, x, baseY + 1.4, z, bx, 2.8, bz);
    structures.push({ x, z, w: bx, d: bz, rotY: 0, kind: 'truck' });
  };

  buildMilitaryTruck(12, -5, true);
  buildMilitaryTruck(-15, 14, false);
  buildMilitaryTruck(58, -42, true);
  buildMilitaryTruck(-52, 54, false);

  // 7. Sandbag Cover Barricades & Wooden Crate Clusters (waist-high tactical cover)
  const buildSandbagWall = (x: number, z: number, axisX: boolean) => {
    const baseY = groundHeightAt(x, z);
    const g = new THREE.Group();
    g.position.set(x, baseY, z);
    if (!axisX) g.rotation.y = Math.PI / 2;

    for (let row = 0; row < 3; row++) {
      const count = 4;
      for (let i = 0; i < count; i++) {
        const bag = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.36, 0.52), sandbagMat);
        bag.position.set(
          (i - 1.5) * 0.94 + (row % 2) * 0.18,
          0.16 + row * 0.34,
          0
        );
        bag.castShadow = true;
        bag.receiveShadow = true;
        g.add(bag);
      }
    }
    // Wooden support pallet behind
    const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, 1.1), woodMat);
    pallet.position.set(-0.6, 0.08, -0.75);
    g.add(pallet);

    worldGroup.add(g);
    shootableEnv.push(g);
    const bx = axisX ? 4.0 : 0.75;
    const bz = axisX ? 0.75 : 4.0;
    addBoxCollider(colliders, x, baseY + 0.62, z, bx, 1.24, bz);
  };

  const sandbagCoords: [number, number, boolean][] = [
    [-4, 12, true],
    [11, -18, false],
    [-22, -4, false],
    [26, 28, true],
    [-32, -26, true],
    [44, -22, false],
    [-46, 26, true],
    [42, 46, true],
    [-36, 52, false],
    [16, -54, true],
    [-18, 56, true],
    [54, 12, false],
  ];
  sandbagCoords.forEach(([x, z, ax]) => buildSandbagWall(x, z, ax));

  // 8. Instanced Pine Forest (Multi-tier Composite Trunks + 2 Foliage Cones with ±15% Scale & Color Tint Variation)
  const treePositions: { x: number; y: number; z: number; s: number; rot: number }[] = [];
  const isClearOfStructures = (tx: number, tz: number, pad: number): boolean => {
    // Keep roads clear
    if (Math.abs(tx) < 8 || Math.abs(tz) < 8) return false;
    // Keep central plaza clear
    if (Math.hypot(tx, tz) < 28) return false;
    for (const st of structures) {
      if (
        Math.abs(tx - st.x) < st.w * 0.5 + pad &&
        Math.abs(tz - st.z) < st.d * 0.5 + pad
      ) {
        return false;
      }
    }
    return true;
  };

  // Playable valley pine groves
  for (let i = 0; i < 165; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 32 + Math.sqrt(rand()) * (PLAYABLE_RADIUS - 36);
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;
    if (!isClearOfStructures(tx, tz, 4.5)) continue;
    treePositions.push({
      x: tx,
      y: groundHeightAt(tx, tz),
      z: tz,
      s: 0.85 + rand() * 0.42,
      rot: rand() * Math.PI * 2,
    });
  }
  // Dense natural perimeter forest ring beyond playable edge
  for (let i = 0; i < 160; i++) {
    const angle = (i / 160) * Math.PI * 2 + (rand() - 0.5) * 0.06;
    const radius = PLAYABLE_RADIUS + 2 + rand() * 34;
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;
    treePositions.push({
      x: tx,
      y: groundHeightAt(tx, tz),
      z: tz,
      s: 1.0 + rand() * 0.55,
      rot: rand() * Math.PI * 2,
    });
  }

  const treeCount = treePositions.length;
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.38, 3.6, 7);
  trunkGeo.translate(0, 1.7, 0);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x4f3825,
    roughness: 0.94,
    metalness: 0.02,
  });

  const foliageLowGeo = new THREE.ConeGeometry(2.35, 5.2, 7);
  foliageLowGeo.translate(0, 5.1, 0);
  const foliageTopGeo = new THREE.ConeGeometry(1.65, 4.4, 7);
  foliageTopGeo.translate(0, 7.8, 0);

  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.02,
  });

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const lowInst = new THREE.InstancedMesh(foliageLowGeo, foliageMat, treeCount);
  const topInst = new THREE.InstancedMesh(foliageTopGeo, foliageMat, treeCount);

  trunkInst.castShadow = true;
  lowInst.castShadow = true;
  topInst.castShadow = true;
  lowInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const fColor = new THREE.Color();

  for (let i = 0; i < treeCount; i++) {
    const t = treePositions[i];
    dummy.position.set(t.x, t.y - 0.25, t.z);
    dummy.rotation.set(0, t.rot, 0);
    dummy.scale.set(t.s, t.s, t.s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
    lowInst.setMatrixAt(i, dummy.matrix);
    topInst.setMatrixAt(i, dummy.matrix);

    // Subtle organic pine tint variation
    fColor.setHSL(0.31 + (rand() - 0.5) * 0.04, 0.34 + rand() * 0.1, 0.22 + rand() * 0.08);
    lowInst.setColorAt(i, fColor);
    fColor.offsetHSL(0, 0.03, 0.04);
    topInst.setColorAt(i, fColor);

    // Solid trunk collision for trees inside playable zone
    if (Math.hypot(t.x, t.z) < PLAYABLE_RADIUS) {
      addBoxCollider(colliders, t.x, t.y + 1.8, t.z, 0.78 * t.s, 4.0 * t.s, 0.78 * t.s);
    }
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  lowInst.instanceMatrix.needsUpdate = true;
  topInst.instanceMatrix.needsUpdate = true;
  if (lowInst.instanceColor) lowInst.instanceColor.needsUpdate = true;
  if (topInst.instanceColor) topInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  lowInst.computeBoundingSphere();
  topInst.computeBoundingSphere();

  worldGroup.add(trunkInst, lowInst, topInst);
  shootableEnv.push(trunkInst, lowInst);

  // 9. Instanced Granite Cover Boulders
  const rockData: { x: number; y: number; z: number; sx: number; sy: number; sz: number; rot: number }[] = [];
  for (let i = 0; i < 64; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 28 + rand() * (PLAYABLE_RADIUS - 32);
    const rx = Math.cos(angle) * radius;
    const rz = Math.sin(angle) * radius;
    if (!isClearOfStructures(rx, rz, 4.0)) continue;
    const sx = 1.4 + rand() * 1.9;
    const sy = 1.0 + rand() * 1.4;
    const sz = 1.4 + rand() * 1.9;
    rockData.push({
      x: rx,
      y: groundHeightAt(rx, rz),
      z: rz,
      sx,
      sy,
      sz,
      rot: rand() * Math.PI * 2,
    });
  }

  const rockGeo = new THREE.DodecahedronGeometry(1, 1);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.06,
    flatShading: true,
  });
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockData.length);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;

  for (let i = 0; i < rockData.length; i++) {
    const r = rockData[i];
    dummy.position.set(r.x, r.y + r.sy * 0.42, r.z);
    dummy.rotation.set(rand() * 0.4, r.rot, rand() * 0.4);
    dummy.scale.set(r.sx, r.sy, r.sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
    const shade = 0.42 + rand() * 0.16;
    fColor.setRGB(shade, shade * 0.98, shade * 0.94);
    rockInst.setColorAt(i, fColor);
    addBoxCollider(colliders, r.x, r.y + r.sy * 0.5, r.z, r.sx * 1.5, r.sy * 1.3, r.sz * 1.5);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  worldGroup.add(rockInst);
  shootableEnv.push(rockInst);

  // 10. Animated Overhead Tactical Cargo Plane (C-130 silhouette for atmospheric PUBG immersion)
  const cargoPlane = new THREE.Group();
  const planeMat = new THREE.MeshStandardMaterial({ color: 0x3b444c, roughness: 0.5, metalness: 0.65 });
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 14, 10), planeMat);
  fuselage.rotation.x = Math.PI / 2;
  cargoPlane.add(fuselage);

  const wings = new THREE.Mesh(new THREE.BoxGeometry(19, 0.35, 2.6), planeMat);
  wings.position.set(0, 0.65, -0.5);
  cargoPlane.add(wings);

  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.4, 2.5), planeMat);
  tailFin.position.set(0, 2.0, 5.8);
  cargoPlane.add(tailFin);

  const hStab = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.25, 1.4), planeMat);
  hStab.position.set(0, 0.7, 6.2);
  cargoPlane.add(hStab);

  cargoPlane.position.set(0, 88, -120);
  worldGroup.add(cargoPlane);

  // 11. Validated Spawn Points & Loot Spots
  const isSafePoint = (px: number, pz: number): boolean => {
    for (const c of colliders) {
      if (px > c.minX - 1.2 && px < c.maxX + 1.2 && pz > c.minZ - 1.2 && pz < c.maxZ + 1.2) {
        return false;
      }
    }
    return true;
  };

  const spawnPoints: THREE.Vector3[] = [];
  for (let i = 0; i < 48; i++) {
    const angle = (i / 48) * Math.PI * 2 + (rand() - 0.5) * 0.1;
    const radius = 38 + rand() * (PLAYABLE_RADIUS - 48);
    const sx = Math.cos(angle) * radius;
    const sz = Math.sin(angle) * radius;
    if (isSafePoint(sx, sz)) {
      spawnPoints.push(new THREE.Vector3(sx, groundHeightAt(sx, sz), sz));
    }
  }

  const lootSpots: THREE.Vector3[] = [
    // Inside hangars & around compounds
    new THREE.Vector3(-18, groundHeightAt(-18, -16), -16),
    new THREE.Vector3(20, groundHeightAt(20, 18), 18),
    new THREE.Vector3(-72, groundHeightAt(-72, -62), -62),
    new THREE.Vector3(76, groundHeightAt(76, -58), -58),
    new THREE.Vector3(-68, groundHeightAt(-68, 72), 72),
    new THREE.Vector3(4, groundHeightAt(4, -12), -12),
    new THREE.Vector3(-12, groundHeightAt(-12, 8), 8),
    new THREE.Vector3(24, groundHeightAt(24, -26), -26),
    new THREE.Vector3(-28, groundHeightAt(-28, 28), 28),
  ];
  for (let i = 0; i < 24; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 22 + rand() * (PLAYABLE_RADIUS - 36);
    const lx = Math.cos(angle) * radius;
    const lz = Math.sin(angle) * radius;
    if (isSafePoint(lx, lz)) {
      lootSpots.push(new THREE.Vector3(lx, groundHeightAt(lx, lz), lz));
    }
  }

  return {
    worldGroup,
    colliders,
    shootableEnv,
    structures,
    spawnPoints,
    lootSpots,
    cargoPlane,
    playableRadius: PLAYABLE_RADIUS,
  };
}
