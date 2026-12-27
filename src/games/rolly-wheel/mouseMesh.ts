import * as THREE from 'three';
import { MeshPhysicalNodeMaterial } from 'three/webgpu';
import {
  clamp,
  color,
  dot,
  float,
  max,
  normalView,
  positionViewDirection,
  pow,
} from 'three/tsl';

// ============================================================================
// ROLLY MOUSE RIG INTERFACE (backward-compatible with engine.ts)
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
  head?: THREE.Group;
  bowGroup?: THREE.Group;
  setFallPose?: (progress: number, tipDir: number, settle: number) => void;
}

// ============================================================================
// DETERMINISTIC HELPERS & PROCEDURAL PBR TEXTURES
// ============================================================================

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

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  wrap: THREE.Wrapping = THREE.RepeatWrapping
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  wrap: THREE.Wrapping = THREE.RepeatWrapping
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d', { willReadFrequently: true })!;
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const [nCanvas, nCtx] = makeCanvas(w, h);
  const dst = nCtx.createImageData(w, h);
  const out = dst.data;

  const sample = (x: number, y: number): number => {
    const cx = wrap === THREE.RepeatWrapping ? ((x % w) + w) % w : Math.max(0, Math.min(w - 1, x));
    const cy = wrap === THREE.RepeatWrapping ? ((y % h) + h) % h : Math.max(0, Math.min(h - 1, y));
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
  return finalizeTexture(nCanvas, false, wrap);
}

/**
 * Generates tileable fine flocked plush velvet maps (512x512):
 * - albedo: warm ivory-cream #f6f1ea base with subtle warm creamy AO in lower/crease UV band
 * - normal: gentle Sobel micro-velvet fiber normal map
 * - roughness: soft matte flocked range (~0.81 - 0.92)
 */
function createPlushVelvetMaps(): {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const rng = mulberry32(90210);

  const [aCanvas, aCtx] = makeCanvas(size, size);
  const [hCanvas, hCtx] = makeCanvas(size, size);
  const [rCanvas, rCtx] = makeCanvas(size, size);

  // Warm ivory-cream vertical plush gradient (slightly warmer peach-cream AO near bottom edge)
  const bg = aCtx.createLinearGradient(0, 0, 0, size);
  bg.addColorStop(0.0, '#f8f3ec');
  bg.addColorStop(0.45, '#f6f1ea');
  bg.addColorStop(0.82, '#f2e9de');
  bg.addColorStop(1.0, '#e8dacb');
  aCtx.fillStyle = bg;
  aCtx.fillRect(0, 0, size, size);

  // Base height & matte roughness
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d9d9d9'; // ~0.85 roughness
  rCtx.fillRect(0, 0, size, size);

  // Pixel-level fine flocked velvet micro-grain (tileable soft noise)
  const aImg = aCtx.getImageData(0, 0, size, size);
  const hImg = hCtx.getImageData(0, 0, size, size);
  const rImg = rCtx.getImageData(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const n1 = rng() - 0.5;
      // Soft periodic macro cloudiness so velvet feels organic, not flat plastic
      const wave =
        Math.sin((x / size) * Math.PI * 6) * Math.cos((y / size) * Math.PI * 6) * 0.35 +
        Math.sin((x / size) * Math.PI * 14 + (y / size) * Math.PI * 8) * 0.25;

      const deltaA = Math.round(n1 * 5 + wave * 3);
      aImg.data[idx] = Math.min(255, Math.max(0, aImg.data[idx] + deltaA));
      aImg.data[idx + 1] = Math.min(255, Math.max(0, aImg.data[idx + 1] + Math.round(deltaA * 0.96)));
      aImg.data[idx + 2] = Math.min(255, Math.max(0, aImg.data[idx + 2] + Math.round(deltaA * 0.88)));

      const hv = Math.min(255, Math.max(0, Math.round(128 + n1 * 48 + wave * 18)));
      hImg.data[idx] = hv;
      hImg.data[idx + 1] = hv;
      hImg.data[idx + 2] = hv;

      const rv = Math.min(242, Math.max(204, Math.round(218 + n1 * 18 - wave * 8)));
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Subtle short brushed plush fiber strokes (wrapped across tile borders)
  aCtx.lineCap = 'round';
  hCtx.lineCap = 'round';
  for (let i = 0; i < 2400; i++) {
    const px = rng() * size;
    const py = rng() * size;
    const ang = -Math.PI / 2 + (rng() - 0.5) * 0.75;
    const len = 3 + rng() * 6;
    const dx = Math.cos(ang) * len;
    const dy = Math.sin(ang) * len;
    const bright = rng() > 0.45;

    aCtx.strokeStyle = bright ? 'rgba(255,252,247,0.09)' : 'rgba(222,204,186,0.08)';
    aCtx.lineWidth = 0.8 + rng() * 0.8;
    hCtx.strokeStyle = bright ? 'rgba(182,182,182,0.16)' : 'rgba(84,84,84,0.16)';
    hCtx.lineWidth = 0.9 + rng() * 0.8;

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (px + ox < -12 || px + ox > size + 12 || py + oy < -12 || py + oy > size + 12) continue;
        aCtx.beginPath();
        aCtx.moveTo(px + ox, py + oy);
        aCtx.lineTo(px + ox + dx, py + oy + dy);
        aCtx.stroke();

        hCtx.beginPath();
        hCtx.moveTo(px + ox, py + oy);
        hCtx.lineTo(px + ox + dx, py + oy + dy);
        hCtx.stroke();
      }
    }
  }

  return {
    albedoMap: finalizeTexture(aCanvas, true, THREE.RepeatWrapping),
    normalMap: heightCanvasToNormalTexture(hCanvas, 0.42, THREE.RepeatWrapping),
    roughnessMap: finalizeTexture(rCanvas, false, THREE.RepeatWrapping),
  };
}

/**
 * Generates radial dusty-rose-to-peach inner ear texture (512x512).
 * UV (0.5, 0.5) sits at the center of the concave ear dish; UV radius 1.0 fades into soft ivory rim.
 */
function createInnerEarMap(): THREE.CanvasTexture {
  const size = 512;
  const rng = mulberry32(42424);
  const [canvas, ctx] = makeCanvas(size, size);

  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.58,
    size * 0.04,
    size * 0.5,
    size * 0.52,
    size * 0.5
  );
  grad.addColorStop(0.0, '#d88383');
  grad.addColorStop(0.28, '#e39693');
  grad.addColorStop(0.56, '#ecb0a7');
  grad.addColorStop(0.8, '#f4d3cb');
  grad.addColorStop(0.95, '#f6ebe3');
  grad.addColorStop(1.0, '#f6f1ea');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle warm inner vascular glow hint near lower base
  const core = ctx.createRadialGradient(
    size * 0.5,
    size * 0.72,
    size * 0.01,
    size * 0.5,
    size * 0.68,
    size * 0.28
  );
  core.addColorStop(0.0, 'rgba(208, 108, 112, 0.28)');
  core.addColorStop(1.0, 'rgba(208, 108, 112, 0.0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  // Fine soft flocked fuzz inside the ear
  for (let i = 0; i < 1600; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,244,238,0.08)' : 'rgba(186,105,105,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }

  return finalizeTexture(canvas, true, THREE.ClampToEdgeWrapping);
}

/**
 * Soft feathered radial blush decal texture for rosy cheeks.
 */
function createBlushMap(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const g = ctx.createRadialGradient(size * 0.5, size * 0.5, 2, size * 0.5, size * 0.5, size * 0.48);
  g.addColorStop(0.0, 'rgba(238, 134, 134, 0.72)');
  g.addColorStop(0.45, 'rgba(242, 160, 152, 0.36)');
  g.addColorStop(1.0, 'rgba(246, 200, 192, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finalizeTexture(canvas, true, THREE.ClampToEdgeWrapping);
}

/**
 * Subtle woven grosgrain/satin ribbon texture for the red neck bow & streamers.
 */
function createRibbonMaps(): {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 256;
  const rng = mulberry32(7711);
  const [aCanvas, aCtx] = makeCanvas(size, size);
  const [hCanvas, hCtx] = makeCanvas(size, size);

  aCtx.fillStyle = '#d9282c';
  aCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  // Subtle cross-rib grosgrain sheen lines
  for (let y = 0; y < size; y += 3) {
    const shade = (y % 6 === 0) ? 1 : -1;
    aCtx.fillStyle = shade > 0 ? 'rgba(255,96,96,0.06)' : 'rgba(120,10,16,0.08)';
    aCtx.fillRect(0, y, size, 1.5);
    hCtx.fillStyle = shade > 0 ? '#9c9c9c' : '#646464';
    hCtx.fillRect(0, y, size, 1.5);
  }
  for (let i = 0; i < 600; i++) {
    const x = rng() * size;
    const y = rng() * size;
    aCtx.fillStyle = rng() > 0.5 ? 'rgba(255,150,145,0.04)' : 'rgba(90,8,12,0.04)';
    aCtx.fillRect(x, y, 3, 1);
  }

  return {
    albedoMap: finalizeTexture(aCanvas, true, THREE.RepeatWrapping),
    normalMap: heightCanvasToNormalTexture(hCanvas, 0.35, THREE.RepeatWrapping),
  };
}

// ============================================================================
// WEBGPU / TSL WARM SUBSURFACE & VELVET RIM SHADER
// ============================================================================

interface PlushShaderOpts {
  cacheKey: string;
  sssColor: string;
  shadowLift: number;
  rimStrength: number;
  translucency: number;
}

function applyPlushSubsurfaceShader(mat: MeshPhysicalNodeMaterial, opts: PlushShaderOpts): void {
  const ndotv = clamp(dot(normalView, positionViewDirection), float(0.0), float(1.0));
  const fres = pow(max(float(1.0).sub(ndotv), float(0.0001)), float(2.25));
  mat.emissiveNode = color(new THREE.Color(opts.sssColor)).mul(
    fres
      .mul(float(opts.rimStrength))
      .add(fres.mul(fres).mul(float(opts.translucency)))
      .add(float(opts.shadowLift * 0.28))
  );
}

// ============================================================================
// CUSTOM SCULPTED GEOMETRY BUILDERS
// ============================================================================

/** Welds seam normals on a LatheGeometry so theta=0 and theta=2pi share smooth normals. */
function weldLatheSeamNormals(geo: THREE.LatheGeometry, profileCount: number, radialSegments: number): void {
  const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
  const stride = profileCount;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();

  for (let p = 0; p < profileCount; p++) {
    const i0 = p;
    const i1 = radialSegments * stride + p;
    if (i1 >= norm.count) continue;
    a.fromBufferAttribute(norm, i0);
    b.fromBufferAttribute(norm, i1);
    a.add(b).normalize();
    norm.setXYZ(i0, a.x, a.y, a.z);
    norm.setXYZ(i1, a.x, a.y, a.z);
  }
  norm.needsUpdate = true;
}

/** Smooth continuous pear-shaped plush body flowing from plump rump to soft neck. */
function createPearBodyGeometry(): THREE.BufferGeometry {
  const profilePts: THREE.Vector2[] = [
    new THREE.Vector2(0.002, 0.03),
    new THREE.Vector2(0.09, 0.038),
    new THREE.Vector2(0.175, 0.062),
    new THREE.Vector2(0.242, 0.102),
    new THREE.Vector2(0.285, 0.155),
    new THREE.Vector2(0.302, 0.215),
    new THREE.Vector2(0.301, 0.275),
    new THREE.Vector2(0.287, 0.335),
    new THREE.Vector2(0.261, 0.392),
    new THREE.Vector2(0.228, 0.445),
    new THREE.Vector2(0.194, 0.492),
    new THREE.Vector2(0.162, 0.534),
    new THREE.Vector2(0.142, 0.572),
    new THREE.Vector2(0.132, 0.605),
    new THREE.Vector2(0.09, 0.635),
    new THREE.Vector2(0.002, 0.65),
  ];

  // Interpolate into smooth high-res curve
  const spline = new THREE.SplineCurve(profilePts);
  const smoothPts = spline.getPoints(34).map((p) => new THREE.Vector2(Math.max(0.002, p.x), p.y));
  const radialSegs = 48;
  const geo = new THREE.LatheGeometry(smoothPts, radialSegs);

  // Subtle organic sculpting: plump cozy rump (+Z), soft rounded belly (-Z), gentle pear width
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const hT = THREE.MathUtils.clamp((y - 0.03) / 0.58, 0, 1);
    const lowerWeight = Math.exp(-Math.pow((hT - 0.28) / 0.24, 2));

    // Slightly wider plump hips
    x *= 1.0 + lowerWeight * 0.06;
    // Soft plush rump push backward (+Z) for charming rear silhouette
    if (z > 0) {
      z *= 1.0 + lowerWeight * 0.09;
    } else {
      z *= 1.0 + Math.exp(-Math.pow((hT - 0.34) / 0.25, 2)) * 0.04;
    }
    // Slight forward lean at neck/shoulders for natural seated riding posture
    const upperLean = THREE.MathUtils.smoothstep(hT, 0.45, 1.0);
    z -= upperLean * 0.024;

    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  weldLatheSeamNormals(geo, smoothPts.length, radialSegs);
  return geo;
}

/** Smooth high-res stylized chibi mouse head with chubby cheeks & blended muzzle/snout. */
function createSculptedHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.298, 56, 42);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Base proportions: slightly wide plush head, gently soft crown
    x *= 1.06;
    y *= 0.96;
    z *= 1.0;

    // Normalize direction for organic smooth displacement
    const r = Math.hypot(x, y, z) || 1;
    const nx = x / r;
    const ny = y / r;
    const nz = z / r;

    // Chubby lower plush cheeks (wide & soft on lower-front/sides)
    const cheekSide = Math.exp(-Math.pow((Math.abs(nx) - 0.72) / 0.34, 2));
    const cheekY = Math.exp(-Math.pow((ny + 0.28) / 0.36, 2));
    const cheekZ = Math.exp(-Math.pow((nz + 0.16) / 0.62, 2));
    const cheekBulge = cheekSide * cheekY * cheekZ * 0.068;
    x += Math.sign(x) * cheekBulge * 0.92;
    y -= cheekBulge * 0.16;
    z -= cheekBulge * 0.18;

    // Soft rounded lower jaw fill
    const jaw = Math.exp(-Math.pow((ny + 0.78) / 0.32, 2));
    x *= 1.0 + jaw * 0.05;

    // Smoothly blended protruding muzzle/snout facing -Z (zero seam!)
    const frontFactor = Math.max(0, -nz);
    const snoutCore =
      Math.pow(frontFactor, 2.2) *
      Math.exp(-Math.pow((ny + 0.28) / 0.34, 2)) *
      Math.exp(-Math.pow(nx / 0.48, 2));
    const snoutBridge =
      Math.pow(frontFactor, 1.5) *
      Math.exp(-Math.pow((ny + 0.16) / 0.44, 2)) *
      Math.exp(-Math.pow(nx / 0.56, 2));

    z -= snoutCore * 0.175 + snoutBridge * 0.042;
    y -= snoutCore * 0.022;
    // Slight narrowing toward snout tip so it forms a cute tapered mouse muzzle
    const muzzleTaper = Math.exp(-Math.pow((nz + 0.95) / 0.36, 2)) * Math.exp(-Math.pow((ny + 0.26) / 0.32, 2));
    x *= 1.0 - muzzleTaper * 0.09;

    // Tiny adorable twin whisker-pad puffs below the nose
    const padX = Math.exp(-Math.pow((Math.abs(nx) - 0.19) / 0.16, 2));
    const padY = Math.exp(-Math.pow((ny + 0.36) / 0.16, 2));
    const padZ = Math.pow(Math.max(0, -nz), 3.0);
    z -= padX * padY * padZ * 0.028;

    // Very gentle recessed socket beds for eyes so glossy eyes nestle softly
    for (const sx of [-1, 1]) {
      const dx = nx - sx * 0.42;
      const dy = ny - 0.02;
      const dz = nz + 0.89;
      const eyeDistSq = dx * dx + dy * dy + dz * dz;
      const socket = Math.exp(-eyeDistSq / 0.032) * 0.014;
      z += socket;
      x -= sx * socket * 0.35;
    }

    // Soft plump back of skull (hero silhouette viewed from behind!)
    if (nz > 0) {
      z += Math.pow(nz, 1.6) * Math.exp(-Math.pow((ny - 0.06) / 0.65, 2)) * 0.018;
    }

    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted cupped petal/dish mouse ear with plump rounded rim (zero flat cylinders!).
 * Base of the ear sits near local (0, 0, 0) and rises upward along +Y so rotation.z tilts naturally.
 * Front concave dish faces -Z (toward the mouse's front); plump ivory back faces +Z (toward camera).
 */
function createCuppedEarShellGeometry(isInnerDish: boolean): THREE.BufferGeometry {
  const segU = 40; // angular around petal
  const segV = 18; // center to rim

  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const earW = isInnerDish ? 0.148 : 0.212;
  const earH = isInnerDish ? 0.156 : 0.222;
  // Share outer ear's vertical center so inner dish sits dead-center inside the rim!
  const centerY = 0.222 * 0.84;

  // Outline silhouette: lush plump rounded petal slightly narrower at bottom root
  const evalOutline = (ang: number, rNorm: number): { x: number; y: number } => {
    const cx = Math.cos(ang);
    const sy = Math.sin(ang);
    // Slightly fuller upper-side cheeks, softly tucked base
    const topFullness = 1.0 + 0.08 * Math.max(0, sy) - 0.06 * Math.max(0, -sy);
    const sidePinch = 1.0 - 0.1 * Math.pow(Math.max(0, -sy), 2.0);
    return {
      x: cx * earW * rNorm * topFullness * sidePinch,
      y: centerY + sy * earH * rNorm * (1.0 - 0.03 * cx * cx),
    };
  };

  const evalOuterFrontZ = (rNorm: number): number => {
    const s = THREE.MathUtils.clamp(rNorm, 0, 1);
    return -0.018 + 0.016 * (1 - s * s) - 0.032 * Math.sin(Math.pow(s, 1.8) * Math.PI);
  };

  if (isInnerDish) {
    // Single gently concave dish nestled strictly inside the front (-Z) cavity
    const innerScale = 0.7;
    for (let iv = 0; iv <= segV; iv++) {
      const rNorm = iv / segV;
      const bowlZ = evalOuterFrontZ(rNorm * innerScale) - 0.005;
      for (let iu = 0; iu <= segU; iu++) {
        const ang = (iu / segU) * Math.PI * 2;
        const p = evalOutline(ang, rNorm);
        // Gentle cup curvature around vertical axis (matching outer ear shell)
        const cupZ = bowlZ - p.x * p.x * 0.44;
        vertices.push(p.x, p.y, cupZ);
        uvs.push(0.5 + Math.cos(ang) * rNorm * 0.49, 0.5 - Math.sin(ang) * rNorm * 0.49);
      }
    }
    const row = segU + 1;
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * row + iu;
        const b = a + 1;
        const c = (iv + 1) * row + iu;
        const d = c + 1;
        // Outward normal points strictly toward -Z (front face of ear)
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }
  } else {
    // Closed plump sculpted dish shell: front concave face -> thick rounded pillow rim -> plump convex back
    // Parameterize phi from 0 (front center, -Z) -> PI/2 (equator) -> PI (back center, +Z)
    const totalRings = segV * 2 + 6;
    for (let iv = 0; iv <= totalRings; iv++) {
      const t = iv / totalRings;
      const phi = t * Math.PI;
      const sinPhi = Math.sin(phi);
      const cosPhi = Math.cos(phi);

      const rNorm = Math.pow(Math.max(0, sinPhi), 0.78);
      // C0/C1 seamless transition across phi = PI/2 at z = -0.018
      const zBase =
        cosPhi >= 0
          ? evalOuterFrontZ(rNorm)
          : -0.018 + Math.pow(Math.abs(cosPhi), 0.72) * 0.088;

      for (let iu = 0; iu <= segU; iu++) {
        const ang = (iu / segU) * Math.PI * 2;
        const p = evalOutline(ang, rNorm);
        const rootThick = Math.exp(-Math.pow((Math.sin(ang) + 1.0) / 0.65, 2)) * rNorm * 0.014;
        // Cup inward slightly toward the front (-Z) across the width
        const cupCurve = -(p.x * p.x) * 0.44;
        const zFinal = zBase + cupCurve + (cosPhi < 0 ? rootThick : -rootThick * 0.2);

        vertices.push(p.x, p.y, zFinal);
        uvs.push(0.5 + p.x / (earW * 2.1), 0.1 + p.y / (earH * 2.2));
      }
    }

    const row = segU + 1;
    for (let iv = 0; iv < totalRings; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * row + iu;
        const b = a + 1;
        const c = (iv + 1) * row + iu;
        const d = c + 1;
        // Outward-facing normals on both front (-Z) and back (+Z) hemispheres
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Weld angular seam normals (iu=0 and iu=segU)
  const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
  const row = segU + 1;
  const nA = new THREE.Vector3();
  const nB = new THREE.Vector3();
  const rings = isInnerDish ? segV : segV * 2 + 6;
  for (let iv = 0; iv <= rings; iv++) {
    const i0 = iv * row;
    const i1 = iv * row + segU;
    nA.fromBufferAttribute(norm, i0);
    nB.fromBufferAttribute(norm, i1);
    nA.add(nB).normalize();
    norm.setXYZ(i0, nA.x, nA.y, nA.z);
    norm.setXYZ(i1, nA.x, nA.y, nA.z);
  }
  norm.needsUpdate = true;

  return geo;
}

/**
 * Custom variable-radius ring-extruded BufferGeometry along a CatmullRomCurve3.
 * Uses parallel-transport frames (zero twist/kinking!) with smooth rounded end caps.
 */
function createVariableTubeGeometry(
  curve: THREE.CatmullRomCurve3,
  radiusAt: (t: number) => number,
  tubularSegments = 36,
  radialSegments = 16,
  capStart = true,
  capEnd = true
): THREE.BufferGeometry {
  const points = curve.getPoints(tubularSegments);
  const tangents: THREE.Vector3[] = [];
  for (let i = 0; i <= tubularSegments; i++) {
    tangents.push(curve.getTangent(i / tubularSegments).normalize());
  }

  // Parallel-transport frame (Bishop frame) avoids Frenet flips on gentle S-curves
  const normals: THREE.Vector3[] = [];
  const binormals: THREE.Vector3[] = [];

  const t0 = tangents[0];
  const ref = Math.abs(t0.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const n0 = new THREE.Vector3().crossVectors(t0, ref).normalize();
  const b0 = new THREE.Vector3().crossVectors(t0, n0).normalize();
  normals.push(n0);
  binormals.push(b0);

  const axis = new THREE.Vector3();
  const q = new THREE.Quaternion();
  for (let i = 1; i <= tubularSegments; i++) {
    const prevT = tangents[i - 1];
    const currT = tangents[i];
    const prevN = normals[i - 1].clone();
    axis.crossVectors(prevT, currT);
    const sinLen = axis.length();
    if (sinLen > 1e-6) {
      axis.divideScalar(sinLen);
      const angle = Math.acos(THREE.MathUtils.clamp(prevT.dot(currT), -1, 1));
      q.setFromAxisAngle(axis, angle);
      prevN.applyQuaternion(q);
    }
    prevN.normalize();
    normals.push(prevN);
    binormals.push(new THREE.Vector3().crossVectors(currT, prevN).normalize());
  }

  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushRing = (center: THREE.Vector3, n: THREE.Vector3, b: THREE.Vector3, r: number, v: number): void => {
    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      vertices.push(
        center.x + r * (cos * n.x + sin * b.x),
        center.y + r * (cos * n.y + sin * b.y),
        center.z + r * (cos * n.z + sin * b.z)
      );
      uvs.push(u, v);
    }
  };

  let ringCount = 0;
  // Optional rounded start cap
  if (capStart) {
    const rStart = radiusAt(0);
    const capSteps = 3;
    for (let s = capSteps; s >= 1; s--) {
      const frac = s / (capSteps + 1);
      const c = points[0].clone().addScaledVector(tangents[0], -rStart * frac * 0.72);
      const r = rStart * Math.sqrt(Math.max(0.0004, 1 - frac * frac));
      pushRing(c, normals[0], binormals[0], r, 0);
      ringCount++;
    }
  }

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    pushRing(points[i], normals[i], binormals[i], radiusAt(t), t);
    ringCount++;
  }

  // Optional smooth hemispherical rounded tip cap
  if (capEnd) {
    const lastIdx = tubularSegments;
    const rEnd = radiusAt(1);
    const capSteps = 4;
    for (let s = 1; s <= capSteps; s++) {
      const frac = s / capSteps;
      const c = points[lastIdx].clone().addScaledVector(tangents[lastIdx], rEnd * frac * 0.92);
      const r = Math.max(0.0008, rEnd * Math.sqrt(Math.max(0, 1 - frac * frac)));
      pushRing(c, normals[lastIdx], binormals[lastIdx], r, 1);
      ringCount++;
    }
  }

  const row = radialSegments + 1;
  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * row + j;
      const b = a + 1;
      const c = (i + 1) * row + j;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Plump sculpted 3D bow loop geometry (closed pinched teardrop ribbon shell).
 * Anchored at (0,0,0) and balloons outward along +X (mirror via side sign sx).
 */
function createBowLoopGeometry(sx: number): THREE.BufferGeometry {
  const segU = 26; // around loop path
  const segV = 14; // around ribbon cross-section
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iu = 0; iu <= segU; iu++) {
    const t = iu / segU; // 0..1 around loop
    const theta = t * Math.PI * 2;
    // Centerline of plump teardrop bow loop
    const pinch = Math.pow(Math.sin(t * Math.PI), 0.72); // 0 at knot, 1 at outer bend
    const loopLen = 0.132;
    const cx = sx * (0.012 + (1 - Math.cos(theta)) * 0.5 * loopLen);
    const cy = Math.sin(theta) * 0.036 * (0.35 + 0.65 * pinch);
    const cz = 0.014 + Math.sin(t * Math.PI) * 0.024;

    // Cross-section expands wide & puffy at outer curve, pinches softly near knot
    const ribbonHalfH = 0.022 + 0.034 * pinch;
    const ribbonHalfZ = 0.014 + 0.022 * pinch;

    // Slight gentle crease dimple along center of loop front
    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const phi = v * Math.PI * 2;
      const yOff = Math.sin(phi) * ribbonHalfH;
      const zOff = Math.cos(phi) * ribbonHalfZ;
      const pleat = Math.exp(-Math.pow(yOff / 0.022, 2)) * pinch * 0.008;
      // Tilt both left and right loops slightly upward symmetrically as they fan out
      const tilt = (Math.abs(cx) / loopLen) * 0.018;

      vertices.push(cx, cy + yOff + tilt, cz + zOff - Math.sign(zOff) * pleat);
      uvs.push(t, v);
    }
  }

  const row = segV + 1;
  for (let iu = 0; iu < segU; iu++) {
    for (let iv = 0; iv < segV; iv++) {
      const a = iu * row + iv;
      const b = a + 1;
      const c = (iu + 1) * row + iv;
      const d = c + 1;
      if (sx > 0) {
        indices.push(a, c, b);
        indices.push(b, c, d);
      } else {
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Thin gracefully curved ribbon streamer with real subtle thickness and soft swallowtail tip.
 * Flows smoothly backward (+Z), slightly outward (sx * X), and gently down (-Y) from knot.
 */
function createRibbonStreamerGeometry(
  points: THREE.Vector3[],
  baseWidth: number,
  midWidth: number,
  tipWidth: number,
  thickness = 0.009,
  twistAmp = 0.25
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const segLen = 28;
  const segW = 6; // ribbon width slices
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const upWorld = new THREE.Vector3(0, 1, 0);

  // Two faces (top/back & bottom/front) joined along thin bevelled edges
  const buildSide = (sideSign: number, baseIdx: number): void => {
    for (let il = 0; il <= segLen; il++) {
      const t = il / segLen;
      const p = curve.getPoint(t);
      const tang = curve.getTangent(t).normalize();
      const side = new THREE.Vector3().crossVectors(tang, upWorld);
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
      side.normalize();
      const surfNorm = new THREE.Vector3().crossVectors(side, tang).normalize();

      // Gentle fluttering twist along ribbon length
      const twist = Math.sin(t * Math.PI * 1.4) * twistAmp;
      const cosT = Math.cos(twist);
      const sinT = Math.sin(twist);
      const rotSide = side.clone().multiplyScalar(cosT).addScaledVector(surfNorm, sinT);
      const rotNorm = surfNorm.clone().multiplyScalar(cosT).addScaledVector(side, -sinT);

      // Graceful width profile
      const w =
        t < 0.55
          ? THREE.MathUtils.lerp(baseWidth, midWidth, t / 0.55)
          : THREE.MathUtils.lerp(midWidth, tipWidth, (t - 0.55) / 0.45);
      // Slight rounded thickness tapering near edges and tip
      const centerThick = thickness * (1.0 - 0.35 * t);

      for (let iw = 0; iw <= segW; iw++) {
        const u = iw / segW; // 0..1 across width
        const centered = u * 2 - 1; // -1..1
        // Soft swallowtail notch at the very end (t > 0.88)
        const notch = t > 0.84 ? Math.max(0, 1 - Math.abs(centered)) * ((t - 0.84) / 0.16) * 0.036 : 0;
        const posPt = p
          .clone()
          .addScaledVector(rotSide, centered * w * 0.5)
          .addScaledVector(tang, -notch);

        const edgeCurve = Math.sqrt(Math.max(0.08, 1 - centered * centered * 0.88));
        posPt.addScaledVector(rotNorm, sideSign * centerThick * 0.5 * edgeCurve);

        vertices.push(posPt.x, posPt.y, posPt.z);
        uvs.push(u, t);
      }
    }

    const row = segW + 1;
    for (let il = 0; il < segLen; il++) {
      for (let iw = 0; iw < segW; iw++) {
        const a = baseIdx + il * row + iw;
        const b = a + 1;
        const c = baseIdx + (il + 1) * row + iw;
        const d = c + 1;
        if (sideSign > 0) {
          indices.push(a, b, c);
          indices.push(b, d, c);
        } else {
          indices.push(a, c, b);
          indices.push(b, c, d);
        }
      }
    }
  };

  buildSide(1, 0);
  const sideVertCount = (segLen + 1) * (segW + 1);
  buildSide(-1, sideVertCount);

  // Stitch side edges so ribbon is a clean solid shell
  const row = segW + 1;
  for (let il = 0; il < segLen; il++) {
    // Left edge (iw = 0), outward normal = -rotSide
    const t0 = il * row;
    const t1 = (il + 1) * row;
    const b0 = sideVertCount + il * row;
    const b1 = sideVertCount + (il + 1) * row;
    indices.push(t0, t1, b0);
    indices.push(t1, b1, b0);

    // Right edge (iw = segW), outward normal = +rotSide
    const tr0 = il * row + segW;
    const tr1 = (il + 1) * row + segW;
    const br0 = sideVertCount + il * row + segW;
    const br1 = sideVertCount + (il + 1) * row + segW;
    indices.push(tr0, br0, tr1);
    indices.push(tr1, br0, br1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Contoured plush foot geometry (single closed BufferGeometry so leftFoot/rightFoot remain THREE.Mesh).
 * Slightly flattened bottom seated cleanly near -0.036, soft rounded heel, gently wider forefoot with 3 cute toe lobes.
 */
function createSculptedFootGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.068, 28, 20);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / 0.068;
    const ny = y / 0.068;
    const nz = z / 0.068;

    // Elongate forward (-Z is front of mouse)
    z *= 1.56;
    x *= 0.92;
    y *= 0.6;

    // Slightly wider plump forefoot, gently narrower rounded heel
    const frontFactor = THREE.MathUtils.clamp(-nz, 0, 1);
    x *= 1.0 + frontFactor * 0.24 - THREE.MathUtils.clamp(nz, 0, 1) * 0.14;

    // Flatten sole softly so feet look grounded on wheel / planks
    if (y < -0.012) {
      y = -0.012 + (y + 0.012) * 0.42;
    }

    // Subtle 3-toe contour lobes sculpted on the front margin
    if (nz < -0.35 && ny > -0.45) {
      const toeWave =
        Math.exp(-Math.pow((nx + 0.48) / 0.28, 2)) * 0.013 +
        Math.exp(-Math.pow(nx / 0.26, 2)) * 0.016 +
        Math.exp(-Math.pow((nx - 0.48) / 0.28, 2)) * 0.013;
      const frontMask = Math.pow(frontFactor, 1.8) * Math.max(0, 1 - Math.abs(ny) * 0.8);
      z -= toeWave * frontMask;
      y += toeWave * frontMask * 0.28;
    }

    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** Smooth sculpted heart-button mouse nose. */
function createButtonNoseGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.044, 24, 18);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const ny = y / 0.044;
    x *= 1.24 + Math.max(0, ny) * 0.16;
    y *= 0.88;
    z *= 0.82;
    // Soft taper toward bottom tip for a charming button/triangular mouse nose
    if (ny < 0) {
      x *= 1.0 - Math.abs(ny) * 0.32;
    }
    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** Sculpted plush toque chef hat (for level 5 bonus cosmetic). */
function createChefHatGroup(): THREE.Group {
  const chefHat = new THREE.Group();
  const hatMat = new THREE.MeshPhysicalMaterial({
    color: '#f8f5ef',
    roughness: 0.78,
    sheen: 0.65,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color('#fff8ed'),
  });

  const bandProfile = [
    new THREE.Vector2(0.002, 0.0),
    new THREE.Vector2(0.145, 0.0),
    new THREE.Vector2(0.155, 0.04),
    new THREE.Vector2(0.166, 0.095),
    new THREE.Vector2(0.158, 0.135),
    new THREE.Vector2(0.125, 0.15),
    new THREE.Vector2(0.002, 0.14),
  ];
  const band = new THREE.Mesh(new THREE.LatheGeometry(bandProfile, 28), hatMat);
  band.castShadow = true;
  band.receiveShadow = true;
  chefHat.add(band);

  const puffGeo = new THREE.SphereGeometry(0.105, 18, 14);
  const puffOffsets: [number, number, number, number][] = [
    [0, 0.245, 0, 1.18],
    [-0.088, 0.195, -0.02, 0.96],
    [0.088, 0.195, -0.02, 0.96],
    [0, 0.195, 0.085, 0.92],
    [0, 0.195, -0.085, 0.92],
  ];
  for (const [px, py, pz, s] of puffOffsets) {
    const p = new THREE.Mesh(puffGeo, hatMat);
    p.position.set(px, py, pz);
    p.scale.set(s, s * 0.9, s);
    p.castShadow = true;
    chefHat.add(p);
  }
  return chefHat;
}

// ============================================================================
// MAIN BUILDER
// ============================================================================

export function buildRollyMouseMesh(showChefHat: boolean): RollyMouseRig {
  const root = new THREE.Group();
  root.name = 'rollyMouseRoot';

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'rollyMouseBodyGroup';
  root.add(bodyGroup);

  // Procedural 512x512 velvet PBR textures (disposed cleanly by engine.disposeObject3D)
  const plushMaps = createPlushVelvetMaps();
  const innerEarMap = createInnerEarMap();
  const blushMap = createBlushMap();
  const ribbonMaps = createRibbonMaps();

  // Warm porcelain-velvet plush cream fur (WebGPU/TSL warm SSS & backlit rim glow)
  const creamFur = new MeshPhysicalNodeMaterial({
    color: '#ffffff', // Driven by warm #f6f1ea albedo map
    map: plushMaps.albedoMap,
    normalMap: plushMaps.normalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughnessMap: plushMaps.roughnessMap,
    roughness: 0.85,
    metalness: 0.0,
    sheen: 0.95,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color('#fff4e6'),
  });
  applyPlushSubsurfaceShader(creamFur, {
    cacheKey: 'rolly-plush-velvet-sss-v1',
    sssColor: '#ffdcc0',
    shadowLift: 0.25,
    rimStrength: 0.2,
    translucency: 0.1,
  });

  // Slightly more translucent cream velvet for cupped outer ears (warm backlit glow!)
  const earCreamFur = creamFur.clone() as MeshPhysicalNodeMaterial;
  earCreamFur.sheen = 0.95;
  earCreamFur.sheenRoughness = 0.52;
  earCreamFur.sheenColor = new THREE.Color('#ffeedd');
  applyPlushSubsurfaceShader(earCreamFur, {
    cacheKey: 'rolly-ear-outer-sss-v1',
    sssColor: '#ffbeaa',
    shadowLift: 0.3,
    rimStrength: 0.28,
    translucency: 0.24,
  });

  // Soft warm translucent peach-rose inner ear lining
  const innerEarMat = new MeshPhysicalNodeMaterial({
    color: '#ffffff',
    map: innerEarMap,
    normalMap: plushMaps.normalMap,
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughness: 0.72,
    metalness: 0.0,
    sheen: 0.75,
    sheenRoughness: 0.58,
    sheenColor: new THREE.Color('#ffe2d8'),
  });
  applyPlushSubsurfaceShader(innerEarMat, {
    cacheKey: 'rolly-ear-inner-sss-v1',
    sssColor: '#ffa190',
    shadowLift: 0.32,
    rimStrength: 0.22,
    translucency: 0.26,
  });

  // Warm peach-pink skin/plush for paws, feet, tail
  const peachPink = new MeshPhysicalNodeMaterial({
    color: '#f0b0a8',
    roughness: 0.56,
    metalness: 0.0,
    sheen: 0.48,
    sheenRoughness: 0.58,
    sheenColor: new THREE.Color('#ffe1dc'),
  });
  applyPlushSubsurfaceShader(peachPink, {
    cacheKey: 'rolly-pink-sss-v1',
    sssColor: '#ff9f94',
    shadowLift: 0.22,
    rimStrength: 0.16,
    translucency: 0.12,
  });

  const pawPadPink = new THREE.MeshPhysicalMaterial({
    color: '#e89594',
    roughness: 0.48,
    sheen: 0.35,
    sheenColor: new THREE.Color('#ffd8d4'),
  });

  const nosePink = new THREE.MeshPhysicalMaterial({
    color: '#e87e88',
    roughness: 0.18,
    metalness: 0.0,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
  });

  // Rich crimson satin/grosgrain ribbon red
  const ribbonRed = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: ribbonMaps.albedoMap,
    normalMap: ribbonMaps.normalMap,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughness: 0.46,
    metalness: 0.0,
    sheen: 0.85,
    sheenRoughness: 0.42,
    sheenColor: new THREE.Color('#ff9c9e'),
    clearcoat: 0.18,
    clearcoatRoughness: 0.45,
  });

  const eyeEspresso = new THREE.MeshPhysicalMaterial({
    color: '#1d1310',
    roughness: 0.04,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
  });

  const catchlightMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });

  const blushMat = new THREE.MeshBasicMaterial({
    map: blushMap,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });

  const whiskerMat = new THREE.MeshPhysicalMaterial({
    color: '#f8f2ec',
    roughness: 0.28,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });

  const mouthMat = new THREE.MeshStandardMaterial({
    color: '#9e6262',
    roughness: 0.55,
  });

  // --------------------------------------------------------------------------
  // 1. SCULPTED PEAR-SHAPED PLUSH BODY
  // --------------------------------------------------------------------------
  const torso = new THREE.Mesh(createPearBodyGeometry(), creamFur);
  torso.name = 'torso';
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);

  // Soft seated haunches blending rump smoothly to the pink feet
  const haunchGeo = new THREE.SphereGeometry(0.118, 22, 18);
  haunchGeo.scale(0.88, 0.82, 1.08);
  for (const sx of [-1, 1]) {
    const haunch = new THREE.Mesh(haunchGeo, creamFur);
    haunch.position.set(sx * 0.135, 0.115, 0.005);
    haunch.rotation.y = -sx * 0.14;
    haunch.castShadow = true;
    haunch.receiveShadow = true;
    bodyGroup.add(haunch);
  }

  // --------------------------------------------------------------------------
  // 2. SCULPTED STYLIZED HEAD GROUP (pivots naturally at the neck!)
  // --------------------------------------------------------------------------
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.545, -0.025);
  bodyGroup.add(head);

  const headMesh = new THREE.Mesh(createSculptedHeadGeometry(), creamFur);
  headMesh.position.set(0, 0.215, -0.025);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  head.add(headMesh);

  // Glossy shiny button nose perched cleanly on blended muzzle tip
  const nose = new THREE.Mesh(createButtonNoseGeometry(), nosePink);
  nose.position.set(0, 0.128, -0.492);
  nose.rotation.x = 0.08;
  nose.castShadow = true;
  head.add(nose);

  // Tiny delicate smile line tucked neatly below nose
  const smileCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.042, 0.084, -0.432),
    new THREE.Vector3(-0.018, 0.075, -0.45),
    new THREE.Vector3(0, 0.082, -0.456),
    new THREE.Vector3(0.018, 0.075, -0.45),
    new THREE.Vector3(0.042, 0.084, -0.432),
  ]);
  const smileMesh = new THREE.Mesh(new THREE.TubeGeometry(smileCurve, 14, 0.0055, 6, false), mouthMat);
  head.add(smileMesh);

  // Glossy dark-espresso eyes with crisp dual catchlights + soft rosy cheek blush
  const eyeGeo = new THREE.SphereGeometry(0.056, 20, 18);
  eyeGeo.scale(0.95, 1.06, 0.84);
  const glintBigGeo = new THREE.SphereGeometry(0.017, 10, 10);
  const glintSmallGeo = new THREE.SphereGeometry(0.0085, 8, 8);
  const blushGeo = new THREE.PlaneGeometry(0.115, 0.072);

  for (const sx of [-1, 1]) {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(sx * 0.125, 0.228, -0.285);
    eyeGroup.rotation.y = sx * 0.34;
    eyeGroup.rotation.x = -0.06;

    const eye = new THREE.Mesh(eyeGeo, eyeEspresso);
    const glintBig = new THREE.Mesh(glintBigGeo, catchlightMat);
    glintBig.position.set(-sx * 0.014 + 0.008, 0.021, -0.044);
    const glintSmall = new THREE.Mesh(glintSmallGeo, catchlightMat);
    glintSmall.position.set(sx * 0.018, -0.018, -0.042);

    eyeGroup.add(eye, glintBig, glintSmall);
    head.add(eyeGroup);

    // Subtle rosy cheek blush hugging the plump cheek contour
    const blush = new THREE.Mesh(blushGeo, blushMat);
    blush.position.set(sx * 0.215, 0.135, -0.225);
    blush.rotation.y = Math.PI - sx * 0.72;
    blush.rotation.x = 0.08;
    head.add(blush);
  }

  // Delicate translucent whiskers (3 curved strands per cheek)
  for (const sx of [-1, 1]) {
    const whiskerConfigs: [number, number, number][] = [
      [0.145, 0.032, -0.02],
      [0.126, 0.0, 0.005],
      [0.106, -0.034, 0.025],
    ];
    for (let i = 0; i < whiskerConfigs.length; i++) {
      const [wy, yTipDrop, zSweep] = whiskerConfigs[i];
      const wCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.086, wy - 0.01, -0.418),
        new THREE.Vector3(sx * 0.195, wy + yTipDrop * 0.3 - 0.01, -0.412 + zSweep * 0.6),
        new THREE.Vector3(sx * (0.295 - i * 0.01), wy + yTipDrop - 0.024, -0.355 + zSweep),
      ]);
      const wGeo = createVariableTubeGeometry(
        wCurve,
        (t) => THREE.MathUtils.lerp(0.0046, 0.0014, t),
        10,
        6,
        false,
        true
      );
      head.add(new THREE.Mesh(wGeo, whiskerMat));
    }
  }

  // --------------------------------------------------------------------------
  // 3. ICONIC CUPPED SCULPTED EARS (primary silhouette seen from behind!)
  // --------------------------------------------------------------------------
  const outerEarGeo = createCuppedEarShellGeometry(false);
  const innerEarGeo = createCuppedEarShellGeometry(true);
  const earBaseTuftGeo = new THREE.SphereGeometry(0.068, 16, 12);
  earBaseTuftGeo.scale(1.15, 0.72, 0.78);

  const makeEar = (sx: number): THREE.Group => {
    const g = new THREE.Group();
    g.name = sx < 0 ? 'leftEar' : 'rightEar';
    // Perched high & slightly wide so silhouette matches Images 1 & 2 cleanly
    g.position.set(sx * 0.195, 0.405, 0.015);
    g.rotation.z = -sx * 0.22;
    g.rotation.y = sx * 0.22;
    g.rotation.x = -0.05;

    const outer = new THREE.Mesh(outerEarGeo, earCreamFur);
    outer.castShadow = true;
    outer.receiveShadow = true;

    const inner = new THREE.Mesh(innerEarGeo, innerEarMat);
    inner.position.set(0, 0, -0.003);
    inner.receiveShadow = true;

    // Soft root blend pillow where ear dish meets skull
    const baseTuft = new THREE.Mesh(earBaseTuftGeo, earCreamFur);
    baseTuft.position.set(0, 0.012, 0.006);
    baseTuft.receiveShadow = true;

    g.add(outer, inner, baseTuft);
    return g;
  };
  const leftEar = makeEar(-1);
  const rightEar = makeEar(1);
  head.add(leftEar, rightEar);

  // Plush sculpted chef hat (level 5 bonus cosmetic; moves with head!)
  const chefHat = createChefHatGroup();
  chefHat.name = 'chefHat';
  chefHat.position.set(0, 0.46, -0.02);
  chefHat.rotation.z = -0.11;
  chefHat.rotation.x = -0.04;
  chefHat.visible = showChefHat;
  head.add(chefHat);

  // --------------------------------------------------------------------------
  // 4. SLEEK RED NECK COLLAR, SCULPTED 3D BOW & FLUTTERING RIBBON STREAMERS
  // --------------------------------------------------------------------------
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.024, 18, 44), ribbonRed);
  collar.name = 'collar';
  collar.rotation.x = Math.PI / 2 + 0.12;
  collar.scale.set(1.06, 1.0, 0.96);
  collar.position.set(0, 0.535, -0.018);
  collar.castShadow = true;
  collar.receiveShadow = true;
  bodyGroup.add(collar);

  // Iconic 3D red neck bow clearly visible on the back of the neck (Image 2!)
  const bowGroup = new THREE.Group();
  bowGroup.name = 'bowGroup';
  bowGroup.position.set(0, 0.522, 0.148);
  bowGroup.rotation.x = -0.16;

  const knotGeo = new THREE.SphereGeometry(0.032, 18, 14);
  knotGeo.scale(0.86, 1.18, 0.82);
  const knot = new THREE.Mesh(knotGeo, ribbonRed);
  knot.position.set(0, 0, 0.014);
  knot.castShadow = true;
  knot.receiveShadow = true;

  const leftLoop = new THREE.Mesh(createBowLoopGeometry(-1), ribbonRed);
  leftLoop.rotation.y = 0.24;
  leftLoop.rotation.z = -0.12;
  leftLoop.castShadow = true;
  leftLoop.receiveShadow = true;

  const rightLoop = new THREE.Mesh(createBowLoopGeometry(1), ribbonRed);
  rightLoop.rotation.y = -0.24;
  rightLoop.rotation.z = 0.12;
  rightLoop.castShadow = true;
  rightLoop.receiveShadow = true;

  bowGroup.add(knot, leftLoop, rightLoop);
  bodyGroup.add(bowGroup);

  // Thin curved fluttering red ribbon tails (Image 1 — NO chunky box bricks!)
  const scarfTails = new THREE.Group();
  scarfTails.name = 'scarfTails';
  scarfTails.position.set(0, 0.514, 0.162);

  const ribbonLeftGeo = createRibbonStreamerGeometry(
    [
      new THREE.Vector3(-0.012, 0.0, 0.0),
      new THREE.Vector3(-0.075, -0.02, 0.09),
      new THREE.Vector3(-0.165, -0.068, 0.185),
      new THREE.Vector3(-0.265, -0.085, 0.255),
    ],
    0.034,
    0.048,
    0.04,
    0.0085,
    0.34
  );
  const ribbonLeft = new THREE.Mesh(ribbonLeftGeo, ribbonRed);
  ribbonLeft.castShadow = true;
  ribbonLeft.receiveShadow = true;

  const ribbonRightGeo = createRibbonStreamerGeometry(
    [
      new THREE.Vector3(0.012, 0.0, 0.0),
      new THREE.Vector3(0.085, -0.008, 0.105),
      new THREE.Vector3(0.195, -0.022, 0.215),
      new THREE.Vector3(0.305, -0.005, 0.305),
    ],
    0.032,
    0.044,
    0.036,
    0.008,
    -0.38
  );
  const ribbonRight = new THREE.Mesh(ribbonRightGeo, ribbonRed);
  ribbonRight.castShadow = true;
  ribbonRight.receiveShadow = true;

  scarfTails.add(ribbonLeft, ribbonRight);
  bodyGroup.add(scarfTails);

  // --------------------------------------------------------------------------
  // 5. PLUMP SCULPTED ARMS & ROUNDED PEACH-PINK PAWS
  // --------------------------------------------------------------------------
  const makeArm = (sx: number): THREE.Group => {
    const g = new THREE.Group();
    g.name = sx < 0 ? 'leftArm' : 'rightArm';
    g.position.set(sx * 0.192, 0.422, -0.018);

    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-sx * 0.025, 0.01, 0.012),
      new THREE.Vector3(sx * 0.055, -0.058, -0.022),
      new THREE.Vector3(sx * 0.125, -0.135, -0.072),
      new THREE.Vector3(sx * 0.142, -0.188, -0.112),
    ]);
    const armGeo = createVariableTubeGeometry(
      armCurve,
      (t) => THREE.MathUtils.lerp(0.07, 0.04, Math.pow(t, 0.85)),
      20,
      14,
      true,
      true
    );
    const armMesh = new THREE.Mesh(armGeo, creamFur);
    armMesh.castShadow = true;
    armMesh.receiveShadow = true;
    g.add(armMesh);

    // Rounded peach-pink paw with subtle fingers & soft inner pad
    const pawGroup = new THREE.Group();
    pawGroup.position.set(sx * 0.145, -0.205, -0.125);
    pawGroup.rotation.x = 0.35;
    pawGroup.rotation.z = -sx * 0.18;

    const palmGeo = new THREE.SphereGeometry(0.044, 16, 14);
    palmGeo.scale(0.95, 0.72, 1.18);
    const palm = new THREE.Mesh(palmGeo, peachPink);
    palm.castShadow = true;
    pawGroup.add(palm);

    const padGeo = new THREE.SphereGeometry(0.022, 10, 8);
    padGeo.scale(1.0, 0.45, 0.9);
    const pad = new THREE.Mesh(padGeo, pawPadPink);
    pad.position.set(0, -0.024, -0.008);
    pawGroup.add(pad);

    const fingerGeo = new THREE.SphereGeometry(0.016, 10, 8);
    fingerGeo.scale(0.88, 0.72, 1.28);
    for (let f = -1; f <= 1; f++) {
      const finger = new THREE.Mesh(fingerGeo, peachPink);
      finger.position.set(f * 0.02, -0.004, -0.046 + Math.abs(f) * 0.009);
      finger.rotation.y = f * -0.18;
      pawGroup.add(finger);
    }

    g.add(pawGroup);
    return g;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  bodyGroup.add(leftArm, rightArm);

  // --------------------------------------------------------------------------
  // 6. CONTOURED SCULPTED PINK FEET (preserved as THREE.Mesh!)
  // --------------------------------------------------------------------------
  const footGeo = createSculptedFootGeometry();
  const leftFoot = new THREE.Mesh(footGeo, peachPink);
  leftFoot.name = 'leftFoot';
  leftFoot.position.set(-0.122, 0.036, -0.028);
  leftFoot.rotation.y = 0.2;
  leftFoot.castShadow = true;
  leftFoot.receiveShadow = true;

  const rightFoot = new THREE.Mesh(footGeo, peachPink);
  rightFoot.name = 'rightFoot';
  rightFoot.position.set(0.122, 0.036, -0.028);
  rightFoot.rotation.y = -0.2;
  rightFoot.castShadow = true;
  rightFoot.receiveShadow = true;

  bodyGroup.add(leftFoot, rightFoot);

  // --------------------------------------------------------------------------
  // 7. TAPERED ORGANIC PINK TAIL (custom variable-radius extrusion, 0.036 -> 0.008)
  // --------------------------------------------------------------------------
  const tail = new THREE.Group();
  tail.name = 'tail';
  tail.position.set(0, 0.162, 0.215);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, -0.02),
    new THREE.Vector3(0.015, -0.02, 0.14),
    new THREE.Vector3(0.072, -0.012, 0.3),
    new THREE.Vector3(0.165, 0.055, 0.445),
    new THREE.Vector3(0.245, 0.14, 0.56),
  ]);
  const tailGeo = createVariableTubeGeometry(
    tailCurve,
    (t) => THREE.MathUtils.lerp(0.036, 0.008, Math.pow(t, 0.78)),
    40,
    16,
    true,
    true
  );
  const tailMesh = new THREE.Mesh(tailGeo, peachPink);
  tailMesh.castShadow = true;
  tailMesh.receiveShadow = true;
  tail.add(tailMesh);
  bodyGroup.add(tail);

  // --------------------------------------------------------------------------
  // 8. FALL / SPRAWL POSE CONTROLLER (Image 2 tipped-over tumble pose!)
  // --------------------------------------------------------------------------
  let inFallPose = false;

  const setFallPose = (progress: number, tipDir: number, settle: number): void => {
    const p = THREE.MathUtils.clamp(progress, 0, 1);
    const dir = tipDir >= 0 ? 1 : -1;

    if (p <= 0.0001) {
      if (!inFallPose) return; // Never fight riding animations while neutral
      inFallPose = false;
      head.rotation.set(0, 0, 0);
      head.position.set(0, 0.545, -0.025);
      bowGroup.rotation.set(-0.16, 0, 0);
      scarfTails.rotation.set(0, 0, 0);
      leftArm.rotation.set(0, 0, 0);
      rightArm.rotation.set(0, 0, 0);
      leftFoot.position.set(-0.122, 0.036, -0.028);
      leftFoot.rotation.set(0, 0.2, 0);
      rightFoot.position.set(0.122, 0.036, -0.028);
      rightFoot.rotation.set(0, -0.2, 0);
      leftEar.rotation.set(-0.05, -0.22, 0.22);
      rightEar.rotation.set(-0.05, 0.22, -0.22);
      tail.rotation.set(0, 0, 0);
      return;
    }

    inFallPose = true;
    const ease = p * p * (3 - 2 * p);
    const wig = Math.sin(settle * Math.PI * 3.0) * Math.exp(-settle * 2.2) * 0.14;

    // Head tilted & slightly buried toward the planks, cute surprised angle (Image 2)
    head.rotation.set(0.24 * ease, -dir * 0.34 * ease, dir * 0.18 * ease + wig * 0.35);
    head.position.set(0, 0.545 - 0.015 * ease, -0.025 - 0.018 * ease);

    // Ears relaxed & gently drooped
    leftEar.rotation.set(-0.22 * ease, -0.22 + 0.12 * ease, 0.22 + 0.3 * ease + wig * 0.5);
    rightEar.rotation.set(-0.22 * ease, 0.22 - 0.12 * ease, -0.22 - 0.3 * ease - wig * 0.5);

    // Bow stays puffed and jaunty on back of neck
    bowGroup.rotation.set(-0.16 - 0.18 * ease, -dir * 0.08 * ease, wig * 0.25);

    // Ribbon streamers settle softly outward & down onto neck/back
    scarfTails.rotation.set(0.28 * ease + Math.abs(wig) * 0.4, 0, -dir * 0.22 * ease + wig * 0.5);

    // Arms splayed out — cheese-side arm reaches toward the wheel rim like Image 2!
    const wheelSideArm = dir > 0 ? leftArm : rightArm;
    const outerSideArm = dir > 0 ? rightArm : leftArm;
    const ws = dir > 0 ? -1 : 1; // sign of wheel-side arm
    const os = -ws;

    wheelSideArm.rotation.set(-0.62 * ease, ws * 0.28 * ease, ws * (0.68 * ease + wig * 0.4));
    outerSideArm.rotation.set(0.32 * ease, -os * 0.34 * ease, os * (0.85 * ease + wig * 0.55));

    // Feet splayed & slightly kicking back
    leftFoot.position.set(-0.122 - 0.032 * ease, 0.036 + 0.048 * ease * Math.max(0, 1 - settle * 0.7), -0.028 + 0.095 * ease);
    leftFoot.rotation.set(0.55 * ease + wig, 0.48 * ease, 0.12 * ease);
    rightFoot.position.set(0.122 + 0.032 * ease, 0.036 + 0.056 * ease * Math.max(0, 1 - settle * 0.7), -0.028 + 0.115 * ease);
    rightFoot.rotation.set(0.68 * ease - wig, -0.52 * ease, -0.14 * ease);

    // Tail trailing gently out behind along the wood planks
    tail.rotation.set(-0.22 * ease, -dir * 0.36 * ease + wig * 0.8, dir * 0.1 * ease);
  };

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
    head,
    bowGroup,
    setFallPose,
  };
}
