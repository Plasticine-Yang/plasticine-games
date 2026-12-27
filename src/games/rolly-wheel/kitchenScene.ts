import * as THREE from 'three';
import { MeshPhysicalNodeMaterial } from 'three/webgpu';
import {
  abs,
  atan,
  clamp,
  color,
  cos,
  dot,
  float,
  floor,
  Fn,
  fract,
  length,
  max,
  mix,
  normalView,
  positionLocal,
  positionViewDirection,
  pow,
  sin,
  smoothstep,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import type { KitchenPalette, LevelDef, PlatformDef } from './types';
import { loadGlbAsset } from './assetLoader';
import { evalPlatformPose } from './platformMotion';
import {
  buildCheeseWedge,
  buildGantryArch,
  buildProp,
  createOakPlankPBR,
  finalizeTexture,
  heightCanvasToNormalTexture,
  makeCanvas,
  mulberry32,
  type BuiltEnvironment,
} from './meshes';

const DEFAULT_KITCHEN_STYLE: KitchenPalette = {
  liquidDeep: '#281c0f',
  liquidMid: '#8a6532',
  liquidBright: '#e8c474',
  liquidFoam: '#eadec4',
  liquidSplashColor: '#d8a359',
  wallTop: '#6a523e',
  wallMid: '#927356',
  wallBottom: '#4c3829',
  hemiSky: '#fff0d6',
  hemiGround: '#543c29',
  hemiIntensity: 1.0,
  lanternColor: '#ffbd73',
  hasPorcelainBasin: true,
  basinCenter: [0, 0, -24],
  basinOuterRadius: 22,
  basinInnerRadius: 15.8,
  hallLayout: 'circular',
};

function colorToHex(c: THREE.Color): string {
  return `#${c.getHexString()}`;
}

function rgbaOf(c: THREE.Color, alpha: number): string {
  const r = Math.round(THREE.MathUtils.clamp(c.r, 0, 1) * 255);
  const g = Math.round(THREE.MathUtils.clamp(c.g, 0, 1) * 255);
  const b = Math.round(THREE.MathUtils.clamp(c.b, 0, 1) * 255);
  return `rgba(${r},${g},${b},${alpha})`;
}

// ============================================================================
// PROCEDURAL KITCHEN PBR TEXTURES
// ============================================================================

function createPorcelainGlazeMaps(): {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const S = 512;
  const rng = mulberry32(314159);
  const [aC, a] = makeCanvas(S, S);
  const [hC, h] = makeCanvas(S, S);
  const [rC, r] = makeCanvas(S, S);

  a.fillStyle = '#f2ece2';
  a.fillRect(0, 0, S, S);
  h.fillStyle = '#808080';
  h.fillRect(0, 0, S, S);
  r.fillStyle = '#383838'; // ~0.22 glossy porcelain glaze
  r.fillRect(0, 0, S, S);

  const grooves: Array<[number, number, number]> = [
    [0.18, 0.012, -24],
    [0.34, 0.009, -18],
    [0.52, 0.014, -28],
    [0.72, 0.01, -18],
    [0.88, 0.012, -22],
  ];
  for (const [vt, width, depth] of grooves) {
    const cy = Math.floor(vt * S);
    const halfW = Math.max(2, Math.floor(width * S));
    for (let dy = -halfW; dy <= halfW; dy++) {
      const y = (cy + dy + S) % S;
      const t = Math.cos((dy / halfW) * Math.PI * 0.5);
      const shade = Math.round(depth * t);
      a.fillStyle = shade < 0 ? `rgba(182, 166, 146, ${(-shade / 255) * 1.9})` : 'rgba(255,252,246,0.12)';
      a.fillRect(0, y, S, 1);
      const hv = Math.max(0, Math.min(255, 128 + shade * 2));
      h.fillStyle = `rgb(${hv},${hv},${hv})`;
      h.fillRect(0, y, S, 1);
      const rv = Math.max(38, Math.min(110, 58 - shade));
      r.fillStyle = `rgb(${rv},${rv},${rv})`;
      r.fillRect(0, y, S, 1);
    }
  }

  for (let i = 0; i < 2400; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const size = 1 + rng() * 2.5;
    a.fillStyle = rng() > 0.5 ? 'rgba(255,253,248,0.08)' : 'rgba(196,180,160,0.06)';
    a.fillRect(x, y, size * 2.4, size);
    const rv = Math.round(48 + rng() * 26);
    r.fillStyle = `rgba(${rv},${rv},${rv},0.22)`;
    r.fillRect(x, y, size * 3.0, size);
  }

  return {
    albedoMap: finalizeTexture(aC, true, 6, 1),
    normalMap: heightCanvasToNormalTexture(hC, 1.4, 6, 1),
    roughnessMap: finalizeTexture(rC, false, 6, 1),
  };
}

function createPlasterWallMaps(
  ks: KitchenPalette,
  repeatX = 8,
  repeatY = 2
): {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const S = 512;
  const rng = mulberry32(88421);
  const [aC, a] = makeCanvas(S, S);
  const [hC, h] = makeCanvas(S, S);

  const topCol = new THREE.Color(ks.wallTop);
  const midCol = new THREE.Color(ks.wallMid);
  const botCol = new THREE.Color(ks.wallBottom);
  const midLow = midCol.clone().lerp(botCol, 0.42);
  const mortarCol = botCol.clone().multiplyScalar(0.45);
  const highlightCol = midCol.clone().lerp(new THREE.Color('#fff4e2'), 0.35);

  const grad = a.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0.0, colorToHex(topCol));
  grad.addColorStop(0.45, colorToHex(midCol));
  grad.addColorStop(0.82, colorToHex(midLow));
  grad.addColorStop(1.0, colorToHex(botCol));
  a.fillStyle = grad;
  a.fillRect(0, 0, S, S);

  h.fillStyle = '#808080';
  h.fillRect(0, 0, S, S);

  // Subtle ashlar stone masonry courses
  const rows = 8;
  const rh = S / rows;
  for (let row = 0; row < rows; row++) {
    const y0 = row * rh;
    a.fillStyle = rgbaOf(mortarCol, 0.34);
    a.fillRect(0, y0, S, 2.6);
    h.fillStyle = '#484848';
    h.fillRect(0, y0, S, 3.2);

    const cols = 4;
    const cw = S / cols;
    const offset = (row % 2) * (cw * 0.5);
    for (let col = 0; col <= cols; col++) {
      const x0 = (col * cw + offset) % S;
      const tint = (rng() - 0.5) * 14;
      a.fillStyle = tint > 0 ? rgbaOf(highlightCol, 0.06) : rgbaOf(mortarCol, 0.12);
      a.fillRect(x0, y0 + 2, cw - 2, rh - 3);
      a.fillStyle = rgbaOf(mortarCol, 0.28);
      a.fillRect(x0, y0, 2.2, rh);
      h.fillStyle = '#525252';
      h.fillRect(x0, y0, 2.8, rh);
    }
  }

  // Aged plaster troweling marks
  for (let i = 0; i < 1800; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const w = 6 + rng() * 24;
    const ht = 2 + rng() * 8;
    a.fillStyle = rng() > 0.5 ? rgbaOf(highlightCol, 0.045) : rgbaOf(mortarCol, 0.06);
    a.fillRect(x, y, w, ht);
    const hv = Math.round(112 + rng() * 34);
    h.fillStyle = `rgba(${hv},${hv},${hv},0.25)`;
    h.fillRect(x, y, w, ht);
  }

  return {
    albedoMap: finalizeTexture(aC, true, repeatX, repeatY),
    normalMap: heightCanvasToNormalTexture(hC, 1.8, repeatX, repeatY),
  };
}

function createCounterMarbleMap(): THREE.CanvasTexture {
  const S = 512;
  const rng = mulberry32(55123);
  const [cC, c] = makeCanvas(S, S);
  c.fillStyle = '#ece3d5';
  c.fillRect(0, 0, S, S);

  for (let i = 0; i < 28; i++) {
    let x = rng() * S;
    let y = rng() * S;
    c.strokeStyle =
      rng() > 0.45 ? 'rgba(154, 128, 100, 0.16)' : 'rgba(196, 174, 144, 0.18)';
    c.lineWidth = 1.2 + rng() * 4.5;
    c.beginPath();
    c.moveTo(x, y);
    for (let s = 0; s < 14; s++) {
      x += 18 + rng() * 28;
      y += (rng() - 0.45) * 32;
      c.lineTo(x % S, y);
    }
    c.stroke();
  }
  return finalizeTexture(cC, true, 2, 2);
}

/** Gleaming golden melted-butter & copper chevron speed strip on marble */
function createButterBoostTexture(): THREE.CanvasTexture {
  const S = 256;
  const [cC, c] = makeCanvas(S, S);

  // Cream-marble border flanks
  c.fillStyle = '#ede2d0';
  c.fillRect(0, 0, S, S);

  // Brushed copper inner runner channel
  const channelGrad = c.createLinearGradient(22, 0, S - 22, 0);
  channelGrad.addColorStop(0.0, '#7c3f1d');
  channelGrad.addColorStop(0.18, '#c27436');
  channelGrad.addColorStop(0.5, '#7e3f19');
  channelGrad.addColorStop(0.82, '#c27436');
  channelGrad.addColorStop(1.0, '#7c3f1d');
  c.fillStyle = channelGrad;
  c.fillRect(18, 0, S - 36, S);

  // Double gleaming melted-butter gold chevrons pointing forward (-Z / top of canvas)
  for (const offsetY of [0, 128]) {
    const grad = c.createLinearGradient(0, offsetY, 0, offsetY + 120);
    grad.addColorStop(0.0, '#fff2ad');
    grad.addColorStop(0.5, '#f4b92e');
    grad.addColorStop(1.0, '#c87c14');
    c.fillStyle = grad;
    c.beginPath();
    c.moveTo(S * 0.5, offsetY + 14);
    c.lineTo(S - 38, offsetY + 96);
    c.lineTo(S - 38, offsetY + 122);
    c.lineTo(S * 0.5, offsetY + 58);
    c.lineTo(38, offsetY + 122);
    c.lineTo(38, offsetY + 96);
    c.closePath();
    c.fill();

    // Crisp creamy highlight spine on chevron
    c.strokeStyle = 'rgba(255, 250, 224, 0.85)';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(52, offsetY + 92);
    c.lineTo(S * 0.5, offsetY + 26);
    c.lineTo(S - 52, offsetY + 92);
    c.stroke();
  }

  // Subtle brass pin borders
  c.fillStyle = '#e0ae4e';
  c.fillRect(16, 0, 5, S);
  c.fillRect(S - 21, 0, 5, S);

  return finalizeTexture(cC, true, 1, 2);
}

/** French ivory-and-gold tiled kitchen backsplash panel for wall-ride surfaces */
function createKitchenWallRideMaps(): {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const W = 512;
  const H = 256;
  const [cC, c] = makeCanvas(W, H);
  const [hC, h] = makeCanvas(W, H);

  // Warm gold-grout backing
  c.fillStyle = '#b99352';
  c.fillRect(0, 0, W, H);
  h.fillStyle = '#505050';
  h.fillRect(0, 0, W, H);

  // Running-bond glossy French ivory subway tiles
  const rows = 4;
  const cols = 6;
  const th = H / rows;
  const tw = W / cols;
  const pad = 4;
  const rng = mulberry32(44201);

  for (let row = 0; row < rows; row++) {
    const offset = (row % 2) * (tw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const x = col * tw + offset + pad;
      const y = row * th + pad;
      const w = tw - pad * 2;
      const ht = th - pad * 2;

      const shade = Math.round((rng() - 0.5) * 14);
      const r = 244 + shade;
      const g = 234 + shade;
      const b = 212 + shade;
      const tg = c.createLinearGradient(x, y, x, y + ht);
      tg.addColorStop(0.0, `rgb(${Math.min(255, r + 8)},${Math.min(255, g + 8)},${Math.min(255, b + 6)})`);
      tg.addColorStop(0.55, `rgb(${r},${g},${b})`);
      tg.addColorStop(1.0, `rgb(${r - 14},${g - 16},${b - 18})`);
      c.fillStyle = tg;
      c.fillRect(x, y, w, ht);

      // Soft beveled tile border in height canvas
      h.fillStyle = '#d4d4d4';
      h.fillRect(x + 2, y + 2, w - 4, ht - 4);
      h.strokeStyle = '#9a9a9a';
      h.lineWidth = 3;
      h.strokeRect(x + 1, y + 1, w - 2, ht - 2);
    }
  }

  // Subtle decorative horizontal gold chevron inlay band signaling wall-ride flow
  const bandY = H * 0.5;
  c.save();
  c.globalAlpha = 0.88;
  for (let x = -64; x < W + 96; x += 84) {
    const cg = c.createLinearGradient(x, bandY - 46, x + 52, bandY + 46);
    cg.addColorStop(0.0, '#f3c65e');
    cg.addColorStop(0.5, '#d49428');
    cg.addColorStop(1.0, '#b97418');
    c.fillStyle = cg;
    c.beginPath();
    c.moveTo(x, bandY - 48);
    c.lineTo(x + 26, bandY - 48);
    c.lineTo(x + 62, bandY);
    c.lineTo(x + 26, bandY + 48);
    c.lineTo(x, bandY + 48);
    c.lineTo(x + 36, bandY);
    c.closePath();
    c.fill();
  }
  c.restore();

  // Warm hammered copper molding top & bottom edge bars
  const copper = c.createLinearGradient(0, 0, 0, 18);
  copper.addColorStop(0.0, '#7c3c1b');
  copper.addColorStop(0.5, '#d28642');
  copper.addColorStop(1.0, '#622e14');
  c.fillStyle = copper;
  c.fillRect(0, 0, W, 18);
  c.fillStyle = '#c47936';
  c.fillRect(0, H - 18, W, 18);
  c.strokeStyle = '#622e14';
  c.lineWidth = 10;
  c.strokeRect(5, 5, W - 10, H - 10);

  return {
    albedoMap: finalizeTexture(cC, true, 2, 1),
    normalMap: heightCanvasToNormalTexture(hC, 1.6, 2, 1),
  };
}

/**
 * Soft arched recessed alcove texture (semi-circular arch top, transparent outer corners,
 * shadowed stone vault rim fading smoothly into a warm candlelit interior core).
 */
function createAlcoveNicheTexture(lanternColorHex: string, wallBottomHex: string): THREE.CanvasTexture {
  const W = 256;
  const H = 384;
  const [canvas, ctx] = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);

  const lCol = new THREE.Color(lanternColorHex);
  const wBot = new THREE.Color(wallBottomHex);
  const deepCol = wBot.clone().multiplyScalar(0.52);
  const midRecess = wBot.clone().multiplyScalar(0.85);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(14, H);
  ctx.lineTo(14, 134);
  ctx.arc(W * 0.5, 134, W * 0.5 - 14, Math.PI, 0, false);
  ctx.lineTo(W - 14, H);
  ctx.closePath();
  ctx.clip();

  const bg = ctx.createLinearGradient(0, 12, 0, H);
  bg.addColorStop(0.0, rgbaOf(deepCol, 0.94));
  bg.addColorStop(0.45, rgbaOf(midRecess, 0.86));
  bg.addColorStop(0.85, rgbaOf(midRecess, 0.78));
  bg.addColorStop(1.0, rgbaOf(deepCol, 0.92));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Soft warm candlelit core glow inside the arch tinted by level lanternColor
  const glow = ctx.createRadialGradient(W * 0.5, H * 0.54, 12, W * 0.5, H * 0.54, W * 0.44);
  glow.addColorStop(0.0, rgbaOf(lCol, 0.46));
  glow.addColorStop(0.48, rgbaOf(lCol.clone().lerp(midRecess, 0.45), 0.22));
  glow.addColorStop(1.0, rgbaOf(deepCol, 0.0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Soft interior arch shadow vignette
  ctx.strokeStyle = rgbaOf(deepCol.clone().multiplyScalar(0.6), 0.68);
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.moveTo(14, H);
  ctx.lineTo(14, 134);
  ctx.arc(W * 0.5, 134, W * 0.5 - 14, Math.PI, 0, false);
  ctx.lineTo(W - 14, H);
  ctx.stroke();

  ctx.restore();
  const tex = finalizeTexture(canvas, true, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

// ============================================================================
// 1. PARAMETERIZED GLOSSY WHITE-CREAM PORCELAIN BASIN (96 radial segments)
// ============================================================================

function buildPorcelainBasin(
  center: [number, number, number],
  outerR: number,
  innerR: number
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'porcelainBasin';
  group.position.set(center[0], center[1], center[2]);

  const maps = createPorcelainGlazeMaps();
  const mat = new THREE.MeshPhysicalMaterial({
    color: '#e5ddd0',
    map: maps.albedoMap,
    normalMap: maps.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: maps.roughnessMap,
    roughness: 0.3,
    metalness: 0.02,
    clearcoat: 0.45,
    clearcoatRoughness: 0.28,
  });

  const rimW = Math.max(2.0, outerR - innerR);
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -2.2),
    new THREE.Vector2(Math.max(2.0, innerR - 5.8), -2.2),
    new THREE.Vector2(Math.max(2.4, innerR - 2.2), -2.02),
    new THREE.Vector2(Math.max(2.6, innerR - 1.0), -1.55),
    new THREE.Vector2(Math.max(2.8, innerR - 0.45), -0.82),
    new THREE.Vector2(Math.max(2.9, innerR - 0.18), -0.18),
    new THREE.Vector2(Math.max(3.0, innerR - 0.06), -0.02),
    new THREE.Vector2(innerR + 0.15, 0.0),
    new THREE.Vector2(innerR + rimW * 0.25, 0.0),
    new THREE.Vector2(innerR + rimW * 0.55, 0.0),
    new THREE.Vector2(innerR + rimW * 0.82, 0.0),
    new THREE.Vector2(outerR - 0.05, -0.01),
    new THREE.Vector2(outerR + 0.28, -0.12),
    new THREE.Vector2(outerR + 0.58, -0.45),
    new THREE.Vector2(outerR + 0.72, -0.95),
    new THREE.Vector2(outerR + 0.52, -1.8),
    new THREE.Vector2(outerR - 0.35, -3.25),
    new THREE.Vector2(Math.max(1.5, outerR - 1.9), -5.0),
    new THREE.Vector2(Math.max(1.0, outerR - 4.2), -6.55),
    new THREE.Vector2(Math.max(0.6, outerR - 7.0), -7.15),
    new THREE.Vector2(0.01, -7.2),
  ];

  // Reverse profile so LatheGeometry winds OUTWARD on outer wall, UPWARD (+Y) on top rim,
  // INWARD on inner bowl wall, and UPWARD (+Y) on basin floor!
  profile.reverse();

  const geo = new THREE.LatheGeometry(profile, 96);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  const ringMat = new THREE.MeshStandardMaterial({
    color: '#c8baa6',
    roughness: 0.48,
    metalness: 0.0,
    transparent: true,
    opacity: 0.62,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  for (const frac of [0.12, 0.5, 0.88]) {
    const rr = innerR + rimW * frac;
    const groove = new THREE.Mesh(new THREE.RingGeometry(rr - 0.065, rr + 0.065, 96), ringMat);
    groove.rotation.x = -Math.PI / 2;
    groove.position.y = 0.005;
    groove.receiveShadow = true;
    group.add(groove);
  }

  return group;
}

// ============================================================================
// 2. WEBGPU / TSL ANIMATED SWIRLING LIQUID SURFACE (PER-LEVEL PALETTE)
// ============================================================================

function createWaterRippleNormalMap(): THREE.CanvasTexture {
  const S = 512;
  const [hC, h] = makeCanvas(S, S);
  const heights = new Float32Array(S * S);
  const rng = mulberry32(99173);

  for (let i = 0; i < 180; i++) {
    const cx = rng() * S;
    const cy = rng() * S;
    const rad = 26 + rng() * 58;
    const amp = (rng() > 0.48 ? 1 : -1) * (0.28 + rng() * 0.45);
    const r2 = rad * rad;
    const minX = Math.floor(cx - rad);
    const maxX = Math.ceil(cx + rad);
    const minY = Math.floor(cy - rad);
    const maxY = Math.ceil(cy + rad);

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      const wy = ((y % S) + S) % S;
      const row = wy * S;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r2) continue;
        const t = Math.sqrt(d2) / rad;
        const w = 0.5 * (1.0 + Math.cos(Math.PI * t));
        const wx = ((x % S) + S) % S;
        heights[row + wx] += w * w * amp;
      }
    }
  }

  let minH = Infinity;
  let maxH = -Infinity;
  for (let i = 0; i < heights.length; i++) {
    if (heights[i] < minH) minH = heights[i];
    if (heights[i] > maxH) maxH = heights[i];
  }
  const span = Math.max(0.001, maxH - minH);
  const img = h.createImageData(S, S);
  const data = img.data;
  for (let i = 0; i < heights.length; i++) {
    const v = Math.round(((heights[i] - minH) / span) * 255);
    const idx = i * 4;
    data[idx] = v;
    data[idx + 1] = v;
    data[idx + 2] = v;
    data[idx + 3] = 255;
  }
  h.putImageData(img, 0, 0);
  return heightCanvasToNormalTexture(hC, 2.8, 3.0, 3.0);
}

const wHash2 = Fn(([p]: [ReturnType<typeof vec2>]) => {
  return fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453123));
});

const wNoise2 = Fn(([p]: [ReturnType<typeof vec2>]) => {
  const i = floor(p);
  const f = fract(p);
  const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)));
  const a = wHash2(i);
  const b = wHash2(i.add(vec2(1.0, 0.0)));
  const c = wHash2(i.add(vec2(0.0, 1.0)));
  const d = wHash2(i.add(vec2(1.0, 1.0)));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
});

const wFbm4 = Fn(([pIn]: [ReturnType<typeof vec2>]) => {
  const p0 = pIn;
  const p1 = p0.mul(2.03).add(vec2(11.4, 23.7));
  const p2 = p1.mul(2.07).add(vec2(-17.2, 9.5));
  const p3 = p2.mul(2.04).add(vec2(7.9, -15.3));
  return wNoise2(p0)
    .mul(0.5)
    .add(wNoise2(p1).mul(0.25))
    .add(wNoise2(p2).mul(0.15))
    .add(wNoise2(p3).mul(0.1));
});

function buildSwirlingWater(
  ks: KitchenPalette,
  waterY: number,
  corridorBounds?: { zMin: number; zMax: number; halfW: number }
): {
  mesh: THREE.Mesh;
  uniforms: { uTime: { value: number } };
  rippleNormalMap: THREE.CanvasTexture;
} {
  const uTime = uniform(0);
  const rippleNormalMap = createWaterRippleNormalMap();

  const deepThree = new THREE.Color(ks.liquidDeep);
  const midThree = new THREE.Color(ks.liquidMid);
  const brightThree = new THREE.Color(ks.liquidBright);
  const foamThree = new THREE.Color(ks.liquidFoam);
  const troughThree = deepThree.clone().lerp(midThree, 0.44);
  const glintThree = brightThree.clone().lerp(new THREE.Color('#fff9e8'), 0.32);

  const colDeep = color(deepThree);
  const colTrough = color(troughThree);
  const colMid = color(midThree);
  const colCrest = color(brightThree);
  const colFoam = color(foamThree);
  const colGlint = color(glintThree);

  const isCorridor = ks.hallLayout === 'corridor';
  const hasBasin = Boolean(ks.hasPorcelainBasin);
  const basinCenter = ks.basinCenter ?? [0, 0, -24];
  const innerR = ks.basinInnerRadius ?? 15.8;
  const outerR = ks.basinOuterRadius ?? 22.0;

  let geo: THREE.BufferGeometry;
  let meshPosX = basinCenter[0];
  let meshPosZ = basinCenter[2];

  if (isCorridor) {
    const defaultW = corridorBounds ? corridorBounds.halfW * 2 + 7 : 60;
    const defaultD = corridorBounds ? corridorBounds.zMax - corridorBounds.zMin : 165;
    const wW = ks.waterSize?.[0] ? Math.max(ks.waterSize[0], defaultW) : defaultW;
    const wD = ks.waterSize?.[1] ? Math.max(ks.waterSize[1], defaultD) : defaultD;
    meshPosX = ks.waterCenter?.[0] ?? 0;
    meshPosZ = ks.waterCenter?.[2] ?? (corridorBounds ? (corridorBounds.zMin + corridorBounds.zMax) * 0.5 : -62);
    rippleNormalMap.repeat.set(wW / 18, wD / 18);
    geo = new THREE.PlaneGeometry(wW, wD, 64, 96);
  } else {
    const discR = innerR + 0.25;
    geo = new THREE.RingGeometry(0.01, discR, 128, 44);
  }

  const mat = new MeshPhysicalNodeMaterial({
    color: troughThree,
    normalMap: rippleNormalMap,
    normalScale: new THREE.Vector2(0.76, 0.76),
    roughness: 0.36,
    metalness: 0.04,
    clearcoat: 0.08,
    clearcoatRoughness: 0.36,
  });

  const px = positionLocal.x;
  const py = positionLocal.y;

  if (isCorridor) {
    // Rotate plane -PI/2 on X -> local (x, y) maps to world (meshPosX + x, meshPosZ - y)
    const basinLocalX = basinCenter[0] - meshPosX;
    const basinLocalY = meshPosZ - basinCenter[2];
    const relBasin = vec2(px.sub(float(basinLocalX)), py.sub(float(basinLocalY)));
    const rBasin = length(relBasin);
    const thetaBasin = atan(relBasin.y, relBasin.x);

    // Domain-warped organic FBM flowing gently across the whole gallery floor
    const pWorld = vec2(px.mul(0.095), py.mul(0.095));
    const warpVec = vec2(
      wFbm4(pWorld.add(vec2(uTime.mul(0.08), uTime.mul(-0.06)))),
      wFbm4(pWorld.add(vec2(4.7, 2.3)).add(vec2(uTime.mul(-0.07), uTime.mul(0.09))))
    );
    const fbmMain = wFbm4(pWorld.mul(1.85).add(warpVec.mul(1.95)).add(vec2(0.0, uTime.mul(0.11))));
    const fbmFine = wFbm4(pWorld.mul(4.1).add(warpVec.mul(2.5)).sub(vec2(uTime.mul(0.14), uTime.mul(-0.12))));

    // Gentle vortex ring swirl inside basin if present, soft broad wave outside
    const vortexTerm = hasBasin
      ? sin(rBasin.mul(1.35).sub(uTime.mul(1.65)).add(thetaBasin.mul(2.0)).add(fbmMain.mul(4.8)))
          .mul(0.5)
          .add(0.5)
          .mul(float(1.0).sub(smoothstep(float(innerR - 0.6), float(innerR + 2.5), rBasin)))
      : float(0.0);

    // Dampen displacement cleanly across solid porcelain rim band so water stays under y = 0
    const rimDamp = hasBasin
      ? float(1.0).sub(
          smoothstep(float(innerR - 1.2), float(innerR), rBasin).mul(
            float(1.0).sub(smoothstep(float(outerR - 0.5), float(outerR + 1.2), rBasin))
          )
        )
      : float(1.0);

    const dispZ = fbmMain.sub(0.5).mul(0.16).add(vortexTerm.sub(0.5).mul(0.065)).mul(rimDamp);
    mat.positionNode = vec3(px, py, positionLocal.z.add(dispZ));

    const waveRaw = clamp(
      fbmMain.mul(0.52).add(fbmFine.mul(0.32)).add(vortexTerm.mul(0.24)),
      float(0.0),
      float(1.0)
    );
    const sharpRidge = pow(max(waveRaw, float(0.0001)), float(1.55));
    const crestMask = smoothstep(float(0.45), float(0.84), sharpRidge);
    const glintMask = smoothstep(float(0.68), float(0.95), sharpRidge);

    const depthMix = mix(colDeep, colTrough, smoothstep(float(0.14), float(0.48), waveRaw));
    const amberMix = mix(depthMix, colMid, smoothstep(float(0.36), float(0.76), waveRaw));
    const richMix = mix(amberMix, colCrest, crestMask.mul(0.6));

    // Basin rim lacy foam highlight if this corridor level features a porcelain basin
    const foamMask = hasBasin
      ? (() => {
          const edgeWave = fbmFine.sub(0.5).mul(0.95);
          const innerFoam = smoothstep(float(innerR - 0.9), float(innerR - 0.05), rBasin.add(edgeWave)).mul(
            float(1.0).sub(smoothstep(float(innerR + 0.1), float(innerR + 0.8), rBasin))
          );
          const outerFoam = smoothstep(float(outerR + 1.35), float(outerR + 0.45), rBasin.add(edgeWave)).mul(
            smoothstep(float(outerR - 0.2), float(outerR + 0.45), rBasin)
          );
          return clamp(innerFoam.add(outerFoam.mul(0.7)), float(0.0), float(1.0)).mul(
            clamp(float(0.38).add(sharpRidge.mul(0.62)), float(0.0), float(1.0))
          );
        })()
      : smoothstep(float(0.78), float(0.97), fbmFine.mul(0.55).add(crestMask.mul(0.45))).mul(0.24);

    mat.colorNode = mix(richMix, colFoam, foamMask.mul(0.62));
    mat.roughnessNode = mix(float(0.42), float(0.2), crestMask);

    const ndotv = clamp(abs(normalView.dot(positionViewDirection)), float(0.0), float(1.0));
    const fresnel = pow(max(float(1.0).sub(ndotv), float(0.0001)), float(3.6));
    const spark = pow(max(glintMask, float(0.0001)), float(2.5));
    mat.emissiveNode = colGlint
      .mul(spark.mul(0.14).add(fresnel.mul(0.06)))
      .add(colFoam.mul(foamMask.mul(0.04)));
  } else {
    const discR = innerR + 0.25;
    const pXY = positionLocal.xy;
    const r = length(pXY);
    const theta = atan(py, px);
    const rNorm = clamp(r.div(float(discR)), float(0.0), float(1.0));
    const rimDamp = float(1.0).sub(smoothstep(float(discR - 2.05), float(discR), r));

    const swirlAngle = uTime.mul(0.18).add(float(1.0).sub(rNorm).mul(0.75));
    const cA = cos(swirlAngle);
    const sA = sin(swirlAngle);
    const rotXY = vec2(px.mul(cA).sub(py.mul(sA)), px.mul(sA).add(py.mul(cA)));

    const warpVec = vec2(
      wFbm4(rotXY.mul(0.24).add(vec2(uTime.mul(0.14), uTime.mul(-0.1)))),
      wFbm4(rotXY.mul(0.24).add(vec2(5.2, 1.3)).add(vec2(uTime.mul(-0.11), uTime.mul(0.15))))
    );
    const flowP = rotXY.mul(0.46).add(warpVec.mul(2.15));
    const fbmMain = wFbm4(flowP);
    const fbmFine = wFbm4(rotXY.mul(1.15).add(warpVec.mul(2.8)).sub(vec2(uTime.mul(0.22), uTime.mul(-0.18))));

    const swirlRing = sin(r.mul(1.55).sub(uTime.mul(1.75)).add(theta.mul(2.0)).add(fbmMain.mul(5.2)))
      .mul(0.5)
      .add(0.5);

    const dispZ = swirlRing.sub(0.5).mul(0.095).add(fbmMain.sub(0.5).mul(0.085)).mul(rimDamp);
    mat.positionNode = vec3(px, py, positionLocal.z.add(dispZ));

    const waveRaw = clamp(
      fbmMain.mul(0.42).add(fbmFine.mul(0.32)).add(swirlRing.mul(0.26)),
      float(0.0),
      float(1.0)
    );
    const sharpRidge = pow(max(waveRaw, float(0.0001)), float(1.65));
    const crestMask = smoothstep(float(0.46), float(0.84), sharpRidge);
    const glintMask = smoothstep(float(0.68), float(0.95), sharpRidge);

    const edgeWave = fbmFine.sub(0.5).mul(0.85).add(sin(theta.mul(12.0).add(uTime.mul(0.8))).mul(0.16));
    const foamMask = smoothstep(float(innerR - 0.85), float(innerR - 0.02), r.add(edgeWave)).mul(
      clamp(float(0.35).add(sharpRidge.mul(0.65)), float(0.0), float(1.0))
    );

    const depthMix = mix(colDeep, colTrough, smoothstep(float(0.14), float(0.48), waveRaw));
    const amberMix = mix(depthMix, colMid, smoothstep(float(0.34), float(0.72), waveRaw));
    const richMix = mix(amberMix, colCrest, crestMask.mul(0.68));
    const vortexDark = mix(float(0.74), float(1.0), smoothstep(float(0.0), float(0.34), rNorm));
    mat.colorNode = mix(richMix.mul(vortexDark), colFoam, foamMask.mul(0.58));

    mat.roughnessNode = mix(float(0.42), float(0.2), crestMask);

    const ndotv = clamp(abs(normalView.dot(positionViewDirection)), float(0.0), float(1.0));
    const fresnel = pow(max(float(1.0).sub(ndotv), float(0.0001)), float(3.8));
    const spark = pow(max(glintMask, float(0.0001)), float(2.6));
    mat.emissiveNode = colGlint
      .mul(spark.mul(0.14).add(fresnel.mul(0.06)))
      .add(colFoam.mul(foamMask.mul(0.04)));
  }

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'swirlingWater';
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(meshPosX, waterY, meshPosZ);
  mesh.receiveShadow = true;
  mesh.userData.noAO = true;
  return { mesh, uniforms: { uTime }, rippleNormalMap };
}

// ============================================================================
// 3. HIGH-CRAFT CULINARY PLATFORMS
// ============================================================================

function buildProceduralPaddle(size: [number, number, number]): THREE.Group {
  const [sx, sy, sz] = size;
  const g = new THREE.Group();
  const oak = createOakPlankPBR(1.4, 1.4);
  const woodMat = new THREE.MeshPhysicalMaterial({
    color: '#c9935a',
    map: oak.map,
    normalMap: oak.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: oak.roughnessMap,
    roughness: 0.72,
    clearcoat: 0.25,
    clearcoatRoughness: 0.42,
  });

  const bladeLen = sx * 0.76;
  const bladeHalfW = sz * 0.48;
  const shape = new THREE.Shape();
  shape.moveTo(-bladeLen * 0.5, -bladeHalfW * 0.85);
  shape.quadraticCurveTo(0, -bladeHalfW * 1.12, bladeLen * 0.45, -bladeHalfW * 0.72);
  shape.quadraticCurveTo(bladeLen * 0.62, 0, bladeLen * 0.45, bladeHalfW * 0.72);
  shape.quadraticCurveTo(0, bladeHalfW * 1.12, -bladeLen * 0.5, bladeHalfW * 0.85);
  shape.quadraticCurveTo(-bladeLen * 0.64, 0, -bladeLen * 0.5, -bladeHalfW * 0.85);

  const bladeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.18, sy - 0.08),
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.06,
    bevelSegments: 3,
  });
  bladeGeo.rotateX(Math.PI / 2);
  bladeGeo.computeBoundingBox();
  if (bladeGeo.boundingBox) {
    bladeGeo.translate(0, sy * 0.5 - bladeGeo.boundingBox.max.y, 0);
  }
  const blade = new THREE.Mesh(bladeGeo, woodMat);
  blade.castShadow = true;
  blade.receiveShadow = true;
  g.add(blade);

  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(sy * 0.26, sy * 0.34, sx * 0.52, 12),
    woodMat
  );
  handle.rotation.z = Math.PI / 2;
  handle.scale.set(1.0, 1.0, 1.55);
  handle.position.set(sx * 0.52, sy * 0.5 - sy * 0.32, 0);
  handle.castShadow = true;
  handle.receiveShadow = true;
  g.add(handle);

  return g;
}

function fitGroupToPaddle(glb: THREE.Group, size: [number, number, number]): THREE.Group {
  const [sx, sy, sz] = size;
  glb.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(glb);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);

  if (rawSize.z > rawSize.x * 1.15) {
    glb.rotation.y = Math.PI / 2;
    glb.updateMatrixWorld(true);
    rawBox.setFromObject(glb);
    rawBox.getSize(rawSize);
  }

  const scaleX = rawSize.x > 1e-4 ? (sx * 1.18) / rawSize.x : 1;
  const scaleZ = rawSize.z > 1e-4 ? (sz * 1.02) / rawSize.z : 1;
  const horizScale = Math.min(scaleX, scaleZ);
  const scaleY = rawSize.y > 1e-4 ? (sy * 0.96) / rawSize.y : horizScale;

  glb.scale.set(horizScale, THREE.MathUtils.clamp(scaleY, horizScale * 0.45, horizScale * 1.9), horizScale);
  glb.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(glb);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);

  glb.position.x -= center.x;
  glb.position.z -= center.z;
  glb.position.y += sy * 0.5 - scaledBox.max.y;
  glb.updateMatrixWorld(true);
  return glb;
}

function buildPaddlePlatform(p: PlatformDef): THREE.Group {
  const holder = new THREE.Group();
  holder.position.set(p.pos[0], p.pos[1], p.pos[2]);
  const rx = p.rot ? p.rot[0] : 0;
  const ry = p.rot ? p.rot[1] : 0;
  const rz = p.rot ? p.rot[2] : 0;
  holder.rotation.set(rx, ry, rz);

  const procedural = buildProceduralPaddle(p.size);
  holder.add(procedural);

  void loadGlbAsset('/assets/rolly/wooden-paddle.glb')
    .then((glb) => {
      fitGroupToPaddle(glb, p.size);
      holder.remove(procedural);
      holder.add(glb);
    })
    .catch(() => {
      // Keep procedural oak paddle cleanly on any load failure
    });

  return holder;
}

/** Sizzling Cast-Iron Stove Burner Grate with animated glowing heating coils */
function buildStoveBurnerHazard(
  p: PlatformDef,
  coilMatsOut: THREE.MeshStandardMaterial[]
): THREE.Group {
  const [sx, sy, sz] = p.size;
  const g = new THREE.Group();
  g.position.set(p.pos[0], p.pos[1], p.pos[2]);
  if (p.rot) g.rotation.set(p.rot[0], p.rot[1], p.rot[2]);

  const castIronMat = new THREE.MeshStandardMaterial({
    color: '#1e1c1a',
    roughness: 0.72,
    metalness: 0.65,
  });
  const charredPanMat = new THREE.MeshStandardMaterial({
    color: '#150e0c',
    roughness: 0.85,
    metalness: 0.45,
  });
  const coilMat = new THREE.MeshStandardMaterial({
    color: '#6e1d0a',
    emissive: '#ff4e14',
    emissiveIntensity: 1.55,
    roughness: 0.35,
    metalness: 0.35,
  });
  coilMatsOut.push(coilMat);

  // Solid recessed dark cast-iron drip pan base
  const panH = Math.max(0.24, sy * 0.76);
  const pan = new THREE.Mesh(new THREE.BoxGeometry(sx - 0.12, panH, sz - 0.12), charredPanMat);
  pan.position.y = -sy * 0.5 + panH * 0.5;
  pan.castShadow = true;
  pan.receiveShadow = true;
  g.add(pan);

  // Outer raised cast-iron frame rails
  const frameT = Math.min(0.22, Math.min(sx, sz) * 0.12);
  const railH = sy * 0.38;
  const railY = sy * 0.5 - railH * 0.5;
  const leftRail = new THREE.Mesh(new THREE.BoxGeometry(frameT, railH, sz), castIronMat);
  leftRail.position.set(-sx * 0.5 + frameT * 0.5, railY, 0);
  const rightRail = leftRail.clone();
  rightRail.position.x = sx * 0.5 - frameT * 0.5;
  const frontRail = new THREE.Mesh(new THREE.BoxGeometry(sx, railH, frameT), castIronMat);
  frontRail.position.set(0, railY, sz * 0.5 - frameT * 0.5);
  const backRail = frontRail.clone();
  backRail.position.z = -sz * 0.5 + frameT * 0.5;
  leftRail.castShadow = rightRail.castShadow = frontRail.castShadow = backRail.castShadow = true;
  g.add(leftRail, rightRail, frontRail, backRail);

  // Glowing radiant burner coil rings arranged across the stove footprint
  const burnerY = sy * 0.5 - Math.min(0.11, sy * 0.22);
  const cols = Math.max(1, Math.round(sx / Math.max(sz, 1.5)));
  const rows = Math.max(1, Math.round(sz / Math.max(sx, 1.5)));
  const cellW = (sx - frameT * 2.2) / cols;
  const cellD = (sz - frameT * 2.2) / rows;
  const maxCoilR = Math.max(0.24, Math.min(cellW, cellD) * 0.41);

  for (let ix = 0; ix < cols; ix++) {
    for (let iz = 0; iz < rows; iz++) {
      const cx = -sx * 0.5 + frameT * 1.1 + (ix + 0.5) * cellW;
      const cz = -sz * 0.5 + frameT * 1.1 + (iz + 0.5) * cellD;
      for (const rFrac of [0.35, 0.65, 0.94]) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(maxCoilR * rFrac, Math.max(0.036, maxCoilR * 0.068), 8, 22),
          coilMat
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.set(cx, burnerY, cz);
        ring.userData.noAO = true;
        g.add(ring);
      }
    }
  }

  // Heavy cast-iron grate crossbars sitting right on top at sy/2
  const barH = 0.07;
  const barY = sy * 0.5 - barH * 0.5;
  const barXCount = Math.max(2, Math.round(sz / 0.9));
  for (let i = 1; i < barXCount; i++) {
    const bz = -sz * 0.5 + (i / barXCount) * sz;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(sx - frameT * 0.5, barH, 0.09), castIronMat);
    bar.position.set(0, barY, bz);
    bar.castShadow = true;
    bar.receiveShadow = true;
    g.add(bar);
  }
  const barZCount = Math.max(2, Math.round(sx / 0.9));
  for (let i = 1; i < barZCount; i++) {
    const bx = -sx * 0.5 + (i / barZCount) * sx;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.09, barH, sz - frameT * 0.5), castIronMat);
    bar.position.set(bx, barY, 0);
    bar.castShadow = true;
    bar.receiveShadow = true;
    g.add(bar);
  }

  return g;
}

// ============================================================================
// 4. MONUMENTAL VAULTED INDOOR KITCHEN ARCHITECTURE & PROPS
// ============================================================================

function buildKitchenCanisterFallback(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: '#25333d',
    roughness: 0.34,
    metalness: 0.12,
    clearcoat: 0.4,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#c99b44',
    roughness: 0.28,
    metalness: 0.85,
  });
  const labelMat = new THREE.MeshStandardMaterial({
    color: '#7a2c24',
    roughness: 0.48,
  });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.05, 1.9, 32), bodyMat);
  body.position.y = 0.95;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const band = new THREE.Mesh(new THREE.CylinderGeometry(1.015, 1.025, 0.56, 32), labelMat);
  band.position.y = 1.05;
  g.add(band);

  for (const ry of [0.1, 0.74, 1.36, 1.88]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.03, 0.035, 10, 36), brassMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = ry;
    g.add(ring);
  }

  const lid = new THREE.Mesh(new THREE.SphereGeometry(0.98, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), bodyMat);
  lid.position.y = 1.9;
  lid.scale.y = 0.46;
  lid.castShadow = true;
  g.add(lid);

  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), brassMat);
  knob.position.y = 2.42;
  g.add(knob);
  return g;
}

function buildCopperPotFallback(): THREE.Group {
  const g = new THREE.Group();
  const copperMat = new THREE.MeshPhysicalMaterial({
    color: '#b86a3c',
    roughness: 0.24,
    metalness: 0.88,
    clearcoat: 0.35,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#d4a64c',
    roughness: 0.3,
    metalness: 0.85,
  });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 0.92, 1.15, 28), copperMat);
  body.position.y = 0.58;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.06, 10, 32), brassMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 1.16;
  g.add(rim);

  for (const sx of [-1, 1]) {
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 8, 16, Math.PI), brassMat);
    handle.position.set(sx * 1.0, 0.88, 0);
    handle.rotation.z = sx * -Math.PI * 0.5;
    g.add(handle);
  }
  return g;
}

function buildLanternFallback(flamesOut: THREE.Mesh[], lanternColorHex: string): THREE.Group {
  const g = new THREE.Group();
  const ironMat = new THREE.MeshStandardMaterial({
    color: '#2b241f',
    roughness: 0.45,
    metalness: 0.8,
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.14, 6), ironMat);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.24, 6), ironMat);
  cap.position.y = 0.62;
  const lc = new THREE.Color(lanternColorHex).multiplyScalar(2.4);
  const glow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.36, 8),
    new THREE.MeshBasicMaterial({ color: lc })
  );
  glow.position.y = 0.3;
  glow.userData.noAO = true;
  flamesOut.push(glow);
  g.add(base, glow, cap);
  return g;
}

function addMonumentalProp(
  parent: THREE.Group,
  url: string,
  fallback: THREE.Group,
  pos: [number, number, number],
  targetHeight: number,
  rotY = 0
): void {
  const slot = new THREE.Group();
  slot.position.set(pos[0], pos[1], pos[2]);
  slot.rotation.y = rotY;
  slot.add(fallback);
  const fbBox = new THREE.Box3().setFromObject(fallback);
  const fbH = fbBox.max.y - fbBox.min.y;
  if (fbH > 1e-4) {
    fallback.scale.multiplyScalar(targetHeight / fbH);
    fbBox.setFromObject(fallback);
    fallback.position.y -= fbBox.min.y;
  }

  void loadGlbAsset(url)
    .then((glb) => {
      glb.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(glb);
      const h = box.max.y - box.min.y;
      if (h > 1e-4) {
        glb.scale.multiplyScalar(targetHeight / h);
        glb.updateMatrixWorld(true);
        const sBox = new THREE.Box3().setFromObject(glb);
        glb.position.y -= sBox.min.y;
      }
      slot.remove(fallback);
      slot.add(glb);
    })
    .catch(() => {
      // Keep procedural fallback
    });

  parent.add(slot);
}

/** 16-arch circular vaulted hall (Level 0 Grand Kitchen Atrium) */
function buildCircularKitchenHall(ks: KitchenPalette, torchFlames: THREE.Mesh[]): THREE.Group {
  const hall = new THREE.Group();
  hall.name = 'vaultedKitchenHallCircular';
  const bc = ks.basinCenter ?? [0, 0, -24];
  hall.position.set(bc[0], bc[1], bc[2]);

  const wallMaps = createPlasterWallMaps(ks, 8, 2);
  const wallMidCol = new THREE.Color(ks.wallMid);
  const wallBotCol = new THREE.Color(ks.wallBottom);
  const wallTopCol = new THREE.Color(ks.wallTop);

  const plasterMat = new THREE.MeshStandardMaterial({
    color: wallMidCol.clone().lerp(new THREE.Color('#f8ecda'), 0.45),
    map: wallMaps.albedoMap,
    normalMap: wallMaps.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.84,
    envMapIntensity: 1.4,
    side: THREE.BackSide,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: wallMidCol.clone().lerp(wallBotCol, 0.25),
    roughness: 0.8,
    envMapIntensity: 1.35,
  });
  const darkTimberMat = new THREE.MeshStandardMaterial({
    color: wallBotCol.clone().multiplyScalar(0.88),
    roughness: 0.76,
    envMapIntensity: 1.2,
  });
  const trimStoneMat = new THREE.MeshStandardMaterial({
    color: wallMidCol.clone().lerp(new THREE.Color('#ecd8be'), 0.35),
    roughness: 0.72,
    envMapIntensity: 1.4,
  });
  const floorMat = new THREE.MeshStandardMaterial({
    color: wallBotCol.clone().multiplyScalar(0.68),
    roughness: 0.66,
  });

  const floor = new THREE.Mesh(new THREE.CircleGeometry(72, 64), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -6.8;
  floor.receiveShadow = true;
  hall.add(floor);

  const wallR = 60;
  const wallH = 40;
  const outerWall = new THREE.Mesh(
    new THREE.CylinderGeometry(wallR, wallR, wallH, 48, 1, true),
    plasterMat
  );
  outerWall.position.y = wallH * 0.5 - 7.5;
  outerWall.receiveShadow = true;
  hall.add(outerWall);

  const ceilingDome = new THREE.Mesh(
    new THREE.SphereGeometry(wallR + 1.5, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: wallTopCol.clone().multiplyScalar(0.68),
      roughness: 0.9,
      envMapIntensity: 1.35,
      side: THREE.BackSide,
    })
  );
  ceilingDome.position.y = 22.5;
  ceilingDome.scale.y = 0.44;
  hall.add(ceilingDome);

  const skylightCol = new THREE.Color(ks.hemiSky).multiplyScalar(1.75);
  const skylight = new THREE.Mesh(
    new THREE.PlaneGeometry(38, 17),
    new THREE.MeshBasicMaterial({ color: skylightCol, side: THREE.DoubleSide })
  );
  skylight.position.set(30, 28, -15);
  skylight.lookAt(0, 0, 0);
  skylight.userData.noAO = true;
  hall.add(skylight);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI;
    const rib = new THREE.Mesh(
      new THREE.TorusGeometry(wallR - 2.0, 0.85, 8, 40, Math.PI),
      darkTimberMat
    );
    rib.position.y = 22.5;
    rib.rotation.y = a;
    rib.scale.y = 0.42;
    hall.add(rib);
  }

  const cornice = new THREE.Mesh(new THREE.TorusGeometry(49.5, 0.9, 10, 64), trimStoneMat);
  cornice.rotation.x = Math.PI / 2;
  cornice.position.y = 18.6;
  hall.add(cornice);

  const archCount = 16;
  const colR = 48.5;
  const nicheGeo = new THREE.PlaneGeometry(13.2, 21.5);
  const nicheTex = createAlcoveNicheTexture(ks.lanternColor, ks.wallBottom);
  const nicheMat = new THREE.MeshBasicMaterial({
    map: nicheTex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const colShaftGeo = new THREE.CylinderGeometry(1.5, 1.8, 27.0, 12);
  const colCapGeo = new THREE.BoxGeometry(4.3, 1.3, 4.3);
  const colBaseGeo = new THREE.BoxGeometry(4.5, 1.6, 4.5);
  const archRingGeo = new THREE.TorusGeometry(9.4, 0.96, 10, 24, Math.PI);

  for (let i = 0; i < archCount; i++) {
    const a = (i / archCount) * Math.PI * 2;
    const px = Math.sin(a) * colR;
    const pz = Math.cos(a) * colR;

    const pillar = new THREE.Group();
    pillar.position.set(px, -6.8, pz);
    pillar.rotation.y = a;

    const shaft = new THREE.Mesh(colShaftGeo, i % 2 === 0 ? darkTimberMat : stoneMat);
    shaft.position.y = 13.5;
    shaft.receiveShadow = true;

    const cap = new THREE.Mesh(colCapGeo, trimStoneMat);
    cap.position.y = 26.8;

    const base = new THREE.Mesh(colBaseGeo, trimStoneMat);
    base.position.y = 0.8;

    pillar.add(shaft, cap, base);
    hall.add(pillar);

    const aMid = a + Math.PI / archCount;
    const ax = Math.sin(aMid) * (colR + 0.6);
    const az = Math.cos(aMid) * (colR + 0.6);

    const archGroup = new THREE.Group();
    archGroup.position.set(ax, 12.6, az);
    archGroup.rotation.y = aMid;

    archGroup.add(new THREE.Mesh(archRingGeo, trimStoneMat));

    const niche = new THREE.Mesh(nicheGeo, nicheMat);
    niche.position.set(0, -5.6, 5.4);
    niche.userData.noAO = true;
    archGroup.add(niche);

    if (i % 2 === 1) {
      const lanternSlot = new THREE.Group();
      lanternSlot.position.set(0, -5.0, -1.8);
      const fallback = buildLanternFallback(torchFlames, ks.lanternColor);
      fallback.scale.setScalar(2.6);
      lanternSlot.add(fallback);

      void loadGlbAsset('/assets/rolly/kitchen-lantern.glb')
        .then((glb) => {
          glb.scale.setScalar(2.8);
          lanternSlot.remove(fallback);
          lanternSlot.add(glb);
        })
        .catch(() => {});

      archGroup.add(lanternSlot);
    }

    hall.add(archGroup);
  }

  const innerPillarCoords: Array<[number, number, number]> = [
    [-27.5, -6.8, -16],
    [-31.5, -6.8, -32],
    [-28.5, -6.8, -48],
    [27.5, -6.8, -16],
    [31.5, -6.8, -32],
    [28.5, -6.8, -48],
  ];
  const innerShaftGeo = new THREE.CylinderGeometry(1.15, 1.38, 30, 10);
  for (const [ix, iy, iz] of innerPillarCoords) {
    const g = new THREE.Group();
    g.position.set(ix, iy, iz - bc[2]);
    const shaft = new THREE.Mesh(innerShaftGeo, darkTimberMat);
    shaft.position.y = 15;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.42, 0.75, 10), trimStoneMat);
    band.position.y = 6.2;
    const band2 = band.clone();
    band2.position.y = 18.8;
    g.add(shaft, band, band2);
    hall.add(g);
  }

  const lightPositions: Array<[number, number, number, number]> = [
    [-30, 9.5, -24, 78],
    [30, 9.5, -24, 78],
    [0, 12.0, -34, 86],
  ];
  for (const [lx, ly, lz, intensity] of lightPositions) {
    const pt = new THREE.PointLight(ks.lanternColor, intensity, 92, 1.15);
    pt.position.set(lx, ly, lz);
    hall.add(pt);
  }

  addMonumentalProp(
    hall,
    '/assets/rolly/kitchen-canister.glb',
    buildKitchenCanisterFallback(),
    [0.5, -6.8, -51.5],
    22.5,
    -0.35
  );
  addMonumentalProp(
    hall,
    '/assets/rolly/kitchen-canister.glb',
    buildKitchenCanisterFallback(),
    [-21.5, -6.8, -30.0],
    19.0,
    0.8
  );
  addMonumentalProp(
    hall,
    '/assets/rolly/copper-pot.glb',
    buildCopperPotFallback(),
    [19.5, -6.8, -36.5],
    11.8,
    0.45
  );
  addMonumentalProp(
    hall,
    '/assets/rolly/copper-pot.glb',
    buildCopperPotFallback(),
    [30.5, -6.8, -21.5],
    10.0,
    -0.65
  );

  return hall;
}

/**
 * Grand Elongated Vaulted Bistro / Cellar Gallery for Levels 1–4.
 * Completely enclosed walls, arched barrel ceiling, end windows, niches, lanterns & GLB landmarks.
 */
function buildCorridorKitchenHall(
  ks: KitchenPalette,
  corridorBounds: { zMin: number; zMax: number; halfW: number },
  torchFlames: THREE.Mesh[]
): THREE.Group {
  const hall = new THREE.Group();
  hall.name = 'vaultedKitchenHallCorridor';

  const { zMin, zMax, halfW } = corridorBounds;
  const hallLen = zMax - zMin;
  const zMid = (zMin + zMax) * 0.5;
  const wallX = halfW + 3.2;

  const wallMaps = createPlasterWallMaps(ks, Math.max(8, Math.round(hallLen / 18)), 2);
  const endWallMaps = createPlasterWallMaps(ks, 4, 2);

  const wallMidCol = new THREE.Color(ks.wallMid);
  const wallBotCol = new THREE.Color(ks.wallBottom);
  const wallTopCol = new THREE.Color(ks.wallTop);

  const sidePlasterMat = new THREE.MeshStandardMaterial({
    color: wallMidCol.clone().lerp(new THREE.Color('#f6ebdc'), 0.42),
    map: wallMaps.albedoMap,
    normalMap: wallMaps.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.85,
    envMapIntensity: 1.35,
  });
  const endPlasterMat = new THREE.MeshStandardMaterial({
    color: wallMidCol.clone().lerp(new THREE.Color('#f6ebdc'), 0.4),
    map: endWallMaps.albedoMap,
    normalMap: endWallMaps.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.86,
    envMapIntensity: 1.3,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: wallMidCol.clone().lerp(wallBotCol, 0.28),
    roughness: 0.8,
    envMapIntensity: 1.3,
  });
  const darkTimberMat = new THREE.MeshStandardMaterial({
    color: wallBotCol.clone().multiplyScalar(0.82),
    roughness: 0.76,
    envMapIntensity: 1.15,
  });
  const trimStoneMat = new THREE.MeshStandardMaterial({
    color: wallMidCol.clone().lerp(new THREE.Color('#efe0c8'), 0.36),
    roughness: 0.72,
    envMapIntensity: 1.35,
  });
  const floorMat = new THREE.MeshStandardMaterial({
    color: wallBotCol.clone().multiplyScalar(0.58),
    roughness: 0.72,
  });
  const vaultMat = new THREE.MeshStandardMaterial({
    color: wallTopCol.clone().multiplyScalar(0.68),
    roughness: 0.9,
    envMapIntensity: 1.35,
    side: THREE.BackSide,
  });

  // 1. Deep lower gallery floor beneath liquid level
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(wallX * 2 + 10, hallLen + 10), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -6.8, zMid);
  floor.receiveShadow = true;
  hall.add(floor);

  // 2. Continuous LEFT and RIGHT plaster gallery walls
  const wallH = 31.0;
  const sideWallGeo = new THREE.PlaneGeometry(hallLen + 6, wallH);
  const leftWall = new THREE.Mesh(sideWallGeo, sidePlasterMat);
  leftWall.position.set(-wallX, -6.8 + wallH * 0.5, zMid);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.receiveShadow = true;

  const rightWall = new THREE.Mesh(sideWallGeo, sidePlasterMat);
  rightWall.position.set(wallX, -6.8 + wallH * 0.5, zMid);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.receiveShadow = true;
  hall.add(leftWall, rightWall);

  // 3. Monumental Front & Far End Walls (sealing corridor completely!)
  const endWallH = 44.0;
  const endWallGeo = new THREE.PlaneGeometry(wallX * 2 + 8, endWallH);
  const farWall = new THREE.Mesh(endWallGeo, endPlasterMat);
  farWall.position.set(0, -6.8 + endWallH * 0.5, zMin);
  farWall.receiveShadow = true;

  const frontWall = new THREE.Mesh(endWallGeo, endPlasterMat);
  frontWall.position.set(0, -6.8 + endWallH * 0.5, zMax);
  frontWall.rotation.y = Math.PI;
  hall.add(farWall, frontWall);

  // Towering arched clerestory glow windows on the far end wall behind the finish balcony!
  const windowGlowCol = new THREE.Color(ks.hemiSky)
    .lerp(new THREE.Color(ks.lanternColor), 0.28)
    .multiplyScalar(1.15);
  const windowMat = new THREE.MeshBasicMaterial({
    color: windowGlowCol,
    side: THREE.DoubleSide,
    fog: false,
  });
  for (const wx of [-12, 0, 12]) {
    const winW = wx === 0 ? 7.6 : 5.2;
    const winH = wx === 0 ? 15.5 : 11.5;
    const winGroup = new THREE.Group();
    winGroup.position.set(wx, wx === 0 ? 14.5 : 12.2, zMin + 0.55);

    const pane = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), windowMat);
    pane.userData.noAO = true;
    winGroup.add(pane);

    const archTop = new THREE.Mesh(
      new THREE.CircleGeometry(winW * 0.5, 24, 0, Math.PI),
      windowMat
    );
    archTop.position.y = winH * 0.5;
    archTop.userData.noAO = true;
    winGroup.add(archTop);

    // Timber window mullions + arch stone trim
    const frameArch = new THREE.Mesh(
      new THREE.TorusGeometry(winW * 0.5 + 0.28, 0.45, 8, 22, Math.PI),
      trimStoneMat
    );
    frameArch.position.set(0, winH * 0.5, 0.12);
    winGroup.add(frameArch);

    const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.32, winH + winW * 0.45, 0.28), darkTimberMat);
    mullionV.position.set(0, winW * 0.18, 0.15);
    const mullionH1 = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.3, 0.28, 0.28), darkTimberMat);
    mullionH1.position.set(0, 1.4, 0.15);
    const mullionH2 = mullionH1.clone();
    mullionH2.position.y = -3.0;
    winGroup.add(mullionV, mullionH1, mullionH2);

    hall.add(winGroup);
  }

  // Secondary warm rose/arched window on the front end wall (behind spawn, for rear reflections & views)
  const backWin = new THREE.Mesh(new THREE.CircleGeometry(7.2, 24), windowMat);
  backWin.position.set(0, 15.5, zMax - 0.55);
  backWin.rotation.y = Math.PI;
  backWin.userData.noAO = true;
  hall.add(backWin);

  // 4. Overhead Barrel-Vaulted Ceiling closing the entire length (ZERO void sky!)
  const vaultRadius = wallX + 0.5;
  const vaultGeo = new THREE.CylinderGeometry(
    vaultRadius,
    vaultRadius,
    hallLen + 6,
    36,
    1,
    true,
    0,
    Math.PI
  );
  // Rotate so semicircle arches upward along +Y spanning X in [-vaultRadius..+vaultRadius]
  vaultGeo.rotateZ(Math.PI / 2);
  vaultGeo.rotateY(Math.PI / 2);
  const vault = new THREE.Mesh(vaultGeo, vaultMat);
  vault.position.set(0, 18.8, zMid);
  vault.scale.y = 0.52;
  hall.add(vault);

  // Horizontal upper cornice beams along both side walls
  const corniceGeo = new THREE.BoxGeometry(2.4, 1.6, hallLen + 4);
  const leftCornice = new THREE.Mesh(corniceGeo, trimStoneMat);
  leftCornice.position.set(-halfW - 0.4, 18.8, zMid);
  const rightCornice = leftCornice.clone();
  rightCornice.position.x = halfW + 0.4;
  hall.add(leftCornice, rightCornice);

  // Subtle overhead clerestory skylight glow strips spaced gently along upper right vault
  const skylightCol = new THREE.Color(ks.hemiSky).multiplyScalar(0.95);
  const skylightMat = new THREE.MeshBasicMaterial({ color: skylightCol, side: THREE.DoubleSide });
  const skylightCount = Math.max(2, Math.round(hallLen / 46));
  for (let i = 0; i < skylightCount; i++) {
    const sz = zMin + ((i + 0.5) / skylightCount) * hallLen;
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(14, 18), skylightMat);
    panel.position.set(halfW * 0.42, 26.8, sz);
    panel.rotation.x = Math.PI / 2 + 0.25;
    panel.rotation.y = -0.35;
    panel.userData.noAO = true;
    hall.add(panel);
  }

  // 5. Repeating vaulted columns, overhead arches, Roman-arch candlelit alcoves & lanterns!
  const baySpacing = 16.5;
  const bayCount = Math.max(4, Math.floor(hallLen / baySpacing));
  const stepZ = hallLen / bayCount;

  const nicheTex = createAlcoveNicheTexture(ks.lanternColor, ks.wallBottom);
  const nicheMat = new THREE.MeshBasicMaterial({
    map: nicheTex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const nicheGeo = new THREE.PlaneGeometry(stepZ * 0.64, 19.5);
  const colShaftGeo = new THREE.CylinderGeometry(1.35, 1.62, 26.0, 12);
  const colCapGeo = new THREE.BoxGeometry(3.9, 1.25, 3.9);
  const colBaseGeo = new THREE.BoxGeometry(4.2, 1.6, 4.2);
  const sideArchGeo = new THREE.TorusGeometry(stepZ * 0.46, 0.78, 8, 20, Math.PI);
  const ribGeo = new THREE.TorusGeometry(vaultRadius - 1.2, 0.92, 8, 36, Math.PI);

  for (let i = 0; i <= bayCount; i++) {
    const z = zMax - i * stepZ;

    // Overhead barrel-vault rib arch spanning across corridor from left to right column
    const rib = new THREE.Mesh(ribGeo, darkTimberMat);
    rib.position.set(0, 18.8, z);
    rib.scale.y = 0.5;
    hall.add(rib);

    for (const side of [-1, 1] as const) {
      const pillar = new THREE.Group();
      pillar.position.set(side * halfW, -6.8, z);
      const shaft = new THREE.Mesh(colShaftGeo, i % 2 === 0 ? darkTimberMat : stoneMat);
      shaft.position.y = 13.0;
      shaft.receiveShadow = true;
      const cap = new THREE.Mesh(colCapGeo, trimStoneMat);
      cap.position.y = 25.8;
      const base = new THREE.Mesh(colBaseGeo, trimStoneMat);
      base.position.y = 0.8;
      pillar.add(shaft, cap, base);
      hall.add(pillar);

      // Bay between columns i and i+1
      if (i < bayCount) {
        const bayZ = z - stepZ * 0.5;

        const arch = new THREE.Mesh(sideArchGeo, trimStoneMat);
        arch.position.set(side * (halfW + 0.15), 11.4, bayZ);
        arch.rotation.y = Math.PI / 2;
        hall.add(arch);

        // Soft arched recessed stone alcove tinted with level lanternColor
        const niche = new THREE.Mesh(nicheGeo, nicheMat);
        niche.position.set(side * (wallX - 0.35), 4.6, bayZ);
        niche.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
        niche.userData.noAO = true;
        hall.add(niche);

        // Hanging lantern sconce on every second bay
        if (i % 2 === (side === -1 ? 0 : 1)) {
          const lanternSlot = new THREE.Group();
          lanternSlot.position.set(side * (halfW - 1.35), 6.2, bayZ);
          const fallback = buildLanternFallback(torchFlames, ks.lanternColor);
          fallback.scale.setScalar(2.4);
          lanternSlot.add(fallback);

          void loadGlbAsset('/assets/rolly/kitchen-lantern.glb')
            .then((glb) => {
              glb.scale.setScalar(2.6);
              lanternSlot.remove(fallback);
              lanternSlot.add(glb);
            })
            .catch(() => {});

          hall.add(lanternSlot);
        }
      }
    }
  }

  // 6. Budgeted 4 PointLights evenly spaced down the corridor for rich glare-free depth
  for (let i = 0; i < 4; i++) {
    const t = (i + 0.5) / 4;
    const lz = zMax - t * hallLen;
    const lx = (i % 2 === 0 ? -1 : 1) * (halfW * 0.48);
    const pt = new THREE.PointLight(ks.lanternColor, 62, 96, 1.35);
    pt.position.set(lx, 11.5, lz);
    hall.add(pt);
  }

  // 7. Grounded stone/walnut plinth pedestals + tall mouse-scale GLB landmarks lining flanks!
  const addGroundedLandmark = (
    url: string,
    fallback: THREE.Group,
    pos: [number, number, number],
    targetHeight: number,
    pedestalR: number,
    rotY = 0
  ): void => {
    const pedTopY = -0.35;
    const pedH = pedTopY - -6.8;
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(pedestalR, pedestalR * 1.12, pedH, 16),
      stoneMat
    );
    ped.position.set(pos[0], -6.8 + pedH * 0.5, pos[2]);
    ped.receiveShadow = true;
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(pedestalR * 1.06, pedestalR * 1.06, 0.45, 16),
      trimStoneMat
    );
    cap.position.set(pos[0], pedTopY - 0.12, pos[2]);
    cap.receiveShadow = true;
    hall.add(ped, cap);

    addMonumentalProp(hall, url, fallback, [pos[0], pedTopY + 0.1, pos[2]], targetHeight, rotY);
  };

  addGroundedLandmark(
    '/assets/rolly/kitchen-canister.glb',
    buildKitchenCanisterFallback(),
    [-halfW * 0.42, -6.8, zMin + 9.5],
    22.0,
    5.6,
    0.45
  );
  addGroundedLandmark(
    '/assets/rolly/copper-pot.glb',
    buildCopperPotFallback(),
    [halfW * 0.52, -6.8, zMin + 12.0],
    14.5,
    6.4,
    -0.55
  );
  addGroundedLandmark(
    '/assets/rolly/copper-pot.glb',
    buildCopperPotFallback(),
    [-halfW + 6.2, -6.8, zMax - hallLen * 0.34],
    13.5,
    5.8,
    0.72
  );
  addGroundedLandmark(
    '/assets/rolly/kitchen-canister.glb',
    buildKitchenCanisterFallback(),
    [halfW - 5.8, -6.8, zMax - hallLen * 0.56],
    19.5,
    5.2,
    -0.68
  );
  addGroundedLandmark(
    '/assets/rolly/copper-pot.glb',
    buildCopperPotFallback(),
    [-halfW + 6.4, -6.8, zMax - hallLen * 0.78],
    14.0,
    6.0,
    0.3
  );

  return hall;
}

// ============================================================================
// 5. FLOATING ATMOSPHERIC DUST MOTES
// ============================================================================

function buildDustMotes(
  ks: KitchenPalette,
  corridorBounds?: { zMin: number; zMax: number; halfW: number }
): {
  points: THREE.Points;
  update: (elapsedSec: number) => void;
} {
  const isCorridor = ks.hallLayout === 'corridor' && corridorBounds;
  const count = isCorridor ? 210 : 140;
  const rng = mulberry32(202612);
  const basePositions = new Float32Array(count * 3);
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const bc = ks.basinCenter ?? [0, 0, -24];

  for (let i = 0; i < count; i++) {
    let x: number;
    let z: number;
    let y: number;
    if (isCorridor && corridorBounds) {
      x = (rng() - 0.5) * corridorBounds.halfW * 1.45;
      z = corridorBounds.zMin + 6 + rng() * (corridorBounds.zMax - corridorBounds.zMin - 12);
      y = 0.8 + rng() * 17.0;
    } else {
      const r = Math.sqrt(rng()) * 22.0;
      const a = rng() * Math.PI * 2;
      x = bc[0] + Math.cos(a) * r;
      z = bc[2] + Math.sin(a) * r - rng() * 6.0;
      y = 0.8 + rng() * 14.0;
    }
    basePositions[i * 3] = x;
    basePositions[i * 3 + 1] = y;
    basePositions[i * 3 + 2] = z;
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    phases[i] = rng() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const moteCol = new THREE.Color(ks.hemiSky).lerp(new THREE.Color(ks.lanternColor), 0.35);
  const mat = new THREE.PointsMaterial({
    color: moteCol,
    size: 0.16,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.userData.noAO = true;

  const update = (elapsedSec: number): void => {
    const attr = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      const ph = phases[i];
      attr.setXYZ(
        i,
        basePositions[i * 3] + Math.sin(elapsedSec * 0.42 + ph) * 0.55,
        basePositions[i * 3 + 1] + Math.cos(elapsedSec * 0.35 + ph * 1.3) * 0.45,
        basePositions[i * 3 + 2] + Math.sin(elapsedSec * 0.3 + ph * 0.7) * 0.55
      );
    }
    attr.needsUpdate = true;
  };

  return { points, update };
}

// ============================================================================
// MAIN KITCHEN ENVIRONMENT BUILDER
// ============================================================================

export function buildKitchenEnvironment(level: LevelDef): BuiltEnvironment {
  const ks: KitchenPalette = level.kitchenStyle ?? DEFAULT_KITCHEN_STYLE;
  const group = new THREE.Group();
  group.name = `kitchenWorld_${level.id}`;

  const torchFlames: THREE.Mesh[] = [];
  const hazardCoilMats: THREE.MeshStandardMaterial[] = [];

  // Compute corridor bounds if elongated layout
  let corridorBounds: { zMin: number; zMax: number; halfW: number } | undefined;
  if (ks.hallLayout === 'corridor') {
    const rawZ = ks.hallZRange ?? [14, -135];
    const zMin = Math.min(rawZ[0], rawZ[1]) - 14;
    const zMax = Math.max(rawZ[0], rawZ[1]) + 14;
    const halfW = ks.hallHalfWidth ?? 26;
    corridorBounds = { zMin, zMax, halfW };
  }

  // 1. Adaptive vaulted indoor kitchen hall architecture & towering GLB landmarks
  if (ks.hallLayout === 'corridor' && corridorBounds) {
    group.add(buildCorridorKitchenHall(ks, corridorBounds, torchFlames));
  } else {
    group.add(buildCircularKitchenHall(ks, torchFlames));
  }

  // 2. Optional glossy white-cream porcelain basin matching physics rim radii
  if (ks.hasPorcelainBasin) {
    group.add(
      buildPorcelainBasin(
        ks.basinCenter ?? [0, 0, -24],
        ks.basinOuterRadius ?? 22,
        ks.basinInnerRadius ?? 15.8
      )
    );
  }

  // 3. Per-level WebGPU / TSL animated swirling liquid
  const waterY = level.waterY ?? -0.52;
  const water = buildSwirlingWater(ks, waterY, corridorBounds);
  group.add(water.mesh);

  // 4. High-craft culinary platforms + 100% Rapier-synced moving platforms
  const walnutMat = new THREE.MeshStandardMaterial({ color: '#3b2416', roughness: 0.74 });
  const walnutDeepMat = new THREE.MeshStandardMaterial({ color: '#28170d', roughness: 0.82 });
  const brassTrimMat = new THREE.MeshStandardMaterial({
    color: '#c89b44',
    roughness: 0.3,
    metalness: 0.84,
  });
  const copperFrameMat = new THREE.MeshStandardMaterial({
    color: '#b86838',
    roughness: 0.28,
    metalness: 0.82,
  });
  const marbleMap = createCounterMarbleMap();
  const boostTex = createButterBoostTexture();
  const wallRideMaps = createKitchenWallRideMaps();

  interface AnimatedStationaryPaddle {
    group: THREE.Group;
    baseY: number;
    baseRotX: number;
    baseRotZ: number;
    phase: number;
  }
  interface MovingPlatformMesh {
    def: PlatformDef;
    obj: THREE.Object3D;
  }

  const stationaryPaddles: AnimatedStationaryPaddle[] = [];
  const movingMeshes: MovingPlatformMesh[] = [];
  let paddleIdx = 0;

  for (const p of level.platforms) {
    if (p.kind === 'porcelain') continue;

    let platObj: THREE.Object3D;

    if (p.kind === 'paddle') {
      const paddleGroup = buildPaddlePlatform(p);
      platObj = paddleGroup;
      if (!p.motion) {
        stationaryPaddles.push({
          group: paddleGroup,
          baseY: p.pos[1],
          baseRotX: p.rot?.[0] ?? 0,
          baseRotZ: p.rot?.[2] ?? 0,
          phase: paddleIdx++ * 1.37,
        });
      }
    } else if (p.kind === 'hazard') {
      platObj = buildStoveBurnerHazard(p, hazardCoilMats);
    } else if (p.kind === 'wall_ride') {
      const wg = new THREE.Group();
      wg.position.set(p.pos[0], p.pos[1], p.pos[2]);
      if (p.rot) wg.rotation.set(p.rot[0], p.rot[1], p.rot[2]);
      const [sx, sy, sz] = p.size;

      const tileMat = new THREE.MeshPhysicalMaterial({
        map: wallRideMaps.albedoMap,
        normalMap: wallRideMaps.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.28,
        clearcoat: 0.58,
        clearcoatRoughness: 0.2,
      });
      const panel = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), tileMat);
      panel.castShadow = true;
      panel.receiveShadow = true;
      wg.add(panel);

      // Warm copper framing trim top & bottom
      const railH = 0.14;
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.08, railH, sz + 0.12), copperFrameMat);
      topRail.position.y = sy * 0.5 - railH * 0.35;
      const botRail = topRail.clone();
      botRail.position.y = -sy * 0.5 + railH * 0.35;
      wg.add(topRail, botRail);

      platObj = wg;
    } else {
      const platGroup = new THREE.Group();
      platGroup.position.set(p.pos[0], p.pos[1], p.pos[2]);
      if (p.rot) platGroup.rotation.set(p.rot[0], p.rot[1], p.rot[2]);
      const [sx, sy, sz] = p.size;

      if (p.kind === 'boost') {
        const topH = Math.min(0.26, sy * 0.32);
        const topSlab = new THREE.Mesh(
          new THREE.BoxGeometry(sx, topH, sz),
          new THREE.MeshPhysicalMaterial({
            map: boostTex,
            roughness: 0.24,
            clearcoat: 0.55,
            clearcoatRoughness: 0.22,
          })
        );
        topSlab.position.y = sy * 0.5 - topH * 0.5;
        topSlab.castShadow = true;
        topSlab.receiveShadow = true;
        platGroup.add(topSlab);

        // Raised brushed brass side rails
        const railW = 0.14;
        const railL = new THREE.Mesh(new THREE.BoxGeometry(railW, 0.14, sz), brassTrimMat);
        railL.position.set(-sx * 0.5 + railW * 0.5, sy * 0.5 + 0.02, 0);
        const railR = railL.clone();
        railR.position.x = sx * 0.5 - railW * 0.5;
        platGroup.add(railL, railR);

        const apronH = Math.max(0.26, sy - topH);
        const apron = new THREE.Mesh(
          new THREE.BoxGeometry(Math.max(0.4, sx - 0.26), apronH, Math.max(0.4, sz - 0.26)),
          walnutMat
        );
        apron.position.y = -sy * 0.5 + apronH * 0.5;
        apron.castShadow = true;
        apron.receiveShadow = true;
        platGroup.add(apron);
      } else if (p.kind === 'ramp') {
        const oak = createOakPlankPBR(Math.max(1, sx / 3.8), Math.max(1, sz / 3.8));
        const topH = Math.min(0.28, sy * 0.34);
        const topSlab = new THREE.Mesh(
          new THREE.BoxGeometry(sx, topH, sz),
          new THREE.MeshPhysicalMaterial({
            map: oak.map,
            normalMap: oak.normalMap,
            roughnessMap: oak.roughnessMap,
            roughness: 0.58,
            clearcoat: 0.28,
          })
        );
        topSlab.position.y = sy * 0.5 - topH * 0.5;
        topSlab.castShadow = true;
        topSlab.receiveShadow = true;
        platGroup.add(topSlab);

        const railL = new THREE.Mesh(new THREE.BoxGeometry(0.14, sy * 0.72, sz), brassTrimMat);
        railL.position.set(-sx * 0.5 + 0.07, 0.06, 0);
        const railR = railL.clone();
        railR.position.x = sx * 0.5 - 0.07;
        platGroup.add(railL, railR);

        const apronH = Math.max(0.26, sy - topH);
        const apron = new THREE.Mesh(
          new THREE.BoxGeometry(Math.max(0.4, sx - 0.32), apronH, Math.max(0.4, sz - 0.28)),
          walnutMat
        );
        apron.position.y = -sy * 0.5 + apronH * 0.5;
        apron.castShadow = true;
        apron.receiveShadow = true;
        platGroup.add(apron);
      } else if (sx <= 3.0) {
        // Narrow oak butcher-block balance beam with walnut end-caps & brass rivets
        const oak = createOakPlankPBR(Math.max(1, sx / 2.2), Math.max(1.5, sz / 2.8));
        const beamH = Math.max(0.24, sy * 0.62);
        const beamTop = new THREE.Mesh(
          new THREE.BoxGeometry(sx, beamH, sz),
          new THREE.MeshPhysicalMaterial({
            color: '#d49d64',
            map: oak.map,
            normalMap: oak.normalMap,
            normalScale: new THREE.Vector2(0.75, 0.75),
            roughnessMap: oak.roughnessMap,
            roughness: 0.6,
            clearcoat: 0.3,
          })
        );
        beamTop.position.y = sy * 0.5 - beamH * 0.5;
        beamTop.castShadow = true;
        beamTop.receiveShadow = true;
        platGroup.add(beamTop);

        const baseH = Math.max(0.18, sy - beamH);
        const beamBase = new THREE.Mesh(
          new THREE.BoxGeometry(Math.max(0.3, sx - 0.22), baseH, Math.max(0.3, sz - 0.24)),
          walnutMat
        );
        beamBase.position.y = -sy * 0.5 + baseH * 0.5;
        beamBase.castShadow = true;
        beamBase.receiveShadow = true;
        platGroup.add(beamBase);

        // Walnut end-caps & tiny brass rivets along beam ends
        const capGeo = new THREE.BoxGeometry(sx + 0.08, beamH * 0.92, 0.22);
        const capFront = new THREE.Mesh(capGeo, walnutDeepMat);
        capFront.position.set(0, sy * 0.5 - beamH * 0.5, sz * 0.5 - 0.08);
        const capBack = capFront.clone();
        capBack.position.z = -sz * 0.5 + 0.08;
        platGroup.add(capFront, capBack);

        const rivetGeo = new THREE.SphereGeometry(0.055, 8, 8);
        for (const rx of [-sx * 0.34, sx * 0.34]) {
          for (const rz of [-sz * 0.5 + 0.08, sz * 0.5 - 0.08]) {
            const rv = new THREE.Mesh(rivetGeo, brassTrimMat);
            rv.position.set(rx, sy * 0.5 + 0.005, rz);
            platGroup.add(rv);
          }
        }
      } else {
        // Veined cream-marble countertop with brass molding lip & dark walnut apron
        const topH = Math.min(0.26, sy * 0.3);
        const topSlab = new THREE.Mesh(
          new THREE.BoxGeometry(sx, topH, sz),
          new THREE.MeshPhysicalMaterial({
            color: '#ded3c2',
            map: marbleMap,
            roughness: 0.5,
            clearcoat: 0.22,
            clearcoatRoughness: 0.35,
          })
        );
        topSlab.position.y = sy * 0.5 - topH * 0.5;
        topSlab.castShadow = true;
        topSlab.receiveShadow = true;
        platGroup.add(topSlab);

        const brassH = 0.08;
        const brassLip = new THREE.Mesh(
          new THREE.BoxGeometry(Math.max(0.5, sx - 0.16), brassH, Math.max(0.5, sz - 0.16)),
          brassTrimMat
        );
        brassLip.position.y = sy * 0.5 - topH - brassH * 0.5;
        platGroup.add(brassLip);

        const apronH = Math.max(0.32, sy - topH - brassH);
        const apron = new THREE.Mesh(
          new THREE.BoxGeometry(Math.max(0.5, sx - 0.38), apronH, Math.max(0.5, sz - 0.38)),
          walnutMat
        );
        apron.position.y = -sy * 0.5 + apronH * 0.5;
        apron.castShadow = true;
        apron.receiveShadow = true;
        platGroup.add(apron);

        // Tall supporting walnut plinth ONLY on stationary flat wide balconies!
        const isFlat = !p.rot || (Math.abs(p.rot[0]) < 0.05 && Math.abs(p.rot[2]) < 0.05);
        if (!p.motion && isFlat && sx >= 5.0 && sz >= 4.0) {
          const plinthH = Math.max(7.8, p.pos[1] + 6.8);
          const plinth = new THREE.Mesh(
            new THREE.BoxGeometry(Math.max(1.0, sx - 1.2), plinthH, Math.max(1.0, sz - 1.2)),
            walnutDeepMat
          );
          plinth.position.y = -sy * 0.5 - plinthH * 0.5;
          plinth.receiveShadow = true;
          platGroup.add(plinth);
        }
      }

      platObj = platGroup;
    }

    if (p.motion) {
      movingMeshes.push({ def: p, obj: platObj });
    }
    group.add(platObj);
  }

  // 5. Props
  for (const prop of level.props) {
    group.add(buildProp(prop, torchFlames));
  }

  // 6. Checkpoints
  const checkpointFlags: THREE.Mesh[] = [];
  const poleMat = new THREE.MeshStandardMaterial({ color: '#422614', roughness: 0.72 });
  for (const cp of level.checkpoints) {
    const cg = new THREE.Group();
    cg.position.set(cp.pos[0] + 2.1, cp.pos[1] - 0.85, cp.pos[2]);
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

  // 7. Floating spinning 3D Swiss cheese wedges
  const collectibleMeshes: THREE.Group[] = [];
  for (const pos of level.collectibles) {
    const wedge = buildCheeseWedge();
    wedge.position.set(...pos);
    group.add(wedge);
    collectibleMeshes.push(wedge);
  }

  // 8. Finish Gantry Arch
  const gantry = buildGantryArch(level.goalPos);
  group.add(gantry.group);

  // 9. Atmospheric sunlit / candlelit dust motes
  const dust = buildDustMotes(ks, corridorBounds);
  group.add(dust.points);

  // Per-frame animation hook synced 100% with Rapier kinematic simTime!
  const update = (_dt: number, elapsedSec: number, simTime?: number): void => {
    const t = simTime ?? elapsedSec;

    water.uniforms.uTime.value = elapsedSec;
    water.rippleNormalMap.offset.set(
      elapsedSec * 0.028 + Math.sin(elapsedSec * 0.32) * 0.055,
      -elapsedSec * 0.022 + Math.cos(elapsedSec * 0.26) * 0.045
    );

    // 100% lockstep moving platforms
    for (const mp of movingMeshes) {
      evalPlatformPose(mp.def, t, mp.obj.position, mp.obj.rotation);
    }

    // Subtle organic bob/sway on stationary floating paddles only
    for (const pad of stationaryPaddles) {
      pad.group.position.y = pad.baseY + Math.sin(elapsedSec * 1.45 + pad.phase) * 0.022;
      pad.group.rotation.x = pad.baseRotX + Math.sin(elapsedSec * 1.05 + pad.phase) * 0.011;
      pad.group.rotation.z = pad.baseRotZ + Math.cos(elapsedSec * 0.92 + pad.phase) * 0.013;
    }

    // Subtle sizzling stove-burner coil glow pulse
    if (hazardCoilMats.length > 0) {
      const glow = 1.42 + Math.sin(elapsedSec * 4.4) * 0.28 + Math.cos(elapsedSec * 9.1) * 0.1;
      for (const cm of hazardCoilMats) {
        cm.emissiveIntensity = glow;
      }
    }

    dust.update(elapsedSec);
  };

  return {
    group,
    checkpointFlags,
    goalHalo: gantry.halo,
    cloudUniforms: water.uniforms,
    torchFlames,
    collectibleMeshes,
    update,
  };
}
