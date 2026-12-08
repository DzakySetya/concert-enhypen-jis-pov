import * as THREE from 'three';

/**
 * Bakes a uniform RGB vertex color onto a BufferGeometry so multiple colored sections
 * can be merged into a single vertex-colored Mesh draw call.
 */
export function bakeGeometryColor(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const count = pos.count;
  const col = new THREE.Color(hex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Merges multiple BufferGeometries (indexed or non-indexed) into a single static BufferGeometry
 * and disposes the temporary input geometries immediately.
 */
export function mergeIndexedGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (geos.length === 0) {
    return new THREE.BufferGeometry();
  }

  let hasColors = false;
  let totalVerts = 0;
  let totalIndices = 0;

  for (const g of geos) {
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    if (g.getAttribute('color')) {
      hasColors = true;
    }
    const pos = g.getAttribute('position');
    totalVerts += pos.count;
    const idx = g.getIndex();
    totalIndices += idx ? idx.count : pos.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = hasColors ? new Float32Array(totalVerts * 3) : null;
  const indices = totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

  let vertOffset = 0;
  let idxOffset = 0;

  for (const g of geos) {
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    const col = g.getAttribute('color');
    const vCount = pos.count;

    for (let i = 0; i < vCount; i++) {
      const vo3 = (vertOffset + i) * 3;
      const vo2 = (vertOffset + i) * 2;
      positions[vo3] = pos.getX(i);
      positions[vo3 + 1] = pos.getY(i);
      positions[vo3 + 2] = pos.getZ(i);

      normals[vo3] = norm.getX(i);
      normals[vo3 + 1] = norm.getY(i);
      normals[vo3 + 2] = norm.getZ(i);

      if (uv) {
        uvs[vo2] = uv.getX(i);
        uvs[vo2 + 1] = uv.getY(i);
      }

      if (colors) {
        if (col) {
          colors[vo3] = col.getX(i);
          colors[vo3 + 1] = col.getY(i);
          colors[vo3 + 2] = col.getZ(i);
        } else {
          colors[vo3] = 1;
          colors[vo3 + 1] = 1;
          colors[vo3 + 2] = 1;
        }
      }
    }

    const gIdx = g.getIndex();
    if (gIdx) {
      for (let i = 0; i < gIdx.count; i++) {
        indices[idxOffset + i] = gIdx.getX(i) + vertOffset;
      }
      idxOffset += gIdx.count;
    } else {
      for (let i = 0; i < vCount; i++) {
        indices[idxOffset + i] = vertOffset + i;
      }
      idxOffset += vCount;
    }

    vertOffset += vCount;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (colors) {
    merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

/**
 * Smooth vertical & horizontal bell-curve fade for volumetric spotlight cones (zero hard edges).
 */
export function createSoftBeamTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    // v=0 at top (cone apex), v=1 at bottom (cone wide end)
    const v = y / (h - 1);
    const vertFade = Math.pow(1 - v, 1.55) * Math.min(1, v * 8.0);
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      // Horizontal bell curve across cylinder wrap seam
      const edge = Math.sin(u * Math.PI);
      const alpha = Math.max(0, Math.min(255, Math.round(vertFade * Math.pow(edge, 1.4) * 255)));
      const p = (y * w + x) * 4;
      data[p] = 255;
      data[p + 1] = 255;
      data[p + 2] = 255;
      data[p + 3] = alpha;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft radial bloom sprite for ENGENE Bong ocean points and miniature lightstick halos.
 */
export function createRadialGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.28, 'rgba(255, 235, 235, 0.85)');
  grad.addColorStop(0.6, 'rgba(255, 160, 160, 0.25)');
  grad.addColorStop(1.0, 'rgba(255, 80, 80, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Crisp alpha-cutout dark steel X-brace concert truss texture (128x256).
 */
export function createTrussLatticeTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 10;
  // Vertical corner chords
  ctx.strokeRect(5, 0, w - 10, h);

  // Horizontal & diagonal X-bracing
  ctx.lineWidth = 7;
  const bays = 2;
  const bayH = h / bays;
  for (let b = 0; b < bays; b++) {
    const y0 = b * bayH;
    const y1 = (b + 1) * bayH;
    ctx.beginPath();
    ctx.moveTo(6, y0);
    ctx.lineTo(w - 6, y0);
    ctx.moveTo(6, y0);
    ctx.lineTo(w - 6, y1);
    ctx.moveTo(w - 6, y0);
    ctx.lineTo(6, y1);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Translucent JIS ETFE membrane pillow diamond grid texture (256x256).
 */
export function createEtfePillowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, size, size);

  const cells = 4;
  const step = size / cells;
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const cx = (x + 0.5) * step;
      const cy = (y + 0.5) * step;
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, step * 0.65);
      g.addColorStop(0, '#94a3b8');
      g.addColorStop(1, '#334155');
      ctx.fillStyle = g;
      ctx.fillRect(x * step + 2, y * step + 2, step - 4, step - 4);
    }
  }

  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 3;
  for (let i = 0; i <= cells; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step, size);
    ctx.moveTo(0, i * step);
    ctx.lineTo(size, i * step);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Signature JIS perforated metallic horizontal wave louvers + concourse window bands.
 */
export function createJisWaveFacadeTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 0, size);
  bg.addColorStop(0, '#1e293b');
  bg.addColorStop(0.5, '#0f1d2b');
  bg.addColorStop(1, '#09131d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Metallic louver slats
  for (let y = 8; y < size; y += 16) {
    ctx.fillStyle = y % 64 === 8 ? 'rgba(226, 232, 240, 0.16)' : 'rgba(148, 163, 184, 0.08)';
    ctx.fillRect(0, y, size, 5);
  }

  // Subtle warm concourse glow bands between Tier 1/2/3 levels
  [76, 148, 212].forEach((cy) => {
    ctx.fillStyle = 'rgba(253, 224, 71, 0.14)';
    ctx.fillRect(0, cy, size, 4);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Glossy obsidian stage deck inlaid with glowing crimson BLOOD SAGA geometric veins.
 */
export function createStageDeckTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0d111a';
  ctx.fillRect(0, 0, size, size);

  // Subtle metallic stage panel seams
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 8; i++) {
    const p = (i / 8) * size;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Glowing crimson BLOOD SAGA geometric veins
  ctx.strokeStyle = 'rgba(239, 35, 35, 0.65)';
  ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, size - 40, size - 40);

  ctx.beginPath();
  ctx.moveTo(size * 0.5, 42);
  ctx.lineTo(size - 42, size * 0.5);
  ctx.lineTo(size * 0.5, size - 42);
  ctx.lineTo(42, size * 0.5);
  ctx.closePath();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.5, 92, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Illuminated Tier-2 stadium fascia ribbon board texture (1024x64).
 */
export function createRibbonLedTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, '#450a0a');
  grad.addColorStop(0.5, '#991b1b');
  grad.addColorStop(1, '#450a0a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#ef4444';
  ctx.fillRect(0, 0, w, 5);
  ctx.fillRect(0, h - 5, w, 5);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    "★ ENHYPEN WORLD TOUR 'BLOOD SAGA' • JAKARTA INTERNATIONAL STADIUM • 23.01.2027 ★",
    w * 0.5,
    h * 0.52
  );

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Realistic JIS ergonomic stadium chair (local +Z = toward stage, -Z = backrest, y = 0 on floor).
 * Returns dark metallic frame/armrests/silver-number-tag geometry + tintable seat/backrest shell.
 */
export function createTribuneChairGeometries(): {
  frameGeo: THREE.BufferGeometry;
  shellGeo: THREE.BufferGeometry;
} {
  const frameGeos: THREE.BufferGeometry[] = [];
  const shellGeos: THREE.BufferGeometry[] = [];

  // Stanchion posts & under-seat crossbar (gunmetal 0x1e293b)
  [-0.205, 0.205].forEach((sx) => {
    const leg = new THREE.BoxGeometry(0.036, 0.42, 0.06);
    leg.translate(sx, 0.21, -0.12);
    frameGeos.push(bakeGeometryColor(leg, 0x1e293b));

    const arm = new THREE.BoxGeometry(0.044, 0.032, 0.30);
    arm.translate(sx * 1.05, 0.59, -0.02);
    frameGeos.push(bakeGeometryColor(arm, 0x334155));

    const armPost = new THREE.BoxGeometry(0.03, 0.17, 0.036);
    armPost.translate(sx * 1.05, 0.50, 0.10);
    frameGeos.push(bakeGeometryColor(armPost, 0x1e293b));
  });

  const bar = new THREE.BoxGeometry(0.42, 0.038, 0.055);
  bar.translate(0, 0.38, -0.04);
  frameGeos.push(bakeGeometryColor(bar, 0x1e293b));

  // Rear structural backplate framing the colored backrest from behind
  const backPlate = new THREE.BoxGeometry(0.39, 0.40, 0.022);
  backPlate.rotateX(-0.18);
  backPlate.translate(0, 0.67, -0.195);
  frameGeos.push(bakeGeometryColor(backPlate, 0x1e293b));

  // Crisp silver-white seat-number badge on upper rear backrest
  const badge = new THREE.BoxGeometry(0.115, 0.046, 0.016);
  badge.rotateX(-0.18);
  badge.translate(0, 0.835, -0.224);
  frameGeos.push(bakeGeometryColor(badge, 0xf1f5f9));

  // Contoured category-tinted seat pan + rounded front waterfall lip
  const seatPan = new THREE.BoxGeometry(0.38, 0.058, 0.35);
  seatPan.rotateX(-0.05);
  seatPan.translate(0, 0.43, 0.02);
  shellGeos.push(bakeGeometryColor(seatPan, 0xe2e8f0));

  const frontLip = new THREE.CylinderGeometry(0.029, 0.029, 0.38, 8);
  frontLip.rotateZ(Math.PI / 2);
  frontLip.translate(0, 0.422, 0.195);
  shellGeos.push(bakeGeometryColor(frontLip, 0xcbd5e1));

  // Tall reclined ergonomic backrest + rounded top headrest ridge
  const backrest = new THREE.BoxGeometry(0.38, 0.42, 0.05);
  backrest.rotateX(-0.18);
  backrest.translate(0, 0.67, -0.165);
  shellGeos.push(bakeGeometryColor(backrest, 0xffffff));

  const headrest = new THREE.CylinderGeometry(0.025, 0.025, 0.37, 8);
  headrest.rotateZ(Math.PI / 2);
  headrest.translate(0, 0.878, -0.203);
  shellGeos.push(bakeGeometryColor(headrest, 0xffffff));

  return {
    frameGeo: mergeIndexedGeometries(frameGeos),
    shellGeo: mergeIndexedGeometries(shellGeos),
  };
}

/**
 * 4-legged concert folding chair for Floor Seated categories (CAT 1 & CAT 2C).
 */
export function createFloorFoldingChairGeometries(): {
  frameGeo: THREE.BufferGeometry;
  shellGeo: THREE.BufferGeometry;
} {
  const frameGeos: THREE.BufferGeometry[] = [];
  const shellGeos: THREE.BufferGeometry[] = [];

  [-0.185, 0.185].forEach((sx) => {
    // Continuous rear leg rising up to backrest crossbar
    const rearLeg = new THREE.BoxGeometry(0.028, 0.86, 0.028);
    rearLeg.rotateX(-0.11);
    rearLeg.translate(sx, 0.425, -0.145);
    frameGeos.push(bakeGeometryColor(rearLeg, 0x334155));

    // Angled front leg splaying forward (+Z at floor)
    const frontLeg = new THREE.BoxGeometry(0.026, 0.46, 0.026);
    frontLeg.rotateX(-0.16);
    frontLeg.translate(sx, 0.225, 0.125);
    frameGeos.push(bakeGeometryColor(frontLeg, 0x334155));

    // Side seat rail
    const rail = new THREE.BoxGeometry(0.026, 0.028, 0.33);
    rail.translate(sx, 0.42, -0.01);
    frameGeos.push(bakeGeometryColor(rail, 0x334155));
  });

  // Top rear crossbar & silver seat-number tag
  const topBar = new THREE.BoxGeometry(0.39, 0.032, 0.028);
  topBar.translate(0, 0.84, -0.195);
  frameGeos.push(bakeGeometryColor(topBar, 0x334155));

  const badge = new THREE.BoxGeometry(0.105, 0.042, 0.015);
  badge.rotateX(-0.11);
  badge.translate(0, 0.835, -0.212);
  frameGeos.push(bakeGeometryColor(badge, 0xf1f5f9));

  // Padded seat cushion + curved upper folding backrest pad (leaving open lower back gap)
  const cushion = new THREE.BoxGeometry(0.36, 0.05, 0.35);
  cushion.translate(0, 0.445, 0.01);
  shellGeos.push(bakeGeometryColor(cushion, 0xe2e8f0));

  const backPad = new THREE.BoxGeometry(0.36, 0.23, 0.044);
  backPad.rotateX(-0.11);
  backPad.translate(0, 0.72, -0.178);
  shellGeos.push(bakeGeometryColor(backPad, 0xffffff));

  return {
    frameGeo: mergeIndexedGeometries(frameGeos),
    shellGeo: mergeIndexedGeometries(shellGeos),
  };
}

/**
 * Ultra-light 24-triangle L-shaped chair for distant global stadium & floor seat rows.
 */
export function createLowPolyGlobalChairGeometry(): THREE.BufferGeometry {
  const seat = new THREE.BoxGeometry(0.4, 0.06, 0.36);
  seat.translate(0, 0.42, 0.02);

  const back = new THREE.BoxGeometry(0.4, 0.44, 0.06);
  back.rotateX(-0.16);
  back.translate(0, 0.67, -0.16);

  return mergeIndexedGeometries([seat, back]);
}

/**
 * Vertical teardrop radial flame gradient for additive stage pyro jets (64x128).
 * Canvas bottom (y -> h) maps to ConeGeometry base (nozzle); canvas top (y -> 0) maps to tip.
 */
export function createFlameTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    // t = 0 at tip (top), t = 1 at nozzle base (bottom)
    const t = y / (h - 1);
    const vertEnv = Math.pow(t, 0.85) * Math.min(1, (1 - t) * 14.0 + 0.25);
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const horiz = Math.pow(Math.sin(u * Math.PI), 1.35);
      const intensity = Math.max(0, Math.min(1, vertEnv * horiz));
      const p = (y * w + x) * 4;
      // Hot white/yellow near nozzle base -> bright orange -> crimson tip
      data[p] = 255;
      data[p + 1] = Math.round(90 + 165 * Math.pow(t, 1.4) * intensity);
      data[p + 2] = Math.round(220 * Math.pow(t, 3.0) * intensity);
      data[p + 3] = Math.round(intensity * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface SpectatorGeometrySet {
  legsGeo: THREE.BufferGeometry;
  outfitGeo: THREE.BufferGeometry;
  skinGeo: THREE.BufferGeometry;
  hairGeo: THREE.BufferGeometry;
}

/**
 * Standing human spectator normalized to unit stature y = 0..1.0 so per-instance
 * scaling by (widthScale, heightM, widthScale) plants shoes directly on floorY.
 */
export function createStandingSpectatorGeometries(): SpectatorGeometrySet {
  const shoeL = new THREE.BoxGeometry(0.068, 0.042, 0.135);
  shoeL.translate(-0.068, 0.021, 0.022);
  const shoeR = new THREE.BoxGeometry(0.068, 0.042, 0.135);
  shoeR.translate(0.068, 0.021, 0.022);

  const legL = new THREE.CylinderGeometry(0.056, 0.044, 0.47, 8);
  legL.translate(-0.068, 0.27, 0);
  const legR = new THREE.CylinderGeometry(0.056, 0.044, 0.47, 8);
  legR.translate(0.068, 0.27, 0);

  const hips = new THREE.BoxGeometry(0.24, 0.088, 0.142);
  hips.translate(0, 0.505, 0);

  const legsGeo = mergeIndexedGeometries([shoeL, shoeR, legL, legR, hips]);

  // Tapered shirt/hoodie torso + shoulders + relaxed resting arms
  const torso = new THREE.CylinderGeometry(0.156, 0.128, 0.30, 10);
  torso.scale(1, 1, 0.62);
  torso.translate(0, 0.675, 0);

  const shoulderL = new THREE.SphereGeometry(0.044, 8, 6);
  shoulderL.translate(-0.15, 0.782, 0);
  const shoulderR = new THREE.SphereGeometry(0.044, 8, 6);
  shoulderR.translate(0.15, 0.782, 0);

  const armL = new THREE.CylinderGeometry(0.040, 0.034, 0.24, 7);
  armL.rotateZ(-0.06);
  armL.translate(-0.166, 0.662, 0.01);
  const armR = new THREE.CylinderGeometry(0.040, 0.034, 0.24, 7);
  armR.rotateZ(0.06);
  armR.translate(0.166, 0.662, 0.01);

  const outfitGeo = mergeIndexedGeometries([torso, shoulderL, shoulderR, armL, armR]);

  // Neck + realistic oval head + hands
  const neck = new THREE.CylinderGeometry(0.042, 0.048, 0.048, 8);
  neck.translate(0, 0.838, 0.004);

  const head = new THREE.SphereGeometry(0.088, 12, 10);
  head.scale(0.86, 1.06, 0.94);
  head.translate(0, 0.922, 0.008);

  const handL = new THREE.SphereGeometry(0.032, 6, 6);
  handL.translate(-0.172, 0.54, 0.018);
  const handR = new THREE.SphereGeometry(0.032, 6, 6);
  handR.translate(0.172, 0.54, 0.018);

  const skinGeo = mergeIndexedGeometries([neck, head, handL, handR]);

  // Smooth rounded hair crown + back hair (no boxy corners from behind)
  const hairCap = new THREE.SphereGeometry(0.095, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.64);
  hairCap.scale(0.88, 1.04, 0.98);
  hairCap.rotateX(-0.26);
  hairCap.translate(0, 0.93, -0.002);

  const backHair = new THREE.SphereGeometry(0.086, 10, 8);
  backHair.scale(0.86, 0.84, 0.72);
  backHair.translate(0, 0.888, -0.024);

  const hairGeo = mergeIndexedGeometries([hairCap, backHair]);

  return { legsGeo, outfitGeo, skinGeo, hairGeo };
}

/**
 * Seated spectator geometry in ~1.65 m base scale with shoes at y = 0,
 * thighs resting on seat pan y = 0.44 m, and upright back against chair backrest.
 */
export function createSeatedSpectatorGeometries(): SpectatorGeometrySet {
  const shoeL = new THREE.BoxGeometry(0.084, 0.062, 0.175);
  shoeL.translate(-0.088, 0.031, 0.37);
  const shoeR = new THREE.BoxGeometry(0.084, 0.062, 0.175);
  shoeR.translate(0.088, 0.031, 0.37);

  const calfL = new THREE.CylinderGeometry(0.054, 0.044, 0.38, 8);
  calfL.rotateX(0.06);
  calfL.translate(-0.088, 0.24, 0.335);
  const calfR = new THREE.CylinderGeometry(0.054, 0.044, 0.38, 8);
  calfR.rotateX(0.06);
  calfR.translate(0.088, 0.24, 0.335);

  const thighL = new THREE.CylinderGeometry(0.068, 0.056, 0.37, 8);
  thighL.rotateX(Math.PI / 2);
  thighL.translate(-0.088, 0.465, 0.16);
  const thighR = new THREE.CylinderGeometry(0.068, 0.056, 0.37, 8);
  thighR.rotateX(Math.PI / 2);
  thighR.translate(0.088, 0.465, 0.16);

  const hips = new THREE.BoxGeometry(0.28, 0.105, 0.185);
  hips.translate(0, 0.485, -0.005);

  const legsGeo = mergeIndexedGeometries([shoeL, shoeR, calfL, calfR, thighL, thighR, hips]);

  // Torso resting cleanly in front of the seat backrest (backrest sits around z = -0.17)
  const torso = new THREE.CylinderGeometry(0.186, 0.148, 0.46, 10);
  torso.scale(1, 1, 0.64);
  torso.rotateX(-0.04);
  torso.translate(0, 0.745, -0.025);

  const shoulderL = new THREE.SphereGeometry(0.052, 8, 6);
  shoulderL.translate(-0.178, 0.912, -0.025);
  const shoulderR = new THREE.SphereGeometry(0.052, 8, 6);
  shoulderR.translate(0.178, 0.912, -0.025);

  // Relaxed arms bent forward toward lap
  const armL = new THREE.CylinderGeometry(0.044, 0.038, 0.34, 7);
  armL.rotateX(-0.48);
  armL.rotateZ(-0.07);
  armL.translate(-0.19, 0.768, 0.045);
  const armR = new THREE.CylinderGeometry(0.044, 0.038, 0.34, 7);
  armR.rotateX(-0.48);
  armR.rotateZ(0.07);
  armR.translate(0.19, 0.768, 0.045);

  const outfitGeo = mergeIndexedGeometries([torso, shoulderL, shoulderR, armL, armR]);

  const neck = new THREE.CylinderGeometry(0.052, 0.058, 0.064, 8);
  neck.translate(0, 0.99, -0.015);

  const head = new THREE.SphereGeometry(0.108, 12, 10);
  head.scale(0.86, 1.06, 0.94);
  head.translate(0, 1.115, -0.008);

  const handL = new THREE.SphereGeometry(0.038, 6, 6);
  handL.translate(-0.175, 0.625, 0.13);
  const handR = new THREE.SphereGeometry(0.038, 6, 6);
  handR.translate(0.175, 0.625, 0.13);

  const skinGeo = mergeIndexedGeometries([neck, head, handL, handR]);

  const hairCap = new THREE.SphereGeometry(0.115, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.64);
  hairCap.scale(0.88, 1.04, 0.98);
  hairCap.rotateX(-0.26);
  hairCap.translate(0, 1.125, -0.018);

  const backHair = new THREE.SphereGeometry(0.104, 10, 8);
  backHair.scale(0.86, 0.84, 0.72);
  backHair.translate(0, 1.072, -0.04);

  const hairGeo = mergeIndexedGeometries([hairCap, backHair]);

  return { legsGeo, outfitGeo, skinGeo, hairGeo };
}

/**
 * Ultra-light single-mesh silhouette (legs + torso + oval head on y = 0..1.0)
 * for tens of thousands of distant stadium crowd instances.
 */
export function createGlobalSpectatorGeometry(): THREE.BufferGeometry {
  const legL = new THREE.BoxGeometry(0.10, 0.50, 0.11);
  legL.translate(-0.065, 0.25, 0);
  const legR = new THREE.BoxGeometry(0.10, 0.50, 0.11);
  legR.translate(0.065, 0.25, 0);
  const torso = new THREE.BoxGeometry(0.32, 0.34, 0.18);
  torso.translate(0, 0.67, 0);
  const head = new THREE.SphereGeometry(0.088, 7, 6);
  head.scale(0.88, 1.05, 0.94);
  head.translate(0, 0.92, 0);
  return mergeIndexedGeometries([legL, legR, torso, head]);
}
