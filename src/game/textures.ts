import * as THREE from 'three';

export interface ProceduralTextureSet {
  terrainAlbedo: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  concreteAlbedo: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  corrugatedAlbedo: THREE.CanvasTexture;
  corrugatedBump: THREE.CanvasTexture;
  woodAlbedo: THREE.CanvasTexture;
  sandbagAlbedo: THREE.CanvasTexture;
  crateAlbedo: THREE.CanvasTexture;
  camoAlbedo: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  muzzleFlash: THREE.CanvasTexture;
  dispose: () => void;
}

function configureTexture(
  tex: THREE.CanvasTexture,
  maxAnisotropy: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

// Deterministic pseudo-random for crisp repeatable procedural grain
function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const created: THREE.Texture[] = [];

  // 1. Terrain Meadow / Dry Ochre Earth Albedo + Bump
  const terrainCanvas = document.createElement('canvas');
  terrainCanvas.width = 512;
  terrainCanvas.height = 512;
  const tCtx = terrainCanvas.getContext('2d')!;
  tCtx.fillStyle = '#5a6e42';
  tCtx.fillRect(0, 0, 512, 512);

  // Organic layered meadow patches
  for (let i = 0; i < 420; i++) {
    const x = hash2(i, 1.3) * 512;
    const y = hash2(i, 7.9) * 512;
    const r = 10 + hash2(i, 3.1) * 44;
    const pick = hash2(i, 11.4);
    tCtx.fillStyle =
      pick < 0.35
        ? 'rgba(74, 93, 50, 0.34)'
        : pick < 0.7
          ? 'rgba(112, 116, 68, 0.28)'
          : 'rgba(136, 118, 76, 0.22)';
    tCtx.beginPath();
    tCtx.arc(x, y, r, 0, Math.PI * 2);
    tCtx.fill();
  }
  // Fine grass blade strokes
  for (let i = 0; i < 3600; i++) {
    const x = hash2(i, 19.7) * 512;
    const y = hash2(i, 23.1) * 512;
    const len = 3 + hash2(i, 29.3) * 6;
    tCtx.strokeStyle =
      hash2(i, 31.1) > 0.5 ? 'rgba(60, 78, 39, 0.45)' : 'rgba(148, 146, 86, 0.35)';
    tCtx.lineWidth = 1;
    tCtx.beginPath();
    tCtx.moveTo(x, y);
    tCtx.lineTo(x + (hash2(i, 37.7) - 0.5) * 3, y - len);
    tCtx.stroke();
  }
  const terrainAlbedo = configureTexture(
    new THREE.CanvasTexture(terrainCanvas),
    maxAniso,
    true,
    44,
    44
  );
  created.push(terrainAlbedo);

  const terrainBumpCanvas = document.createElement('canvas');
  terrainBumpCanvas.width = 256;
  terrainBumpCanvas.height = 256;
  const tbCtx = terrainBumpCanvas.getContext('2d')!;
  const tbImg = tbCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const idx = (y * 256 + x) * 4;
      const v = Math.floor(105 + hash2(x, y) * 90);
      tbImg.data[idx] = v;
      tbImg.data[idx + 1] = v;
      tbImg.data[idx + 2] = v;
      tbImg.data[idx + 3] = 255;
    }
  }
  tbCtx.putImageData(tbImg, 0, 0);
  const terrainBump = configureTexture(
    new THREE.CanvasTexture(terrainBumpCanvas),
    maxAniso,
    false,
    44,
    44
  );
  created.push(terrainBump);

  // 2. Weathered Military Concrete Albedo + Bump
  const concCanvas = document.createElement('canvas');
  concCanvas.width = 512;
  concCanvas.height = 512;
  const cCtx = concCanvas.getContext('2d')!;
  cCtx.fillStyle = '#9aa09c';
  cCtx.fillRect(0, 0, 512, 512);

  // Panel seams
  cCtx.strokeStyle = 'rgba(54, 58, 56, 0.55)';
  cCtx.lineWidth = 3;
  for (let p = 0; p < 512; p += 128) {
    cCtx.beginPath();
    cCtx.moveTo(0, p);
    cCtx.lineTo(512, p);
    cCtx.stroke();
    cCtx.beginPath();
    cCtx.moveTo(p, 0);
    cCtx.lineTo(p, 512);
    cCtx.stroke();
  }
  // Weathering blotches & grime
  for (let i = 0; i < 600; i++) {
    const x = hash2(i, 41.2) * 512;
    const y = hash2(i, 43.8) * 512;
    const r = 4 + hash2(i, 47.1) * 26;
    cCtx.fillStyle =
      hash2(i, 53.3) > 0.5 ? 'rgba(68, 72, 68, 0.14)' : 'rgba(182, 186, 178, 0.14)';
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();
  }
  // Formwork bolt holes
  cCtx.fillStyle = 'rgba(48, 52, 50, 0.55)';
  for (let y = 32; y < 512; y += 128) {
    for (let x = 32; x < 512; x += 128) {
      cCtx.beginPath();
      cCtx.arc(x, y, 3, 0, Math.PI * 2);
      cCtx.arc(x + 64, y, 3, 0, Math.PI * 2);
      cCtx.fill();
    }
  }
  const concreteAlbedo = configureTexture(
    new THREE.CanvasTexture(concCanvas),
    maxAniso,
    true,
    2,
    2
  );
  created.push(concreteAlbedo);

  const concBumpCanvas = document.createElement('canvas');
  concBumpCanvas.width = 256;
  concBumpCanvas.height = 256;
  const cbCtx = concBumpCanvas.getContext('2d')!;
  cbCtx.fillStyle = '#808080';
  cbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const v = Math.floor(90 + hash2(i, 61.1) * 75);
    cbCtx.fillStyle = `rgb(${v},${v},${v})`;
    cbCtx.fillRect(hash2(i, 67.3) * 256, hash2(i, 71.9) * 256, 3, 3);
  }
  const concreteBump = configureTexture(
    new THREE.CanvasTexture(concBumpCanvas),
    maxAniso,
    false,
    2,
    2
  );
  created.push(concreteBump);

  // 3. Corrugated Shipping Container / Hangar Steel Albedo + Bump
  const corrCanvas = document.createElement('canvas');
  corrCanvas.width = 512;
  corrCanvas.height = 512;
  const mCtx = corrCanvas.getContext('2d')!;
  mCtx.fillStyle = '#d4d8dc';
  mCtx.fillRect(0, 0, 512, 512);

  const ribCount = 24;
  const ribW = 512 / ribCount;
  for (let i = 0; i < ribCount; i++) {
    const x = i * ribW;
    const grad = mCtx.createLinearGradient(x, 0, x + ribW, 0);
    grad.addColorStop(0, '#9ea4aa');
    grad.addColorStop(0.28, '#e8ecef');
    grad.addColorStop(0.55, '#cfd5db');
    grad.addColorStop(0.82, '#7d838a');
    grad.addColorStop(1, '#9ea4aa');
    mCtx.fillStyle = grad;
    mCtx.fillRect(x, 0, ribW + 0.5, 512);
  }
  // Subtle rust streaks near bottom
  for (let i = 0; i < 90; i++) {
    const x = hash2(i, 81.1) * 512;
    const h = 40 + hash2(i, 83.7) * 140;
    mCtx.fillStyle = 'rgba(122, 68, 36, 0.16)';
    mCtx.fillRect(x, 512 - h, 4 + hash2(i, 89.3) * 10, h);
  }
  const corrugatedAlbedo = configureTexture(
    new THREE.CanvasTexture(corrCanvas),
    maxAniso,
    true,
    2,
    1
  );
  created.push(corrugatedAlbedo);

  const corrBumpCanvas = document.createElement('canvas');
  corrBumpCanvas.width = 256;
  corrBumpCanvas.height = 256;
  const mbCtx = corrBumpCanvas.getContext('2d')!;
  for (let i = 0; i < ribCount; i++) {
    const x = (i * 256) / ribCount;
    const w = 256 / ribCount;
    const grad = mbCtx.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, '#303030');
    grad.addColorStop(0.35, '#f0f0f0');
    grad.addColorStop(0.65, '#c8c8c8');
    grad.addColorStop(1, '#303030');
    mbCtx.fillStyle = grad;
    mbCtx.fillRect(x, 0, w + 0.5, 256);
  }
  const corrugatedBump = configureTexture(
    new THREE.CanvasTexture(corrBumpCanvas),
    maxAniso,
    false,
    2,
    1
  );
  created.push(corrugatedBump);

  // 4. Wood Grain (AKM / Kar98k furniture & pallets)
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 256;
  woodCanvas.height = 256;
  const wCtx = woodCanvas.getContext('2d')!;
  wCtx.fillStyle = '#6f4222';
  wCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 3) {
    wCtx.fillStyle =
      hash2(y, 97.1) > 0.5 ? 'rgba(58, 30, 12, 0.35)' : 'rgba(138, 86, 44, 0.25)';
    wCtx.fillRect(0, y, 256, 2);
  }
  const woodAlbedo = configureTexture(new THREE.CanvasTexture(woodCanvas), maxAniso, true, 1, 1);
  created.push(woodAlbedo);

  // 5. Sandbag Burlap Weave
  const sbCanvas = document.createElement('canvas');
  sbCanvas.width = 256;
  sbCanvas.height = 256;
  const sbCtx = sbCanvas.getContext('2d')!;
  sbCtx.fillStyle = '#a89572';
  sbCtx.fillRect(0, 0, 256, 256);
  sbCtx.strokeStyle = 'rgba(72, 60, 42, 0.28)';
  sbCtx.lineWidth = 1;
  for (let p = 0; p < 256; p += 6) {
    sbCtx.beginPath();
    sbCtx.moveTo(0, p);
    sbCtx.lineTo(256, p);
    sbCtx.stroke();
    sbCtx.beginPath();
    sbCtx.moveTo(p, 0);
    sbCtx.lineTo(p, 256);
    sbCtx.stroke();
  }
  const sandbagAlbedo = configureTexture(new THREE.CanvasTexture(sbCanvas), maxAniso, true, 2, 2);
  created.push(sandbagAlbedo);

  // 6. Military Supply Crate Stencil
  const crateCanvas = document.createElement('canvas');
  crateCanvas.width = 256;
  crateCanvas.height = 256;
  const crCtx = crateCanvas.getContext('2d')!;
  crCtx.fillStyle = '#47523a';
  crCtx.fillRect(0, 0, 256, 256);
  crCtx.strokeStyle = '#2c3324';
  crCtx.lineWidth = 18;
  crCtx.strokeRect(9, 9, 238, 238);
  crCtx.strokeStyle = '#333b2a';
  crCtx.lineWidth = 8;
  crCtx.beginPath();
  crCtx.moveTo(18, 128);
  crCtx.lineTo(238, 128);
  crCtx.stroke();
  // Stencil mark
  crCtx.fillStyle = '#d4b85e';
  crCtx.font = 'bold 26px monospace';
  crCtx.textAlign = 'center';
  crCtx.fillText('SUPPLY 5.56', 128, 96);
  crCtx.fillRect(72, 166, 112, 14);
  const crateAlbedo = configureTexture(new THREE.CanvasTexture(crateCanvas), maxAniso, true, 1, 1);
  created.push(crateAlbedo);

  // 7. Tactical Olive/Woodland Camo Uniform
  const camoCanvas = document.createElement('canvas');
  camoCanvas.width = 256;
  camoCanvas.height = 256;
  const cmCtx = camoCanvas.getContext('2d')!;
  cmCtx.fillStyle = '#49543d';
  cmCtx.fillRect(0, 0, 256, 256);
  const camoPalette = ['#313929', '#6c6848', '#252922', '#7d7556'];
  for (let i = 0; i < 85; i++) {
    cmCtx.fillStyle = camoPalette[i % camoPalette.length];
    cmCtx.beginPath();
    cmCtx.ellipse(
      hash2(i, 101.3) * 256,
      hash2(i, 107.9) * 256,
      14 + hash2(i, 113.1) * 26,
      8 + hash2(i, 127.7) * 16,
      hash2(i, 131.9) * Math.PI,
      0,
      Math.PI * 2
    );
    cmCtx.fill();
  }
  const camoAlbedo = configureTexture(new THREE.CanvasTexture(camoCanvas), maxAniso, true, 1, 1);
  created.push(camoAlbedo);

  // 8. Soft Radial Contact Shadow
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const shCtx = shadowCanvas.getContext('2d')!;
  const shGrad = shCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  shGrad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  shGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  shGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);
  contactShadow.needsUpdate = true;
  created.push(contactShadow);

  // 9. Starburst Muzzle Flash Texture
  const flashCanvas = document.createElement('canvas');
  flashCanvas.width = 128;
  flashCanvas.height = 128;
  const flCtx = flashCanvas.getContext('2d')!;
  const flGrad = flCtx.createRadialGradient(64, 64, 2, 64, 64, 58);
  flGrad.addColorStop(0, 'rgba(255, 255, 235, 1)');
  flGrad.addColorStop(0.28, 'rgba(255, 210, 96, 0.92)');
  flGrad.addColorStop(0.65, 'rgba(255, 115, 28, 0.45)');
  flGrad.addColorStop(1, 'rgba(255, 80, 0, 0)');
  flCtx.fillStyle = flGrad;
  flCtx.fillRect(0, 0, 128, 128);
  // Crisp spikes
  flCtx.save();
  flCtx.translate(64, 64);
  for (let i = 0; i < 6; i++) {
    flCtx.rotate(Math.PI / 3);
    flCtx.fillStyle = 'rgba(255, 240, 170, 0.75)';
    flCtx.beginPath();
    flCtx.moveTo(-4, 0);
    flCtx.lineTo(0, -56);
    flCtx.lineTo(4, 0);
    flCtx.closePath();
    flCtx.fill();
  }
  flCtx.restore();
  const muzzleFlash = new THREE.CanvasTexture(flashCanvas);
  muzzleFlash.colorSpace = THREE.SRGBColorSpace;
  muzzleFlash.needsUpdate = true;
  created.push(muzzleFlash);

  return {
    terrainAlbedo,
    terrainBump,
    concreteAlbedo,
    concreteBump,
    corrugatedAlbedo,
    corrugatedBump,
    woodAlbedo,
    sandbagAlbedo,
    crateAlbedo,
    camoAlbedo,
    contactShadow,
    muzzleFlash,
    dispose: () => {
      created.forEach((t) => t.dispose());
    },
  };
}
