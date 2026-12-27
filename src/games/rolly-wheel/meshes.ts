import * as THREE from 'three';
import type { LevelDef, PropDef, WheelSpec } from './types';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  return tex;
}

/**
 * Converts a grayscale height canvas into a true tangent-space RGB normal map via Sobel filtering.
 */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const [nCanvas, nCtx] = makeCanvas(w, h);
  const dst = nCtx.createImageData(w, h);
  const out = dst.data;

  const sample = (x: number, y: number): number => {
    const cx = ((x % w) + w) % w;
    const cy = ((y % h) + h) % h;
    return srcData[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * w + x) * 4;
      out[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  nCtx.putImageData(dst, 0, 0);
  return finalizeTexture(nCanvas, false, repeatX, repeatY);
}

/** Cute stylized mouse-head silhouette */
function drawMouseLogo(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  eyeColor?: string
): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(cx, cy + r * 0.12, r * 0.65, 0, Math.PI * 2);
  ctx.arc(cx - r * 0.56, cy - r * 0.44, r * 0.42, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.56, cy - r * 0.44, r * 0.42, 0, Math.PI * 2);
  ctx.fill();

  if (eyeColor) {
    ctx.fillStyle = eyeColor;
    ctx.beginPath();
    ctx.arc(cx - r * 0.22, cy + r * 0.05, r * 0.11, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.22, cy + r * 0.05, r * 0.11, 0, Math.PI * 2);
    ctx.fill();
  }
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================================
// 1. GOLDEN-CEDAR HONEY OAK PBR SET (Color + Sobel Normal + Satin Roughness)
// ============================================================================

interface OakPBRSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function createOakPlankPBR(repeatX: number, repeatZ: number): OakPBRSet {
  const S = 512;
  const [cCanvas, c] = makeCanvas(S, S);
  const [hCanvas, h] = makeCanvas(S, S);
  const [rCanvas, r] = makeCanvas(S, S);
  const rand = mulberry32(42069);

  const plankTones = ['#c49668', '#cea274', '#b8885a', '#ca9d6e', '#b08052', '#c6986a'];
  const plankCount = 6;
  const pw = S / plankCount;

  h.fillStyle = '#cfcfcf';
  h.fillRect(0, 0, S, S);
  r.fillStyle = '#7c7c7c'; // ~0.48 satin honey oak sheen
  r.fillRect(0, 0, S, S);

  for (let i = 0; i < plankCount; i++) {
    const x0 = i * pw;
    c.fillStyle = plankTones[i % plankTones.length];
    c.fillRect(x0, 0, pw, S);

    // Subtle board camber shading
    const grad = c.createLinearGradient(x0, 0, x0 + pw, 0);
    grad.addColorStop(0, 'rgba(52, 26, 10, 0.22)');
    grad.addColorStop(0.14, 'rgba(255, 224, 175, 0.11)');
    grad.addColorStop(0.84, 'rgba(255, 224, 175, 0.04)');
    grad.addColorStop(1, 'rgba(46, 22, 8, 0.24)');
    c.fillStyle = grad;
    c.fillRect(x0, 0, pw, S);

    // Slightly varied roughness per plank for natural specular breakup
    const plankRough = Math.round(112 + rand() * 34); // 0.44..0.57
    r.fillStyle = `rgb(${plankRough},${plankRough},${plankRough})`;
    r.fillRect(x0, 0, pw, S);

    // Organic fine wood grain fibers
    for (let g = 0; g < 26; g++) {
      const gx = x0 + 3 + rand() * (pw - 6);
      const wave = 2 + rand() * 5.5;
      const freq = 0.009 + rand() * 0.016;
      const phase = rand() * Math.PI * 2;
      const alpha = 0.09 + rand() * 0.1;
      c.strokeStyle = rand() > 0.35 ? `rgba(60,30,10,${alpha})` : `rgba(235,190,128,${alpha * 0.8})`;
      c.lineWidth = 0.9 + rand() * 1.4;
      h.strokeStyle = `rgba(170,170,170,${alpha * 2.2})`;
      h.lineWidth = c.lineWidth;

      c.beginPath();
      h.beginPath();
      for (let y = 0; y <= S; y += 16) {
        const px = gx + Math.sin(y * freq + phase) * wave;
        if (y === 0) {
          c.moveTo(px, y);
          h.moveTo(px, y);
        } else {
          c.lineTo(px, y);
          h.lineTo(px, y);
        }
      }
      c.stroke();
      h.stroke();
    }

    // Subtle knot
    if (rand() > 0.42) {
      const kx = x0 + 18 + rand() * (pw - 36);
      const ky = 56 + rand() * (S - 112);
      const kr = 4 + rand() * 6;
      c.fillStyle = 'rgba(58, 28, 10, 0.38)';
      c.beginPath();
      c.ellipse(kx, ky, kr * 0.7, kr * 1.65, 0, 0, Math.PI * 2);
      c.fill();
      h.fillStyle = 'rgba(120,120,120,0.6)';
      h.beginPath();
      h.ellipse(kx, ky, kr * 0.7, kr * 1.65, 0, 0, Math.PI * 2);
      h.fill();
    }

    // Horizontal staggered butt joint + recessed dual nail heads
    const jointY = Math.floor((i * 173 + 96) % S);
    c.fillStyle = '#3d200d';
    c.fillRect(x0, jointY - 1.8, pw, 3.6);
    h.fillStyle = '#181818';
    h.fillRect(x0, jointY - 2.6, pw, 5.2);
    r.fillStyle = '#e8e8e8';
    r.fillRect(x0, jointY - 2.6, pw, 5.2);

    for (const dy of [-17, 17]) {
      const ny = (jointY + dy + S) % S;
      for (const nx of [x0 + pw * 0.25, x0 + pw * 0.75]) {
        c.fillStyle = 'rgba(42, 20, 8, 0.56)';
        c.beginPath();
        c.arc(nx, ny, 4.4, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#3b2f26';
        c.beginPath();
        c.arc(nx, ny, 2.9, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = 'rgba(255, 232, 195, 0.42)';
        c.beginPath();
        c.arc(nx - 0.9, ny - 0.9, 1.0, 0, Math.PI * 2);
        c.fill();

        h.fillStyle = '#2c2c2c';
        h.beginPath();
        h.arc(nx, ny, 4.4, 0, Math.PI * 2);
        h.fill();
      }
    }

    // Deep vertical plank seam bevel
    c.fillStyle = '#3a1f0e';
    c.fillRect(x0, 0, 2.8, S);
    c.fillStyle = 'rgba(255, 224, 178, 0.24)';
    c.fillRect(x0 + 2.8, 0, 1.6, S);

    h.fillStyle = '#101010';
    h.fillRect(x0, 0, 3.8, S);
    r.fillStyle = '#e8e8e8';
    r.fillRect(x0, 0, 3.8, S);
  }

  return {
    map: finalizeTexture(cCanvas, true, repeatX, repeatZ),
    normalMap: heightCanvasToNormalTexture(hCanvas, 2.8, repeatX, repeatZ),
    roughnessMap: finalizeTexture(rCanvas, false, repeatX, repeatZ),
  };
}

// ============================================================================
// 2. WAXY "ROLLY" CHEESE WHEEL PBR TEXTURES (with true Sobel Normal Maps!)
// ============================================================================

function createRollyCheeseTextures(isRedWax: boolean) {
  const rand = mulberry32(isRedWax ? 777 : 1337);

  // --- FACE (512x512) ---
  const [fCanvas, fc] = makeCanvas(512, 512);
  const [fhCanvas, fh] = makeCanvas(512, 512);

  const grad = fc.createRadialGradient(210, 200, 16, 256, 256, 256);
  if (isRedWax) {
    grad.addColorStop(0, '#ffdc5e');
    grad.addColorStop(0.75, '#efa91d');
    grad.addColorStop(1, '#c97e0d');
  } else {
    grad.addColorStop(0, '#f3c146');
    grad.addColorStop(0.72, '#e2981c');
    grad.addColorStop(1, '#ba6d10');
  }
  fc.fillStyle = grad;
  fc.fillRect(0, 0, 512, 512);

  fh.fillStyle = '#dadada';
  fh.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 80; i++) {
    const px = 38 + rand() * 436;
    const py = 38 + rand() * 436;
    const pr = 1.5 + rand() * 3.8;
    fc.fillStyle = 'rgba(155, 86, 10, 0.19)';
    fc.beginPath();
    fc.arc(px, py, pr, 0, Math.PI * 2);
    fc.fill();
  }

  const holes: Array<[number, number, number]> = [
    [138, 162, 34],
    [372, 152, 38],
    [164, 348, 30],
    [352, 336, 32],
    [256, 108, 26],
    [258, 396, 22],
    [106, 260, 20],
    [408, 248, 24],
    [194, 212, 14],
    [320, 294, 16],
    [206, 302, 12],
    [318, 198, 14],
  ];
  for (const [x, y, rad] of holes) {
    fc.fillStyle = 'rgba(255, 234, 145, 0.5)';
    fc.beginPath();
    fc.arc(x + rad * 0.08, y + rad * 0.1, rad * 1.05, 0, Math.PI * 2);
    fc.fill();

    const hg = fc.createRadialGradient(x - rad * 0.2, y - rad * 0.22, rad * 0.08, x, y, rad);
    hg.addColorStop(0, '#7d3d0e');
    hg.addColorStop(0.58, '#b46212');
    hg.addColorStop(1, '#d28618');
    fc.fillStyle = hg;
    fc.beginPath();
    fc.arc(x, y, rad, 0, Math.PI * 2);
    fc.fill();

    const bg = fh.createRadialGradient(x, y, rad * 0.15, x, y, rad * 1.08);
    bg.addColorStop(0, '#0a0a0a');
    bg.addColorStop(0.72, '#3d3d3d');
    bg.addColorStop(1, '#dadada');
    fh.fillStyle = bg;
    fh.beginPath();
    fh.arc(x, y, rad * 1.08, 0, Math.PI * 2);
    fh.fill();
  }

  // Center mouse-head stamp emblem recessed into the normal map
  const stampColor = isRedWax ? '#a31515' : '#6c3410';
  fc.strokeStyle = stampColor;
  fc.lineWidth = 7;
  fc.beginPath();
  fc.arc(256, 256, 46, 0, Math.PI * 2);
  fc.stroke();
  drawMouseLogo(fc, 256, 258, 28, stampColor, isRedWax ? '#f5b924' : '#e8a224');

  fh.strokeStyle = '#3c3c3c';
  fh.lineWidth = 7;
  fh.beginPath();
  fh.arc(256, 256, 46, 0, Math.PI * 2);
  fh.stroke();
  drawMouseLogo(fh, 256, 258, 28, '#323232');

  // Rim collar frame
  fc.strokeStyle = isRedWax ? '#c91d1d' : '#c47914';
  fc.lineWidth = 36;
  fc.beginPath();
  fc.arc(256, 256, 238, 0, Math.PI * 2);
  fc.stroke();

  // --- RIM BAND (1024x256) ---
  const [rCanvas, rc] = makeCanvas(1024, 256);
  const [rhCanvas, rh] = makeCanvas(1024, 256);

  // Golden-orange rounded bevel margins (0..70, 186..256) + narrow rich caramel strap (70..186)
  rc.fillStyle = isRedWax ? '#dc2626' : '#f0b024';
  rc.fillRect(0, 0, 1024, 256);

  const strapGrad = rc.createLinearGradient(0, 70, 0, 186);
  if (isRedWax) {
    strapGrad.addColorStop(0, '#991515');
    strapGrad.addColorStop(0.5, '#c41d1d');
    strapGrad.addColorStop(1, '#851111');
  } else {
    strapGrad.addColorStop(0, '#783912');
    strapGrad.addColorStop(0.5, '#964918');
    strapGrad.addColorStop(1, '#6e320e');
  }
  rc.fillStyle = strapGrad;
  rc.fillRect(0, 70, 1024, 116);

  rc.fillStyle = '#f8d26e';
  rc.fillRect(0, 68, 1024, 5);
  rc.fillRect(0, 183, 1024, 5);

  rh.fillStyle = '#9e9e9e';
  rh.fillRect(0, 0, 1024, 256);
  rh.fillStyle = '#cbcbcb';
  rh.fillRect(0, 70, 1024, 116);

  rc.textAlign = 'center';
  rc.textBaseline = 'middle';
  rh.textAlign = 'center';
  rh.textBaseline = 'middle';

  for (let i = 0; i < 4; i++) {
    const cx = i * 256 + 128;
    if (i % 2 === 0) {
      rc.font = '900 58px "Arial Black", "Helvetica Neue", sans-serif';
      rc.fillStyle = '#3b1906';
      rc.fillText('ROLLY', cx + 2, 132);
      rc.fillStyle = isRedWax ? '#fde68a' : '#f5cf6e';
      rc.fillText('ROLLY', cx, 129);

      rh.font = rc.font;
      rh.fillStyle = '#ffffff';
      rh.fillText('ROLLY', cx, 129);
    } else {
      rc.strokeStyle = isRedWax ? '#fde68a' : '#f2c662';
      rc.lineWidth = 5;
      rc.beginPath();
      rc.arc(cx, 128, 46, 0, Math.PI * 2);
      rc.stroke();
      drawMouseLogo(rc, cx, 132, 29, isRedWax ? '#fde68a' : '#f2c662', isRedWax ? '#851111' : '#5e2b0d');

      rh.fillStyle = '#ffffff';
      rh.beginPath();
      rh.arc(cx, 128, 44, 0, Math.PI * 2);
      rh.fill();
    }
  }

  return {
    faceMap: finalizeTexture(fCanvas, true, 1, 1),
    faceNormalMap: heightCanvasToNormalTexture(fhCanvas, 3.4, 1, 1),
    rimMap: finalizeTexture(rCanvas, true, 1, 1),
    rimNormalMap: heightCanvasToNormalTexture(rhCanvas, 2.2, 1, 1),
  };
}

function createBottleCapFaceTex(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#c62828';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = '#fff5f5';
  ctx.lineWidth = 14;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(256 + Math.cos(a) * 145, 256 + Math.sin(a) * 145);
    ctx.lineTo(256 + Math.cos(a) * 256, 256 + Math.sin(a) * 256);
    ctx.stroke();
  }
  ctx.fillStyle = '#a31616';
  ctx.beginPath();
  ctx.arc(256, 256, 178, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffe082';
  ctx.lineWidth = 10;
  ctx.stroke();
  drawMouseLogo(ctx, 256, 210, 44, '#ffe082', '#a31616');
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 56px "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ROLLY', 256, 305);
  return finalizeTexture(canvas, true, 1, 1);
}

function createCookieTinFaceTex(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  const g = ctx.createRadialGradient(200, 180, 20, 256, 256, 256);
  g.addColorStop(0, '#3b82f6');
  g.addColorStop(0.7, '#1d4ed8');
  g.addColorStop(1, '#1e3a8a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 16;
  ctx.setLineDash([28, 16]);
  ctx.beginPath();
  ctx.arc(256, 256, 210, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  drawMouseLogo(ctx, 256, 256, 62, '#fde047', '#1e3a8a');
  return finalizeTexture(canvas, true, 1, 1);
}

function createWallRideTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#996436';
  ctx.fillRect(0, 0, 512, 256);
  for (let x = -128; x < 640; x += 96) {
    ctx.fillStyle = '#ebb314';
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 42, 0);
    ctx.lineTo(x + 104, 128);
    ctx.lineTo(x + 42, 256);
    ctx.lineTo(x, 256);
    ctx.lineTo(x + 62, 128);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = '#a81c1c';
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, 494, 238);
  ctx.fillStyle = '#6c250e';
  ctx.font = '900 34px "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('WALL-RIDE >>>', 256, 224);
  return finalizeTexture(canvas, true, 2, 1);
}

function createBoostTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#a47446';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#0d9668';
  ctx.beginPath();
  ctx.moveTo(128, 18);
  ctx.lineTo(222, 178);
  ctx.lineTo(128, 134);
  ctx.lineTo(34, 178);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fae074';
  ctx.beginPath();
  ctx.moveTo(128, 56);
  ctx.lineTo(188, 162);
  ctx.lineTo(128, 132);
  ctx.lineTo(68, 162);
  ctx.closePath();
  ctx.fill();
  return finalizeTexture(canvas, true, 1, 2);
}

function createMouseCrateTexture(stampColor: 'red' | 'blue'): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#dec8a6';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#b4946a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 85);
  ctx.lineTo(256, 85);
  ctx.moveTo(0, 170);
  ctx.lineTo(256, 170);
  ctx.stroke();
  ctx.strokeStyle = '#8b5e36';
  ctx.lineWidth = 24;
  ctx.strokeRect(12, 12, 232, 232);
  const ink = stampColor === 'red' ? '#c92a2a' : '#1d4ed8';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 7;
  ctx.strokeRect(58, 58, 140, 140);
  drawMouseLogo(ctx, 128, 132, 42, ink, '#dec8a6');
  return finalizeTexture(canvas, true, 1, 1);
}

// ============================================================================
// 3. SEAMLESS LATHE-BEVELED WHEEL MESH (Waxy Clearcoat Cheese!)
// ============================================================================

export function buildWheelMesh(spec: WheelSpec): THREE.Group {
  const group = new THREE.Group();

  if (spec.id === 'donut') {
    const dough = new THREE.Mesh(
      new THREE.TorusGeometry(spec.radius * 0.68, spec.radius * 0.31, 22, 44),
      new THREE.MeshPhysicalMaterial({ color: '#c87e34', roughness: 0.72, sheen: 0.25 })
    );
    dough.rotation.y = Math.PI / 2;
    dough.castShadow = true;
    dough.receiveShadow = true;
    group.add(dough);

    const frosting = new THREE.Mesh(
      new THREE.TorusGeometry(spec.radius * 0.69, spec.radius * 0.27, 18, 40),
      new THREE.MeshPhysicalMaterial({
        color: '#ef86a9',
        roughness: 0.22,
        clearcoat: 0.72,
        clearcoatRoughness: 0.18,
      })
    );
    frosting.rotation.y = Math.PI / 2;
    frosting.scale.set(1, 1, 1.12);
    frosting.castShadow = true;
    group.add(frosting);

    const sprinkleColors = ['#fde047', '#38bdf8', '#4ade80', '#ffffff', '#ef4444'];
    const sprinkleGeo = new THREE.CapsuleGeometry(0.03, 0.1, 4, 8);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const side = i % 2 === 0 ? 1 : -1;
      const m = new THREE.Mesh(
        sprinkleGeo,
        new THREE.MeshPhysicalMaterial({
          color: sprinkleColors[i % sprinkleColors.length],
          roughness: 0.24,
          clearcoat: 0.5,
        })
      );
      m.position.set(
        side * spec.radius * 0.25,
        Math.sin(a) * spec.radius * 0.69,
        Math.cos(a) * spec.radius * 0.69
      );
      m.rotation.set(a + 0.4, 0.3, 0.8);
      group.add(m);
    }
    return group;
  }

  // Smooth continuous rounded-bevel wheel profile via LatheGeometry (axis = Y -> rotateZ PI/2 to X)
  const R = spec.radius;
  const halfT = spec.thickness / 2;
  const bevel = Math.min(0.11, spec.thickness * 0.22);
  const faceR = R - bevel * 0.92;

  const profile: THREE.Vector2[] = [];
  // Bottom shoulder curve
  for (let i = 0; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2); // 0 -> PI/2
    profile.push(
      new THREE.Vector2(faceR + Math.sin(a) * bevel * 0.92, -halfT + (1 - Math.cos(a)) * bevel)
    );
  }
  // Top shoulder curve
  for (let i = 0; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    profile.push(
      new THREE.Vector2(faceR + Math.cos(a) * bevel * 0.92, halfT - bevel + Math.sin(a) * bevel)
    );
  }

  let rimMat: THREE.Material;
  let faceMat: THREE.Material;

  if (spec.id === 'rolly_cheese' || spec.id === 'red_wax_cheese') {
    const texSet = createRollyCheeseTextures(spec.id === 'red_wax_cheese');
    rimMat = new THREE.MeshPhysicalMaterial({
      map: texSet.rimMap,
      normalMap: texSet.rimNormalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: spec.id === 'red_wax_cheese' ? 0.3 : 0.4,
      clearcoat: 0.46,
      clearcoatRoughness: 0.26,
      metalness: 0.02,
    });
    faceMat = new THREE.MeshPhysicalMaterial({
      map: texSet.faceMap,
      normalMap: texSet.faceNormalMap,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughness: 0.46,
      clearcoat: 0.26,
      clearcoatRoughness: 0.38,
      metalness: 0.02,
    });
  } else if (spec.id === 'bottle_cap') {
    rimMat = new THREE.MeshPhysicalMaterial({
      color: '#a91c1c',
      roughness: 0.24,
      metalness: 0.78,
      clearcoat: 0.5,
    });
    faceMat = new THREE.MeshPhysicalMaterial({
      map: createBottleCapFaceTex(),
      roughness: 0.28,
      metalness: 0.55,
      clearcoat: 0.4,
    });
  } else {
    rimMat = new THREE.MeshPhysicalMaterial({
      color: '#1d4ed8',
      roughness: 0.2,
      metalness: 0.86,
      clearcoat: 0.45,
    });
    faceMat = new THREE.MeshPhysicalMaterial({
      map: createCookieTinFaceTex(),
      roughness: 0.25,
      metalness: 0.68,
      clearcoat: 0.4,
    });
  }

  const latheRim = new THREE.Mesh(new THREE.LatheGeometry(profile, 48), rimMat);
  latheRim.rotation.z = Math.PI / 2;
  latheRim.castShadow = true;
  latheRim.receiveShadow = true;
  group.add(latheRim);

  // Solid inner shadow-caster cylinder tucked inside the lathe so the wheel casts a full solid shadow
  const shadowCore = new THREE.Mesh(
    new THREE.CylinderGeometry(faceR - 0.01, faceR - 0.01, spec.thickness - 0.04, 36),
    faceMat
  );
  shadowCore.rotation.z = Math.PI / 2;
  shadowCore.castShadow = true;
  shadowCore.receiveShadow = true;
  group.add(shadowCore);

  // Seamless inset flat embossed face discs
  const faceGeo = new THREE.CircleGeometry(faceR + 0.008, 48);
  const rightFace = new THREE.Mesh(faceGeo, faceMat);
  rightFace.rotation.y = Math.PI / 2;
  rightFace.position.x = halfT;
  rightFace.castShadow = true;
  rightFace.receiveShadow = true;

  const leftFace = new THREE.Mesh(faceGeo, faceMat);
  leftFace.rotation.y = -Math.PI / 2;
  leftFace.position.x = -halfT;
  leftFace.castShadow = true;
  leftFace.receiveShadow = true;

  group.add(leftFace, rightFace);

  if (spec.id === 'bottle_cap') {
    const notchGeo = new THREE.BoxGeometry(spec.thickness * 0.88, 0.05, 0.07);
    const notchMat = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      roughness: 0.28,
      metalness: 0.65,
    });
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const n = new THREE.Mesh(notchGeo, notchMat);
      n.position.set(0, Math.sin(a) * R, Math.cos(a) * R);
      n.rotation.x = -a;
      group.add(n);
    }
  }

  return group;
}

// ============================================================================
// 4. VELVETY PLUSH CREAM-WHITE CHIBI ROLLY MOUSE
// ============================================================================

export interface RollyMouseRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftFoot: THREE.Mesh;
  rightFoot: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  scarfTails: THREE.Group;
  leftEar: THREE.Group;
  rightEar: THREE.Group;
  tail: THREE.Group;
  chefHat: THREE.Group;
}

export function buildRollyMouseMesh(showChefHat: boolean): RollyMouseRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Soft velvet plush sheen matching Blender/Pixar vinyl-plush look!
  const creamFur = new THREE.MeshPhysicalMaterial({
    color: '#ece3d8',
    roughness: 0.84,
    metalness: 0.0,
    sheen: 0.85,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color('#fff5e6'),
  });
  const peachPink = new THREE.MeshPhysicalMaterial({
    color: '#eba098',
    roughness: 0.5,
    sheen: 0.35,
    sheenColor: new THREE.Color('#ffd8d2'),
  });
  const nosePink = new THREE.MeshPhysicalMaterial({
    color: '#e57b83',
    roughness: 0.25,
    clearcoat: 0.35,
  });
  const scarfRed = new THREE.MeshPhysicalMaterial({
    color: '#d92b2b',
    roughness: 0.9,
    sheen: 0.55,
    sheenColor: new THREE.Color('#ff8a8a'),
  });
  const scarfStripe = new THREE.MeshStandardMaterial({
    color: '#f7f3ee',
    roughness: 0.86,
  });
  const eyeDark = new THREE.MeshStandardMaterial({
    color: '#181412',
    roughness: 0.08,
    metalness: 0.05,
  });
  const catchlight = new THREE.MeshBasicMaterial({ color: '#ffffff' });

  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.285, 24, 20), creamFur);
  torso.scale.set(0.96, 1.04, 0.94);
  torso.position.set(0, 0.31, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.305, 26, 22), creamFur);
  head.position.set(0, 0.72, -0.05);
  head.scale.set(1.04, 0.96, 0.98);
  head.castShadow = true;
  head.receiveShadow = true;
  bodyGroup.add(head);

  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), creamFur);
  snout.scale.set(1.05, 0.78, 1.25);
  snout.position.set(0, 0.65, -0.34);
  bodyGroup.add(snout);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 12), nosePink);
  nose.scale.set(1.15, 0.88, 0.9);
  nose.position.set(0, 0.67, -0.47);
  bodyGroup.add(nose);

  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 12), eyeDark);
    eye.position.set(sx * 0.12, 0.74, -0.32);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 8), catchlight);
    glint.position.set(sx * 0.105, 0.76, -0.365);
    bodyGroup.add(eye, glint);
  }

  const makeEar = (sx: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(sx * 0.25, 0.98, -0.02);
    g.rotation.z = -sx * 0.22;
    g.rotation.y = sx * 0.18;

    const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.068, 26), creamFur);
    outer.rotation.x = Math.PI / 2;
    outer.castShadow = true;
    outer.receiveShadow = true;

    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.072, 24), peachPink);
    inner.rotation.x = Math.PI / 2;
    inner.position.z = -0.008;
    g.add(outer, inner);
    return g;
  };
  const leftEar = makeEar(-1);
  const rightEar = makeEar(1);
  bodyGroup.add(leftEar, rightEar);

  // Thicker cozy knitted red scarf + back knot + white-striped tails
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.068, 14, 28), scarfRed);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.52, -0.02);
  collar.castShadow = true;
  collar.receiveShadow = true;
  bodyGroup.add(collar);

  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), scarfRed);
  knot.scale.set(1.25, 0.95, 0.85);
  knot.position.set(0, 0.5, 0.195);
  knot.castShadow = true;
  bodyGroup.add(knot);

  const scarfTails = new THREE.Group();
  scarfTails.position.set(0, 0.5, 0.2);

  const tailAMesh = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.28, 0.048), scarfRed);
  tailAMesh.position.set(-0.07, -0.11, 0.035);
  tailAMesh.rotation.z = -0.22;
  tailAMesh.rotation.x = 0.28;
  tailAMesh.castShadow = true;
  const stripeA = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.042, 0.052), scarfStripe);
  stripeA.position.set(-0.092, -0.19, 0.06);
  stripeA.rotation.z = -0.22;
  stripeA.rotation.x = 0.28;

  const tailBMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 0.044), scarfRed);
  tailBMesh.position.set(0.06, -0.08, 0.05);
  tailBMesh.rotation.z = 0.28;
  tailBMesh.rotation.x = 0.36;
  tailBMesh.castShadow = true;
  const stripeB = new THREE.Mesh(new THREE.BoxGeometry(0.104, 0.038, 0.048), scarfStripe);
  stripeB.position.set(0.082, -0.145, 0.076);
  stripeB.rotation.z = 0.28;
  stripeB.rotation.x = 0.36;

  scarfTails.add(tailAMesh, stripeA, tailBMesh, stripeB);
  bodyGroup.add(scarfTails);

  // Relaxed downward-angled balancing arms (natural chibi pose, not stiff T-pose!)
  const makeArm = (sx: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(sx * 0.22, 0.39, -0.02);
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.16, 6, 12), creamFur);
    sleeve.rotation.z = sx * 0.72;
    sleeve.position.set(sx * 0.085, -0.085, 0);
    sleeve.castShadow = true;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 10), peachPink);
    hand.position.set(sx * 0.155, -0.16, -0.01);
    g.add(sleeve, hand);
    return g;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  bodyGroup.add(leftArm, rightArm);

  const footGeo = new THREE.SphereGeometry(0.075, 12, 10);
  footGeo.scale(0.85, 0.55, 1.45);
  const leftFoot = new THREE.Mesh(footGeo, peachPink);
  leftFoot.position.set(-0.12, 0.04, 0);
  leftFoot.castShadow = true;
  const rightFoot = new THREE.Mesh(footGeo, peachPink);
  rightFoot.position.set(0.12, 0.04, 0);
  rightFoot.castShadow = true;
  bodyGroup.add(leftFoot, rightFoot);

  // Slim smooth curved pink mouse tail
  const tail = new THREE.Group();
  tail.position.set(0, 0.2, 0.24);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.04, 0.01, 0.22),
    new THREE.Vector3(0.16, 0.1, 0.42),
    new THREE.Vector3(0.24, 0.21, 0.58),
  ]);
  const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.021, 8, false), peachPink);
  tailMesh.castShadow = true;
  tail.add(tailMesh);
  bodyGroup.add(tail);

  const chefHat = new THREE.Group();
  chefHat.position.set(0, 1.0, -0.05);
  const hatMat = new THREE.MeshPhysicalMaterial({ color: '#f8f5f0', roughness: 0.72, sheen: 0.5 });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.15, 0.14, 16), hatMat);
  band.position.y = 0.05;
  const p1 = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), hatMat);
  p1.position.set(-0.08, 0.19, 0);
  const p2 = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), hatMat);
  p2.position.set(0, 0.24, 0);
  const p3 = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), hatMat);
  p3.position.set(0.08, 0.19, 0);
  chefHat.add(band, p1, p2, p3);
  chefHat.rotation.z = -0.1;
  chefHat.visible = showChefHat;
  bodyGroup.add(chefHat);

  return {
    root,
    bodyGroup,
    leftFoot,
    rightFoot,
    leftArm,
    rightArm,
    scarfTails,
    leftEar,
    rightEar,
    tail,
    chefHat,
  };
}

// ============================================================================
// 5. SKY DOME, GOLDEN-HOUR IBL ENV SCENE, VOLUMETRIC FBM CLOUDS & CONTACT SHADOW
// ============================================================================

function buildSkyDome(topHex: string, horizonHex: string, hdrSunBoost = 1.0): THREE.Mesh {
  const geo = new THREE.SphereGeometry(240, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(topHex) },
      uHorizonColor: { value: new THREE.Color(horizonHex) },
      uBottomColor: { value: new THREE.Color('#c8d2e2') },
      uSunDir: { value: new THREE.Vector3(0.76, 0.45, 0.38).normalize() },
      uSunBoost: { value: hdrSunBoost },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uBottomColor;
      uniform vec3 uSunDir;
      uniform float uSunBoost;
      varying vec3 vWorldDir;
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = d.y;
        vec3 col = h >= 0.0
          ? mix(uHorizonColor, uTopColor, pow(clamp(h * 2.4, 0.0, 1.0), 0.56))
          : mix(uHorizonColor, uBottomColor, clamp(-h * 2.8, 0.0, 1.0));
        float sunAmt = max(dot(d, uSunDir), 0.0);
        col += vec3(1.0, 0.86, 0.62) * pow(sunAmt, 9.0) * 0.28 * uSunBoost;
        col += vec3(1.0, 0.94, 0.82) * pow(sunAmt, 110.0) * 0.85 * uSunBoost;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.noAO = true;
  return mesh;
}

/**
 * Lightweight golden-hour sky + warm cedar ground bounce scene baked via PMREMGenerator
 * so every surface gets natural sky-blue shadow fill and warm golden specular highlights.
 */
export function createSkyEnvironmentScene(level: LevelDef): THREE.Scene {
  const envScene = new THREE.Scene();
  envScene.add(buildSkyDome(level.skyTopColor, level.skyHorizonColor, 3.2));

  // Warm cedar ground bounce hemisphere underneath
  const bounce = new THREE.Mesh(
    new THREE.SphereGeometry(80, 16, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#78502e', side: THREE.BackSide })
  );
  envScene.add(bounce);
  return envScene;
}

/** Soft radial contact-occlusion shadow blob beneath the rolling wheel */
export function buildContactShadowMesh(): THREE.Mesh {
  const [canvas, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(38, 20, 8, 0.62)');
  g.addColorStop(0.45, 'rgba(48, 26, 10, 0.26)');
  g.addColorStop(1, 'rgba(48, 26, 10, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 1.25),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.userData.noAO = true;
  return mesh;
}

function buildVolumetricCloudSea(
  level: LevelDef
): { mesh: THREE.Mesh; uniforms: { uTime: { value: number } } } {
  const uniforms = {
    uTime: { value: 0 },
    uCloudLit: { value: new THREE.Color('#fbf9f5') },
    uCloudShadow: { value: new THREE.Color('#9fb0c9').lerp(new THREE.Color(level.fogColor), 0.2) },
    uHorizon: { value: new THREE.Color(level.skyHorizonColor) },
    uSunColor: { value: new THREE.Color(level.sunColor) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: false,
    depthWrite: true,
    vertexShader: `
      varying vec2 vUv;
      varying float vDist;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDist = length(wp.xz - cameraPosition.xz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uCloudLit;
      uniform vec3 uCloudShadow;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      varying vec2 vUv;
      varying float vDist;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p = p * 2.05 + vec2(13.7, 29.3);
          a *= 0.5;
        }
        return v;
      }
      void main() {
        vec2 p = vUv * 20.0 + vec2(uTime * 0.06, uTime * 0.025);
        float base = fbm(p * 0.58);
        float detail = fbm(p * 1.45 + vec2(4.2, -7.1));
        float d = base * 0.72 + detail * 0.28;
        float dSun = fbm((p + normalize(vec2(0.8, 0.42)) * 0.55) * 0.58) * 0.72
                   + fbm((p + normalize(vec2(0.8, 0.42)) * 0.55) * 1.45 + vec2(4.2, -7.1)) * 0.28;
        float lit = clamp((d - dSun) * 3.8 + 0.52, 0.0, 1.0);
        float puff = smoothstep(0.24, 0.78, d);
        vec3 col = mix(uCloudShadow, uCloudLit, lit * 0.65 + puff * 0.35);
        col += uSunColor * pow(max(lit * puff, 0.0), 2.2) * 0.12;
        float fogT = smoothstep(75.0, 215.0, vDist);
        col = mix(col, uHorizon, fogT);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(480, 480), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, level.cloudY, -65);
  mesh.userData.noAO = true;
  return { mesh, uniforms };
}

function buildProp(prop: PropDef, flamesOut: THREE.Mesh[]): THREE.Group {
  const g = new THREE.Group();
  g.position.set(...prop.pos);
  if (prop.rotY) g.rotation.y = prop.rotY;
  if (prop.scale) g.scale.setScalar(prop.scale);

  if (prop.kind === 'torch') {
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.08, 1.85, 10),
      new THREE.MeshStandardMaterial({ color: '#563016', roughness: 0.82 })
    );
    post.position.y = 0.92;
    post.castShadow = true;

    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.085, 0.2, 10),
      new THREE.MeshStandardMaterial({ color: '#38302a', roughness: 0.42, metalness: 0.72 })
    );
    cup.position.y = 1.88;

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.34, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.35, 0.38) })
    );
    flame.position.y = 2.12;
    flame.userData.noAO = true;
    flamesOut.push(flame);

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 8, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.95, 0.25) })
    );
    core.position.y = 2.02;
    core.userData.noAO = true;

    g.add(post, cup, core, flame);
  } else if (prop.kind === 'crate') {
    const tex = createMouseCrateTexture(prop.stampColor ?? 'red');
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 1.0, 1.0),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.74 })
    );
    crate.position.y = 0.5;
    crate.castShadow = true;
    crate.receiveShadow = true;
    g.add(crate);
  } else if (prop.kind === 'cone') {
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.06, 0.46),
      new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.48 })
    );
    base.position.y = 0.03;
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.56, 12),
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.4 })
    );
    cone.position.y = 0.31;
    cone.castShadow = true;
    const stripe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.125, 0.13, 12),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 })
    );
    stripe.position.y = 0.33;
    g.add(base, cone, stripe);
  } else if (prop.kind === 'hurdle') {
    const legMat = new THREE.MeshStandardMaterial({ color: '#563016', roughness: 0.76 });
    for (const sx of [-1.2, 1.2]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.65, 0.24), legMat);
      leg.position.set(sx, 0.32, 0);
      leg.castShadow = true;
      g.add(leg);
    }
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(2.65, 0.18, 0.14),
      new THREE.MeshStandardMaterial({ color: '#ebb314', roughness: 0.34 })
    );
    bar.position.y = 0.52;
    bar.castShadow = true;
    g.add(bar);
  }
  return g;
}

function buildCheeseWedge(): THREE.Group {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.arc(0, 0, 0.48, -0.45, 0.45, false);
  shape.lineTo(0, 0);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  geo.center();
  const mat = new THREE.MeshPhysicalMaterial({
    color: '#f2b824',
    emissive: '#c47400',
    emissiveIntensity: 0.14,
    roughness: 0.38,
    clearcoat: 0.35,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  g.add(mesh);

  const holeMat = new THREE.MeshStandardMaterial({ color: '#b0640c', roughness: 0.68 });
  const h1 = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), holeMat);
  h1.position.set(0.06, 0.05, 0.12);
  const h2 = h1.clone();
  h2.position.set(0.06, 0.05, -0.12);
  const h3 = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), holeMat);
  h3.position.set(-0.08, -0.05, 0.12);
  g.add(h1, h2, h3);

  return g;
}

function buildGantryArch(pos: [number, number, number]): { group: THREE.Group; halo: THREE.Mesh } {
  const g = new THREE.Group();
  g.position.set(pos[0], pos[1] - 0.8, pos[2]);

  const whiteMat = new THREE.MeshStandardMaterial({ color: '#f5f2ed', roughness: 0.5 });
  const redMat = new THREE.MeshStandardMaterial({ color: '#cf2424', roughness: 0.46 });
  const goldMat = new THREE.MeshPhysicalMaterial({
    color: '#f0b216',
    emissive: '#995000',
    emissiveIntensity: 0.18,
    roughness: 0.28,
    metalness: 0.55,
    clearcoat: 0.4,
  });

  for (const sx of [-3.3, 3.3]) {
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.72, 0.38),
        i % 2 === 0 ? whiteMat : redMat
      );
      seg.position.set(sx, 0.36 + i * 0.72, 0);
      seg.castShadow = true;
      seg.receiveShadow = true;
      g.add(seg);
    }
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 12), goldMat);
    finial.position.set(sx, 4.5, 0);
    g.add(finial);

    const ropeCurve = new THREE.LineCurve3(
      new THREE.Vector3(sx, 4.15, 0),
      new THREE.Vector3(sx + Math.sign(sx) * 2.1, 0.05, 0.3)
    );
    const rope = new THREE.Mesh(
      new THREE.TubeGeometry(ropeCurve, 1, 0.032, 6, false),
      new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.7 })
    );
    g.add(rope);
  }

  for (let i = 0; i < 7; i++) {
    const x = -2.88 + i * 0.96;
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, 0.36, 0.36),
      i % 2 === 0 ? redMat : whiteMat
    );
    beam.position.set(x, 4.15, 0);
    beam.castShadow = true;
    g.add(beam);
  }

  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.24, 24), goldMat);
  badge.rotation.x = Math.PI / 2;
  badge.position.set(0, 4.2, 0.08);
  g.add(badge);

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(1.9, 0.09, 12, 40),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.18, 0.36) })
  );
  halo.position.set(0, 2.0, 0);
  halo.userData.noAO = true;
  g.add(halo);

  return { group: g, halo };
}

export interface BuiltEnvironment {
  group: THREE.Group;
  checkpointFlags: THREE.Mesh[];
  goalHalo: THREE.Mesh;
  cloudUniforms: { uTime: { value: number } };
  torchFlames: THREE.Mesh[];
  collectibleMeshes: THREE.Group[];
}

export function buildEnvironmentGroup(level: LevelDef): BuiltEnvironment {
  const group = new THREE.Group();

  // 1. Pastel golden-hour sky dome
  group.add(buildSkyDome(level.skyTopColor, level.skyHorizonColor, 1.0));

  // 2. Volumetric-style seamless FBM cumulus cloud sea (no hard oval blob mounds!)
  const cloudSea = buildVolumetricCloudSea(level);
  group.add(cloudSea.mesh);

  // 3. Handcrafted 3-Tier Overhanging Floating Decks!
  const yellowTrimMat = new THREE.MeshStandardMaterial({
    color: '#f6c61c',
    roughness: 0.34,
    metalness: 0.03,
  });
  const mahogany1 = new THREE.MeshStandardMaterial({ color: '#784927', roughness: 0.74 });
  const mahogany2 = new THREE.MeshStandardMaterial({ color: '#61381c', roughness: 0.8 });
  const mahogany3 = new THREE.MeshStandardMaterial({ color: '#4d2b15', roughness: 0.85 });

  const wallRideTex = createWallRideTexture();
  const boostTex = createBoostTexture();

  for (const p of level.platforms) {
    const platGroup = new THREE.Group();
    platGroup.position.set(p.pos[0], p.pos[1], p.pos[2]);
    if (p.rot) platGroup.rotation.set(p.rot[0], p.rot[1], p.rot[2]);

    const [sx, sy, sz] = p.size;

    if (p.kind === 'wall_ride') {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(sx, sy, sz),
        new THREE.MeshStandardMaterial({ map: wallRideTex, roughness: 0.42 })
      );
      m.castShadow = true;
      m.receiveShadow = true;
      platGroup.add(m);
    } else if (p.kind === 'hazard') {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(sx, sy, sz),
        new THREE.MeshStandardMaterial({
          color: '#dc2626',
          emissive: '#991b1b',
          emissiveIntensity: 0.25,
          roughness: 0.35,
        })
      );
      m.castShadow = true;
      m.receiveShadow = true;
      platGroup.add(m);
    } else {
      const rx = Math.max(1, sx / 4.2);
      const rz = Math.max(1, sz / 4.8);
      const oak = createOakPlankPBR(rx, rz);

      // Overhanging honey-oak plank top (casts real shadow onto yellow trim strip!)
      const topH = Math.min(0.28, sy * 0.32);
      const topMat =
        p.kind === 'boost'
          ? new THREE.MeshStandardMaterial({ map: boostTex, roughness: 0.32 })
          : p.kind === 'ramp'
            ? new THREE.MeshStandardMaterial({ color: '#e2a31b', roughness: 0.38 })
            : new THREE.MeshStandardMaterial({
                map: oak.map,
                normalMap: oak.normalMap,
                normalScale: new THREE.Vector2(0.55, 0.55),
                roughnessMap: oak.roughnessMap,
                roughness: 0.9,
                metalness: 0.02,
              });

      const topSlab = new THREE.Mesh(new THREE.BoxGeometry(sx, topH, sz), topMat);
      topSlab.position.y = sy / 2 - topH / 2;
      topSlab.castShadow = true;
      topSlab.receiveShadow = true;
      platGroup.add(topSlab);

      // Bright golden-yellow trim tucked 0.18 inside oak overhang
      const trimH = Math.min(0.16, sy * 0.2);
      const trimSlab = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(0.5, sx - 0.36), trimH, Math.max(0.5, sz - 0.36)),
        yellowTrimMat
      );
      trimSlab.position.y = sy / 2 - topH - trimH / 2;
      trimSlab.castShadow = true;
      trimSlab.receiveShadow = true;
      platGroup.add(trimSlab);

      // 3 stepped dark-mahogany architectural timber beams underneath
      const apronH = Math.max(0.28, sy - topH - trimH);
      const apron = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(0.5, sx - 0.56), apronH, Math.max(0.5, sz - 0.56)),
        mahogany1
      );
      apron.position.y = -sy / 2 + apronH / 2;
      apron.castShadow = true;
      apron.receiveShadow = true;
      platGroup.add(apron);

      const step2 = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(1.0, sx - 1.35), 0.26, Math.max(1.0, sz - 1.35)),
        mahogany2
      );
      step2.position.y = -sy / 2 - 0.13;
      platGroup.add(step2);

      const step3 = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(1.0, sx - 2.2), 0.24, Math.max(1.0, sz - 2.2)),
        mahogany3
      );
      step3.position.y = -sy / 2 - 0.38;
      platGroup.add(step3);
    }

    group.add(platGroup);
  }

  // 4. Props
  const torchFlames: THREE.Mesh[] = [];
  for (const prop of level.props) {
    group.add(buildProp(prop, torchFlames));
  }

  // 5. Checkpoints
  const checkpointFlags: THREE.Mesh[] = [];
  const poleMat = new THREE.MeshStandardMaterial({ color: '#563016', roughness: 0.72 });
  for (const cp of level.checkpoints) {
    const cg = new THREE.Group();
    cg.position.set(cp.pos[0] + 2.5, cp.pos[1] - 0.85, cp.pos[2]);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.0, 8), poleMat);
    pole.position.y = 1.5;
    pole.castShadow = true;
    const flag = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.68, 0.08),
      new THREE.MeshStandardMaterial({ color: '#ebb314', roughness: 0.44 })
    );
    flag.position.set(-0.58, 2.55, 0);
    flag.castShadow = true;
    cg.add(pole, flag);
    group.add(cg);
    checkpointFlags.push(flag);
  }

  // 6. Floating spinning 3D Swiss cheese wedges
  const collectibleMeshes: THREE.Group[] = [];
  for (const pos of level.collectibles) {
    const wedge = buildCheeseWedge();
    wedge.position.set(...pos);
    group.add(wedge);
    collectibleMeshes.push(wedge);
  }

  // 7. Candy-striped Finish Gantry Arch
  const gantry = buildGantryArch(level.goalPos);
  group.add(gantry.group);

  return {
    group,
    checkpointFlags,
    goalHalo: gantry.halo,
    cloudUniforms: cloudSea.uniforms,
    torchFlames,
    collectibleMeshes,
  };
}
