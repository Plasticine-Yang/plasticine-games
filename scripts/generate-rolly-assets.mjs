import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUT_DIR = path.resolve(__dirname, '../public/assets/rolly');

// ---------------------------------------------------------------------------
// Minimal Pure-Node PNG Encoder (RGB / RGBA, zero external dependencies)
// ---------------------------------------------------------------------------

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRGB(width, height, rgbBytes) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgbBytes.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Deterministic Noise Helpers for Procedural PBR Textures
// ---------------------------------------------------------------------------

function fract(x) {
  return x - Math.floor(x);
}

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function hash2(ix, iy, seed = 0) {
  const h = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
  return fract(h);
}

function smoothNoiseTile(u, v, freqX, freqY, seed = 0) {
  const x = u * freqX;
  const y = v * freqY;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % freqX) + freqX) % freqX;
  const x1 = (x0 + 1) % freqX;
  const y0 = ((iy % freqY) + freqY) % freqY;
  const y1 = (y0 + 1) % freqY;
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
}

function fbmTile(u, v, baseX, baseY, octaves = 4, seed = 0) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let fx = baseX;
  let fy = baseY;
  for (let i = 0; i < octaves; i++) {
    sum += smoothNoiseTile(u, v, fx, fy, seed + i * 17) * amp;
    norm += amp;
    amp *= 0.5;
    fx *= 2;
    fy *= 2;
  }
  return sum / norm;
}

function heightToNormalPng(width, height, heights, strength = 2.5) {
  const rgb = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    const ym = (y - 1 + height) % height;
    const yp = (y + 1) % height;
    for (let x = 0; x < width; x++) {
      const xm = (x - 1 + width) % width;
      const xp = (x + 1) % width;
      const hL = heights[y * width + xm];
      const hR = heights[y * width + xp];
      const hD = heights[yp * width + x];
      const hU = heights[ym * width + x];
      const dx = (hL - hR) * strength;
      const dy = (hU - hD) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const idx = (y * width + x) * 3;
      rgb[idx] = Math.round(clamp01(dx * invLen * 0.5 + 0.5) * 255);
      rgb[idx + 1] = Math.round(clamp01(dy * invLen * 0.5 + 0.5) * 255);
      rgb[idx + 2] = Math.round(clamp01(dz * invLen * 0.5 + 0.5) * 255);
    }
  }
  return encodePngRGB(width, height, rgb);
}

// ---------------------------------------------------------------------------
// Procedural Texture Generators
// ---------------------------------------------------------------------------

function generateOakWoodTextures() {
  const W = 256;
  const H = 256;
  const albedo = Buffer.alloc(W * H * 3);
  const mr = Buffer.alloc(W * H * 3);
  const heights = new Float32Array(W * H);

  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      // Wood grain runs along V (paddle length along Z)
      const warp = fbmTile(u, v, 4, 2, 4, 3) * 0.35 + fbmTile(u, v, 8, 3, 3, 19) * 0.12;
      const ringCoord = u * 16.0 + warp * 8.0 + Math.sin(v * Math.PI * 2 * 1.0) * 0.4;
      const ring = 0.5 + 0.5 * Math.sin(ringCoord * Math.PI * 2);
      const sharpRing = Math.pow(ring, 1.8);
      const fineFiber = fbmTile(u, v, 32, 6, 3, 41);
      const plankWarmth = fbmTile(u, v, 3, 2, 2, 77);

      const grain = clamp01(sharpRing * 0.55 + fineFiber * 0.35 + plankWarmth * 0.1);
      heights[y * W + x] = fineFiber * 0.45 + sharpRing * 0.35;

      // Rich warm honey-oak palette matching the kitchen paddles in reference
      const r = lerp(138, 224, grain);
      const g = lerp(80, 158, grain);
      const b = lerp(38, 92, grain);

      // Subtle darker caramelized edges along U borders (optional richness)
      const edgeTint = 0.9 + 0.1 * Math.sin(u * Math.PI);
      const idx = (y * W + x) * 3;
      albedo[idx] = Math.round(clamp01((r * edgeTint) / 255) * 255);
      albedo[idx + 1] = Math.round(clamp01((g * edgeTint) / 255) * 255);
      albedo[idx + 2] = Math.round(clamp01((b * edgeTint) / 255) * 255);

      // Roughness in G channel (damp warm oiled oak: 0.36..0.58), Metallic in B = 0
      const rough = lerp(0.58, 0.36, grain);
      mr[idx] = 255;
      mr[idx + 1] = Math.round(clamp01(rough) * 255);
      mr[idx + 2] = 0;
    }
  }

  return {
    albedo: encodePngRGB(W, H, albedo),
    normal: heightToNormalPng(W, H, heights, 1.8),
    mr: encodePngRGB(W, H, mr),
  };
}

function generateHammeredCopperTextures() {
  const W = 256;
  const H = 256;
  const albedo = Buffer.alloc(W * H * 3);
  const mr = Buffer.alloc(W * H * 3);
  const heights = new Float32Array(W * H);

  // Precompute deterministic Voronoi hammered dimple centers (tileable)
  const cells = 12;
  const pts = [];
  for (let cy = 0; cy < cells; cy++) {
    for (let cx = 0; cx < cells; cx++) {
      pts.push({
        x: cx + 0.18 + hash2(cx, cy, 11) * 0.64,
        y: cy + 0.18 + hash2(cx, cy, 29) * 0.64,
      });
    }
  }

  for (let y = 0; y < H; y++) {
    const v = 1.0 - y / (H - 1); // v=0 bottom patina, v=1 top rim
    const py = v * cells;
    const cy0 = Math.floor(py);
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const px = u * cells;
      const cx0 = Math.floor(px);

      let minD = 99;
      let secondD = 99;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const cx = ((cx0 + dx) % cells + cells) % cells;
          const cy = ((cy0 + dy) % cells + cells) % cells;
          const pt = pts[cy * cells + cx];
          let ddx = pt.x - px;
          let ddy = pt.y - py;
          if (ddx > cells * 0.5) ddx -= cells;
          if (ddx < -cells * 0.5) ddx += cells;
          if (ddy > cells * 0.5) ddy -= cells;
          if (ddy < -cells * 0.5) ddy += cells;
          const d = Math.sqrt(ddx * ddx + ddy * ddy);
          if (d < minD) {
            secondD = minD;
            minD = d;
          } else if (d < secondD) {
            secondD = d;
          }
        }
      }

      // Concave dimple height with crisp hammered ridge between facets
      const dimple = clamp01(minD * 1.15);
      const ridge = clamp01(1.0 - (secondD - minD) * 4.5);
      const micro = fbmTile(u, v, 16, 16, 3, 53);
      const h = clamp01(dimple * 0.65 + ridge * 0.25 + micro * 0.1);
      heights[y * W + x] = h;

      // Subtle patina darkening near bottom (v close to 0)
      const patina = clamp01(1.0 - Math.max(0, 0.22 - v) * 2.2) * (0.86 + 0.14 * h);
      const r = lerp(164, 232, patina) * (0.94 + 0.08 * ridge);
      const g = lerp(80, 134, patina) * (0.92 + 0.08 * h);
      const b = lerp(46, 82, patina) * (0.9 + 0.1 * h);

      const idx = (y * W + x) * 3;
      albedo[idx] = Math.round(clamp01(r / 255) * 255);
      albedo[idx + 1] = Math.round(clamp01(g / 255) * 255);
      albedo[idx + 2] = Math.round(clamp01(b / 255) * 255);

      const rough = lerp(0.32, 0.18, h);
      mr[idx] = 255;
      mr[idx + 1] = Math.round(clamp01(rough) * 255);
      mr[idx + 2] = Math.round(0.92 * 255);
    }
  }

  return {
    albedo: encodePngRGB(W, H, albedo),
    normal: heightToNormalPng(W, H, heights, 3.4),
    mr: encodePngRGB(W, H, mr),
  };
}

function generateCanisterBodyTextures() {
  const W = 512;
  const H = 256;
  const albedo = Buffer.alloc(W * H * 3);
  const mr = Buffer.alloc(W * H * 3);
  const heights = new Float32Array(W * H);

  for (let y = 0; y < H; y++) {
    const v = 1.0 - y / (H - 1); // v=0 bottom, v=1 top on LatheGeometry
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const glaze = fbmTile(u, v, 10, 8, 4, 91);
      const speckle = hash2(x, y, 17) > 0.992 ? -0.14 : 0;

      // Default rich vintage burgundy-oxblood ceramic enamel
      let r = lerp(66, 108, glaze) + speckle * 60;
      let g = lerp(22, 42, glaze) + speckle * 30;
      let b = lerp(28, 48, glaze) + speckle * 30;
      let rough = lerp(0.34, 0.46, glaze);
      let metal = 0.04;
      let h = glaze * 0.18;

      // Lower dark slate band
      if (v < 0.14) {
        r = lerp(28, 46, glaze);
        g = lerp(34, 52, glaze);
        b = lerp(40, 58, glaze);
        rough = 0.42;
      }

      // Vintage cream-parchment painted emblem band across mid-body
      const inBand = v >= 0.31 && v <= 0.72;
      const inTrim = (v >= 0.285 && v < 0.31) || (v > 0.72 && v <= 0.745);
      const inGoldLine =
        (v >= 0.315 && v <= 0.328) || (v >= 0.707 && v <= 0.72) ||
        (v >= 0.275 && v <= 0.285) || (v >= 0.745 && v <= 0.755);

      if (inTrim) {
        // Deep French slate-teal border band
        r = lerp(26, 42, glaze);
        g = lerp(48, 66, glaze);
        b = lerp(52, 70, glaze);
        rough = 0.32;
        h = 0.45;
      } else if (inBand) {
        const paper = fbmTile(u, v, 14, 10, 3, 211);
        r = lerp(206, 232, paper);
        g = lerp(188, 214, paper);
        b = lerp(152, 178, paper);
        rough = lerp(0.46, 0.58, paper);
        h = 0.35 + paper * 0.12;

        // Twin vintage apothecary medallions on front (u=0.25) and back (u=0.75)
        for (const uCenter of [0.25, 0.75]) {
          const du = (u - uCenter) / 0.14;
          const dv = (v - 0.515) / 0.16;
          const ell = Math.sqrt(du * du + dv * dv);
          if (ell < 0.96 && ell > 0.86) {
            r = 168; g = 128; b = 60; metal = 0.65; rough = 0.32; h = 0.75;
          } else if (ell <= 0.86 && ell > 0.78) {
            r = 42; g = 58; b = 62; metal = 0.08; rough = 0.34; h = 0.55;
          } else if (ell <= 0.78) {
            // Subtle heraldic burgundy medallion center with warm cream filigree bars
            const bar = Math.abs(dv) < 0.14 && Math.abs(du) < 0.58;
            const dotLine = Math.abs(dv - 0.32) < 0.05 && Math.abs(du) < 0.36;
            const dotLine2 = Math.abs(dv + 0.32) < 0.05 && Math.abs(du) < 0.36;
            if (bar) {
              r = 216; g = 196; b = 156; rough = 0.42; h = 0.65;
            } else if (dotLine || dotLine2) {
              r = 188; g = 148; b = 74; metal = 0.7; rough = 0.28; h = 0.72;
            } else {
              r = lerp(84, 118, paper);
              g = lerp(28, 44, paper);
              b = lerp(34, 48, paper);
              rough = 0.3;
              h = 0.5;
            }
          }
        }
      }

      if (inGoldLine) {
        r = 196; g = 156; b = 82; metal = 0.82; rough = 0.26; h = 0.85;
      }

      // Subtle vertical weathering near bottom and top lip
      const age = (1.0 - Math.min(1, v / 0.12)) * 0.18 + (1.0 - Math.min(1, (1.0 - v) / 0.08)) * 0.12;
      r *= 1.0 - age;
      g *= 1.0 - age;
      b *= 1.0 - age;

      heights[y * W + x] = h;
      const idx = (y * W + x) * 3;
      albedo[idx] = Math.round(clamp01(r / 255) * 255);
      albedo[idx + 1] = Math.round(clamp01(g / 255) * 255);
      albedo[idx + 2] = Math.round(clamp01(b / 255) * 255);

      mr[idx] = 255;
      mr[idx + 1] = Math.round(clamp01(rough) * 255);
      mr[idx + 2] = Math.round(clamp01(metal) * 255);
    }
  }

  return {
    albedo: encodePngRGB(W, H, albedo),
    normal: heightToNormalPng(W, H, heights, 2.2),
    mr: encodePngRGB(W, H, mr),
  };
}

function generateAgedMetalTextures(baseRGB, roughMin, roughMax, metalVal, seed) {
  const W = 128;
  const H = 128;
  const albedo = Buffer.alloc(W * H * 3);
  const mr = Buffer.alloc(W * H * 3);
  const heights = new Float32Array(W * H);

  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const n = fbmTile(u, v, 8, 8, 4, seed);
      const brush = fbmTile(u, v, 24, 4, 2, seed + 13);
      const k = 0.8 + 0.34 * n;
      heights[y * W + x] = n * 0.5 + brush * 0.5;
      const idx = (y * W + x) * 3;
      albedo[idx] = Math.round(clamp01((baseRGB[0] * k) / 255) * 255);
      albedo[idx + 1] = Math.round(clamp01((baseRGB[1] * k) / 255) * 255);
      albedo[idx + 2] = Math.round(clamp01((baseRGB[2] * k) / 255) * 255);
      mr[idx] = 255;
      mr[idx + 1] = Math.round(clamp01(lerp(roughMin, roughMax, n)) * 255);
      mr[idx + 2] = Math.round(clamp01(metalVal) * 255);
    }
  }
  return {
    albedo: encodePngRGB(W, H, albedo),
    normal: heightToNormalPng(W, H, heights, 1.5),
    mr: encodePngRGB(W, H, mr),
  };
}

// ---------------------------------------------------------------------------
// glTF 2.0 Binary (.glb) Packer
// ---------------------------------------------------------------------------

function ensureValidAttributes(geometry) {
  const g = geometry.clone();
  if (!g.getAttribute('position')) {
    throw new Error('Geometry is missing POSITION attribute');
  }
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  // Ensure finite unit normals
  const nAttr = g.getAttribute('normal');
  for (let i = 0; i < nAttr.count; i++) {
    let nx = nAttr.getX(i);
    let ny = nAttr.getY(i);
    let nz = nAttr.getZ(i);
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (!Number.isFinite(len) || len < 1e-6) {
      nx = 0; ny = 1; nz = 0;
    } else {
      nx /= len; ny /= len; nz /= len;
    }
    nAttr.setXYZ(i, nx, ny, nz);
  }
  nAttr.needsUpdate = true;

  // Ensure UV exists
  if (!g.getAttribute('uv')) {
    const pos = g.getAttribute('position');
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      uvs[i * 2] = Math.atan2(z, x) / (Math.PI * 2) + 0.5;
      uvs[i * 2 + 1] = y;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  if (!g.getIndex()) {
    const count = g.getAttribute('position').count;
    const indices = new Uint32Array(count);
    for (let i = 0; i < count; i++) indices[i] = i;
    g.setIndex(new THREE.BufferAttribute(indices, 1));
  }
  return g;
}

function packGlb({ assetName, rootParts }) {
  const binChunks = [];
  let binOffset = 0;

  const bufferViews = [];
  const accessors = [];
  const images = [];
  const textures = [];
  const samplers = [];
  const materials = [];
  const meshes = [];
  const nodes = [];

  const materialCache = new Map();
  const textureCache = new Map();

  function appendAlignedBytes(buf, target = undefined) {
    const start = binOffset;
    const pad = (4 - (buf.length % 4)) % 4;
    binChunks.push(buf);
    if (pad > 0) binChunks.push(Buffer.alloc(pad, 0));
    binOffset += buf.length + pad;
    const bv = {
      buffer: 0,
      byteOffset: start,
      byteLength: buf.length,
    };
    if (target !== undefined) bv.target = target;
    const idx = bufferViews.length;
    bufferViews.push(bv);
    return idx;
  }

  function ensureSampler() {
    if (samplers.length === 0) {
      samplers.push({
        magFilter: 9729, // LINEAR
        minFilter: 9987, // LINEAR_MIPMAP_LINEAR
        wrapS: 10497, // REPEAT
        wrapT: 10497, // REPEAT
      });
    }
    return 0;
  }

  function registerPngTexture(pngBuffer, name) {
    if (textureCache.has(pngBuffer)) {
      return textureCache.get(pngBuffer);
    }
    const bvIdx = appendAlignedBytes(pngBuffer);
    const imgIdx = images.length;
    images.push({
      bufferView: bvIdx,
      mimeType: 'image/png',
      name,
    });
    const texIdx = textures.length;
    textures.push({
      sampler: ensureSampler(),
      source: imgIdx,
      name,
    });
    textureCache.set(pngBuffer, texIdx);
    return texIdx;
  }

  function registerMaterial(matSpec) {
    if (materialCache.has(matSpec)) {
      return materialCache.get(matSpec);
    }
    const pbr = {
      baseColorFactor: matSpec.baseColorFactor ?? [1, 1, 1, 1],
      metallicFactor: matSpec.metallicFactor ?? 0,
      roughnessFactor: matSpec.roughnessFactor ?? 0.6,
    };
    if (matSpec.baseColorPng) {
      pbr.baseColorTexture = {
        index: registerPngTexture(matSpec.baseColorPng, `${matSpec.name}_albedo`),
      };
    }
    if (matSpec.mrPng) {
      pbr.metallicRoughnessTexture = {
        index: registerPngTexture(matSpec.mrPng, `${matSpec.name}_mr`),
      };
      pbr.metallicFactor = 1.0;
      pbr.roughnessFactor = 1.0;
    }
    const gltfMat = {
      name: matSpec.name,
      pbrMetallicRoughness: pbr,
    };
    if (matSpec.normalPng) {
      gltfMat.normalTexture = {
        index: registerPngTexture(matSpec.normalPng, `${matSpec.name}_normal`),
        scale: matSpec.normalScale ?? 1.0,
      };
    }
    if (matSpec.emissiveFactor) {
      gltfMat.emissiveFactor = matSpec.emissiveFactor;
    }
    if (matSpec.alphaMode) {
      gltfMat.alphaMode = matSpec.alphaMode;
    }
    if (matSpec.doubleSided) {
      gltfMat.doubleSided = true;
    }
    const idx = materials.length;
    materials.push(gltfMat);
    materialCache.set(matSpec, idx);
    return idx;
  }

  function registerAccessorVec3(array, minArr, maxArr) {
    const f32 = array instanceof Float32Array ? array : new Float32Array(array);
    const buf = Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength);
    const bvIdx = appendAlignedBytes(buf, 34962); // ARRAY_BUFFER
    const acc = {
      bufferView: bvIdx,
      componentType: 5126, // FLOAT
      count: f32.length / 3,
      type: 'VEC3',
    };
    if (minArr && maxArr) {
      acc.min = minArr;
      acc.max = maxArr;
    }
    const idx = accessors.length;
    accessors.push(acc);
    return idx;
  }

  function registerAccessorVec2(array) {
    const f32 = array instanceof Float32Array ? array : new Float32Array(array);
    const buf = Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength);
    const bvIdx = appendAlignedBytes(buf, 34962);
    const idx = accessors.length;
    accessors.push({
      bufferView: bvIdx,
      componentType: 5126,
      count: f32.length / 2,
      type: 'VEC2',
    });
    return idx;
  }

  function registerAccessorIndices(indexAttr) {
    const u32 = new Uint32Array(indexAttr.count);
    for (let i = 0; i < indexAttr.count; i++) u32[i] = indexAttr.getX(i);
    const buf = Buffer.from(u32.buffer, u32.byteOffset, u32.byteLength);
    const bvIdx = appendAlignedBytes(buf, 34963); // ELEMENT_ARRAY_BUFFER
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (let i = 0; i < u32.length; i++) {
      if (u32[i] < minVal) minVal = u32[i];
      if (u32[i] > maxVal) maxVal = u32[i];
    }
    const idx = accessors.length;
    accessors.push({
      bufferView: bvIdx,
      componentType: 5125, // UNSIGNED_INT
      count: u32.length,
      type: 'SCALAR',
      min: [minVal],
      max: [maxVal],
    });
    return idx;
  }

  // Root node = 0
  const childIndices = [];
  nodes.push({ name: assetName, children: childIndices });

  let totalVertices = 0;
  let totalTriangles = 0;

  for (const part of rootParts) {
    const g = ensureValidAttributes(part.geometry);
    const posAttr = g.getAttribute('position');
    const nrmAttr = g.getAttribute('normal');
    const uvAttr = g.getAttribute('uv');
    const idxAttr = g.getIndex();

    const posArr = new Float32Array(posAttr.count * 3);
    const nrmArr = new Float32Array(nrmAttr.count * 3);
    const uvArr = new Float32Array(uvAttr.count * 2);

    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      posArr[i * 3] = x;
      posArr[i * 3 + 1] = y;
      posArr[i * 3 + 2] = z;
      if (x < min[0]) min[0] = x;
      if (y < min[1]) min[1] = y;
      if (z < min[2]) min[2] = z;
      if (x > max[0]) max[0] = x;
      if (y > max[1]) max[1] = y;
      if (z > max[2]) max[2] = z;

      nrmArr[i * 3] = nrmAttr.getX(i);
      nrmArr[i * 3 + 1] = nrmAttr.getY(i);
      nrmArr[i * 3 + 2] = nrmAttr.getZ(i);

      // glTF UV origin is top-left while Three.js Canvas/Lathe v=0 is bottom
      uvArr[i * 2] = uvAttr.getX(i);
      uvArr[i * 2 + 1] = 1.0 - uvAttr.getY(i);
    }

    const posAcc = registerAccessorVec3(posArr, min, max);
    const nrmAcc = registerAccessorVec3(nrmArr);
    const uvAcc = registerAccessorVec2(uvArr);
    const idxAcc = registerAccessorIndices(idxAttr);
    const matIdx = registerMaterial(part.material);

    const meshIdx = meshes.length;
    meshes.push({
      name: part.name,
      primitives: [
        {
          attributes: {
            POSITION: posAcc,
            NORMAL: nrmAcc,
            TEXCOORD_0: uvAcc,
          },
          indices: idxAcc,
          material: matIdx,
          mode: 4, // TRIANGLES
        },
      ],
    });

    const node = { name: part.name, mesh: meshIdx };
    if (part.translation) node.translation = part.translation;
    if (part.rotation) node.rotation = part.rotation;
    if (part.scale) node.scale = part.scale;
    const nodeIdx = nodes.length;
    nodes.push(node);
    childIndices.push(nodeIdx);

    totalVertices += posAttr.count;
    totalTriangles += Math.floor(idxAttr.count / 3);
    g.dispose();
  }

  const gltf = {
    asset: {
      version: '2.0',
      generator: 'plasticine-games generate-rolly-assets.mjs',
    },
    scene: 0,
    scenes: [{ name: assetName, nodes: [0] }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binOffset }],
  };
  if (images.length > 0) gltf.images = images;
  if (textures.length > 0) gltf.textures = textures;
  if (samplers.length > 0) gltf.samplers = samplers;

  const jsonStr = JSON.stringify(gltf);
  const rawJsonBuf = Buffer.from(jsonStr, 'utf8');
  const jsonPad = (4 - (rawJsonBuf.length % 4)) % 4;
  const jsonBuf = Buffer.concat([rawJsonBuf, Buffer.alloc(jsonPad, 0x20)]);
  const binBuf = Buffer.concat(binChunks);

  const totalLength = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // 'glTF'
  header.writeUInt32LE(2, 4); // version 2
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuf.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

  return {
    buffer: Buffer.concat([header, jsonHeader, jsonBuf, binHeader, binBuf]),
    vertices: totalVertices,
    triangles: totalTriangles,
    parts: rootParts.length,
    materials: materials.length,
    images: images.length,
  };
}

// ---------------------------------------------------------------------------
// Asset Builders
// ---------------------------------------------------------------------------

function buildPart(name, geometry, material, transform = {}) {
  const g = geometry.clone();
  if (transform.matrix) {
    g.applyMatrix4(transform.matrix);
  }
  return {
    name,
    geometry: g,
    material,
    translation: transform.translation,
    rotation: transform.rotation,
    scale: transform.scale,
  };
}

function rotateGeoEuler(geo, rx, ry, rz, tx = 0, ty = 0, tz = 0) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(tx, ty, tz),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1),
  );
  geo.applyMatrix4(m);
  return geo;
}

// 1) Monumental Vintage French Spice & Flour Canister (~1.0 radius, ~2.45 tall, bottom at y = 0)
function buildKitchenCanister() {
  const bodyTex = generateCanisterBodyTextures();
  const brassTex = generateAgedMetalTextures([202, 162, 86], 0.2, 0.36, 0.9, 13);
  const slateTex = generateAgedMetalTextures([44, 58, 62], 0.28, 0.42, 0.14, 29);

  const ceramicMat = {
    name: 'CanisterCeramic',
    baseColorFactor: [1, 1, 1, 1],
    baseColorPng: bodyTex.albedo,
    normalPng: bodyTex.normal,
    normalScale: 0.75,
    mrPng: bodyTex.mr,
  };
  const brassMat = {
    name: 'CanisterBrass',
    baseColorFactor: [1, 1, 1, 1],
    baseColorPng: brassTex.albedo,
    normalPng: brassTex.normal,
    normalScale: 0.4,
    mrPng: brassTex.mr,
  };
  const lidMat = {
    name: 'CanisterLidSlate',
    baseColorFactor: [1, 1, 1, 1],
    baseColorPng: slateTex.albedo,
    normalPng: slateTex.normal,
    normalScale: 0.5,
    mrPng: slateTex.mr,
  };
  const darkPlinthMat = {
    name: 'CanisterPlinth',
    baseColorFactor: [0.14, 0.15, 0.17, 1],
    metallicFactor: 0.12,
    roughnessFactor: 0.55,
  };

  const parts = [];

  // Molded slate plinth foot (bottom at y = 0)
  const plinthPts = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(1.06, 0.0),
    new THREE.Vector2(1.08, 0.05),
    new THREE.Vector2(1.02, 0.11),
    new THREE.Vector2(0.96, 0.16),
    new THREE.Vector2(0.96, 0.2),
  ];
  parts.push(buildPart('PlinthBase', new THREE.LatheGeometry(plinthPts, 48), darkPlinthMat));

  // Main vintage French cylindrical ceramic body with subtle belly bulge
  const bodyPts = [
    new THREE.Vector2(0.955, 0.18),
    new THREE.Vector2(0.975, 0.25),
    new THREE.Vector2(0.99, 0.52),
    new THREE.Vector2(1.0, 0.95),
    new THREE.Vector2(0.995, 1.38),
    new THREE.Vector2(0.985, 1.62),
    new THREE.Vector2(0.96, 1.72),
    new THREE.Vector2(0.935, 1.76),
    new THREE.Vector2(0.935, 1.82),
  ];
  parts.push(buildPart('CanisterBody', new THREE.LatheGeometry(bodyPts, 56), ceramicMat));

  // Decorative brass hoop rings (base bead, lower band, upper band, rim collar)
  const ringConfigs = [
    { name: 'BrassRingBase', y: 0.19, r: 0.98, tube: 0.032 },
    { name: 'BrassRingLower', y: 0.64, r: 1.005, tube: 0.022 },
    { name: 'BrassRingUpper', y: 1.38, r: 1.004, tube: 0.022 },
    { name: 'BrassRingShoulder', y: 1.69, r: 0.99, tube: 0.036 },
    { name: 'BrassLidLip', y: 1.82, r: 1.015, tube: 0.04 },
  ];
  for (const rc of ringConfigs) {
    const geo = rotateGeoEuler(new THREE.TorusGeometry(rc.r, rc.tube, 14, 56), Math.PI / 2, 0, 0, 0, rc.y, 0);
    parts.push(buildPart(rc.name, geo, brassMat));
  }

  // Brass side riveted medallion lugs (echoing heritage flour tins)
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? 1 : -1;
    const boss = rotateGeoEuler(
      new THREE.CylinderGeometry(0.11, 0.125, 0.06, 20),
      0,
      0,
      Math.PI / 2,
      side * 1.01,
      1.02,
      0,
    );
    parts.push(buildPart(`BrassLug_${i}`, boss, brassMat));

    const bail = rotateGeoEuler(
      new THREE.TorusGeometry(0.11, 0.022, 10, 20, Math.PI),
      0,
      side > 0 ? Math.PI / 2 : -Math.PI / 2,
      Math.PI,
      side * 1.05,
      1.0,
      0,
    );
    parts.push(buildPart(`BrassBail_${i}`, bail, brassMat));
  }

  // Small decorative rivets along shoulder brass ring
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const rivet = new THREE.SphereGeometry(0.018, 8, 6);
    rivet.translate(Math.cos(a) * 1.022, 1.69, Math.sin(a) * 1.022);
    parts.push(buildPart(`ShoulderRivet_${i}`, rivet, brassMat));
  }

  // Stepped domed slate-teal lid
  const lidPts = [
    new THREE.Vector2(1.01, 1.81),
    new THREE.Vector2(1.03, 1.86),
    new THREE.Vector2(0.95, 1.92),
    new THREE.Vector2(0.84, 1.98),
    new THREE.Vector2(0.68, 2.08),
    new THREE.Vector2(0.45, 2.17),
    new THREE.Vector2(0.22, 2.21),
    new THREE.Vector2(0.01, 2.22),
  ];
  parts.push(buildPart('CanisterLid', new THREE.LatheGeometry(lidPts, 48), lidMat));

  // Brass mid-dome accent ring
  const domeRing = rotateGeoEuler(new THREE.TorusGeometry(0.75, 0.018, 10, 48), Math.PI / 2, 0, 0, 0, 2.03, 0);
  parts.push(buildPart('BrassLidBand', domeRing, brassMat));

  // Turned vintage brass finial knob (reaches y ~ 2.46)
  const knobPts = [
    new THREE.Vector2(0.01, 2.19),
    new THREE.Vector2(0.2, 2.19),
    new THREE.Vector2(0.16, 2.24),
    new THREE.Vector2(0.08, 2.27),
    new THREE.Vector2(0.125, 2.34),
    new THREE.Vector2(0.11, 2.41),
    new THREE.Vector2(0.055, 2.45),
    new THREE.Vector2(0.008, 2.465),
  ];
  parts.push(buildPart('BrassFinialKnob', new THREE.LatheGeometry(knobPts, 32), brassMat));

  return packGlb({ assetName: 'kitchen-canister', rootParts: parts });
}

// 2) Wrought-Iron Arched Kitchen Sconce Lantern (~0.55 radius, ~1.85 tall, bottom at y = 0)
function buildKitchenLantern() {
  const ironTex = generateAgedMetalTextures([44, 38, 34], 0.36, 0.62, 0.85, 43);
  const bronzeTex = generateAgedMetalTextures([140, 104, 58], 0.28, 0.48, 0.88, 61);

  const ironMat = {
    name: 'LanternWroughtIron',
    baseColorFactor: [1, 1, 1, 1],
    baseColorPng: ironTex.albedo,
    normalPng: ironTex.normal,
    normalScale: 0.6,
    mrPng: ironTex.mr,
  };
  const bronzeMat = {
    name: 'LanternBronzeAccent',
    baseColorFactor: [1, 1, 1, 1],
    baseColorPng: bronzeTex.albedo,
    normalPng: bronzeTex.normal,
    normalScale: 0.4,
    mrPng: bronzeTex.mr,
  };
  const glassMat = {
    name: 'LanternAmberGlass',
    baseColorFactor: [1.0, 0.82, 0.46, 0.42],
    metallicFactor: 0.05,
    roughnessFactor: 0.14,
    emissiveFactor: [0.95, 0.56, 0.16],
    alphaMode: 'BLEND',
    doubleSided: true,
  };
  const waxMat = {
    name: 'LanternCandleWax',
    baseColorFactor: [0.95, 0.87, 0.72, 1],
    metallicFactor: 0.0,
    roughnessFactor: 0.62,
    emissiveFactor: [0.35, 0.18, 0.05],
  };
  const flameMat = {
    name: 'LanternCandleFlame',
    baseColorFactor: [1.0, 0.94, 0.68, 1],
    metallicFactor: 0.0,
    roughnessFactor: 0.15,
    emissiveFactor: [1.0, 0.76, 0.28],
  };

  const parts = [];

  // Finial bottom drop + stepped hexagonal base pedestal (bottom at y = 0)
  const basePts = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.09, 0.07),
    new THREE.Vector2(0.14, 0.14),
    new THREE.Vector2(0.32, 0.17),
    new THREE.Vector2(0.4, 0.24),
    new THREE.Vector2(0.36, 0.3),
    new THREE.Vector2(0.34, 0.34),
    new THREE.Vector2(0.01, 0.34),
  ];
  parts.push(buildPart('LanternBase', new THREE.LatheGeometry(basePts, 6), ironMat));

  // Brass lower trim ring
  const lowerRing = rotateGeoEuler(new THREE.CylinderGeometry(0.37, 0.38, 0.045, 6), 0, 0, 0, 0, 0.31, 0);
  parts.push(buildPart('BronzeLowerCollar', lowerRing, bronzeMat));

  // Six angled hexagonal wrought-iron frame struts flaring slightly outward
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const p0 = new THREE.Vector3(Math.cos(a) * 0.33, 0.32, Math.sin(a) * 0.33);
    const p1 = new THREE.Vector3(Math.cos(a) * 0.42, 1.06, Math.sin(a) * 0.42);
    const curve = new THREE.LineCurve3(p0, p1);
    const post = new THREE.TubeGeometry(curve, 1, 0.026, 8, false);
    parts.push(buildPart(`FramePost_${i}`, post, ironMat));

    // Tiny decorative bronze rivet boss at top & bottom of each strut
    const bTop = new THREE.SphereGeometry(0.036, 8, 6);
    bTop.translate(p1.x, p1.y - 0.02, p1.z);
    parts.push(buildPart(`PostCap_${i}`, bTop, bronzeMat));

    // Diagonal cross-wire brace mid-window
    const aNext = ((i + 1) / 6) * Math.PI * 2;
    const mid0 = new THREE.Vector3(Math.cos(a) * 0.375, 0.69, Math.sin(a) * 0.375);
    const mid1 = new THREE.Vector3(Math.cos(aNext) * 0.375, 0.69, Math.sin(aNext) * 0.375);
    const rib = new THREE.TubeGeometry(new THREE.LineCurve3(mid0, mid1), 1, 0.012, 6, false);
    parts.push(buildPart(`WindowCrossRib_${i}`, rib, ironMat));
  }

  // Upper hexagonal eaves collar
  const eavesRing = rotateGeoEuler(new THREE.CylinderGeometry(0.45, 0.42, 0.06, 6), 0, 0, 0, 0, 1.06, 0);
  parts.push(buildPart('EavesCollar', eavesRing, ironMat));

  // Flared pagoda hexagonal cap roof + chimney vent turret
  const capPts = [
    new THREE.Vector2(0.56, 1.08),
    new THREE.Vector2(0.49, 1.15),
    new THREE.Vector2(0.32, 1.29),
    new THREE.Vector2(0.18, 1.38),
    new THREE.Vector2(0.21, 1.44),
    new THREE.Vector2(0.13, 1.49),
    new THREE.Vector2(0.09, 1.56),
    new THREE.Vector2(0.01, 1.58),
  ];
  parts.push(buildPart('PagodaCap', new THREE.LatheGeometry(capPts, 6), ironMat));

  // Bronze ridge cap band
  const ventBand = rotateGeoEuler(new THREE.TorusGeometry(0.19, 0.022, 8, 6), Math.PI / 2, 0, 0, 0, 1.41, 0);
  parts.push(buildPart('VentBronzeBand', ventBand, bronzeMat));

  // Arched scrollwork handle rising above roof + top mounting ring
  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.44, 1.08, 0),
    new THREE.Vector3(-0.52, 1.34, 0),
    new THREE.Vector3(-0.32, 1.58, 0),
    new THREE.Vector3(0.0, 1.66, 0),
    new THREE.Vector3(0.32, 1.58, 0),
    new THREE.Vector3(0.52, 1.34, 0),
    new THREE.Vector3(0.44, 1.08, 0),
  ]);
  parts.push(buildPart('ArchedHandle', new THREE.TubeGeometry(archCurve, 28, 0.022, 8, false), ironMat));

  const topRing = rotateGeoEuler(new THREE.TorusGeometry(0.11, 0.02, 10, 24), 0, 0, 0, 0, 1.74, 0);
  parts.push(buildPart('MountingRing', topRing, bronzeMat));

  // Inner beeswax pillar candle
  const candlePts = [
    new THREE.Vector2(0.01, 0.34),
    new THREE.Vector2(0.13, 0.34),
    new THREE.Vector2(0.125, 0.62),
    new THREE.Vector2(0.132, 0.69),
    new THREE.Vector2(0.11, 0.72),
    new THREE.Vector2(0.01, 0.70),
  ];
  parts.push(buildPart('BeeswaxCandle', new THREE.LatheGeometry(candlePts, 20), waxMat));

  // Sculpted glowing teardrop flame
  const flamePts = [
    new THREE.Vector2(0.004, 0.71),
    new THREE.Vector2(0.055, 0.75),
    new THREE.Vector2(0.068, 0.81),
    new THREE.Vector2(0.042, 0.89),
    new THREE.Vector2(0.012, 0.96),
    new THREE.Vector2(0.002, 0.985),
  ];
  parts.push(buildPart('CandleFlame', new THREE.LatheGeometry(flamePts, 16), flameMat));

  // Warm translucent amber glass chimney core (added last for clean alpha blending order)
  const glassGeo = new THREE.CylinderGeometry(0.35, 0.29, 0.71, 6, 1, false);
  glassGeo.translate(0, 0.70, 0);
  parts.push(buildPart('GlowingGlassCore', glassGeo, glassMat));

  return packGlb({ assetName: 'kitchen-lantern', rootParts: parts });
}

// 3) Sculpted Beveled Oak Kitchen Mixing Paddle / Baker's Peel
//    Oriented horizontally along X/Z (length along Z), FLAT TOP strictly at y = 0.0!
function buildWoodenPaddle() {
  const oakTex = generateOakWoodTextures();
  const brassTex = generateAgedMetalTextures([186, 146, 74], 0.26, 0.42, 0.88, 97);

  const oakMat = {
    name: 'PaddleHoneyOak',
    baseColorFactor: [1, 1, 1, 1],
    baseColorPng: oakTex.albedo,
    normalPng: oakTex.normal,
    normalScale: 0.65,
    mrPng: oakTex.mr,
  };
  const edgeOakMat = {
    name: 'PaddleDarkOakTrim',
    baseColorFactor: [0.58, 0.34, 0.17, 1],
    metallicFactor: 0.0,
    roughnessFactor: 0.56,
  };
  const brassMat = {
    name: 'PaddleBrassEyelet',
    baseColorFactor: [1, 1, 1, 1],
    baseColorPng: brassTex.albedo,
    normalPng: brassTex.normal,
    normalScale: 0.3,
    mrPng: brassTex.mr,
  };

  // Sculpt classic rounded baker's peel / French mixing paddle profile in 2D (X = width, Y = length -> rotated to Z)
  const shape = new THREE.Shape();
  // Start at rounded blade tip (y = -2.15 in shape -> z = -2.15)
  shape.moveTo(0.0, -2.12);
  shape.bezierCurveTo(0.46, -2.12, 0.82, -1.78, 0.84, -1.16);
  shape.bezierCurveTo(0.86, -0.52, 0.72, 0.14, 0.48, 0.48);
  // Graceful waist into handle neck
  shape.bezierCurveTo(0.32, 0.70, 0.19, 0.84, 0.17, 1.05);
  // Slightly flared ergonomic handle shaft
  shape.lineTo(0.19, 1.72);
  // Rounded handle pommel
  shape.bezierCurveTo(0.20, 1.98, 0.13, 2.12, 0.0, 2.12);
  shape.bezierCurveTo(-0.13, 2.12, -0.20, 1.98, -0.19, 1.72);
  shape.lineTo(-0.17, 1.05);
  shape.bezierCurveTo(-0.19, 0.84, -0.32, 0.70, -0.48, 0.48);
  shape.bezierCurveTo(-0.72, 0.14, -0.86, -0.52, -0.84, -1.16);
  shape.bezierCurveTo(-0.82, -1.78, -0.46, -2.12, 0.0, -2.12);

  // Hanging hole cutout near pommel
  const hole = new THREE.Path();
  hole.absarc(0, 1.88, 0.068, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const extrudeSettings = {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.042,
    bevelSize: 0.036,
    bevelSegments: 4,
    curveSegments: 24,
  };
  const bladeGeo = new THREE.ExtrudeGeometry(shape, extrudeSettings);

  // Rotate so broad face lies flat horizontally on XZ plane (+Y points up)
  bladeGeo.rotateX(-Math.PI / 2);

  // Compute bounds and shift so the top face sits STRICTLY at y = 0.0
  bladeGeo.computeBoundingBox();
  const bbox = bladeGeo.boundingBox;
  const maxY = bbox.max.y;
  const centerX = (bbox.min.x + bbox.max.x) * 0.5;
  const centerZ = (bbox.min.z + bbox.max.z) * 0.5;
  bladeGeo.translate(-centerX, -maxY, -centerZ);

  // Subtle planar flattening on upper bevel crown so top walking deck reads crisp & flush at y = 0
  const pos = bladeGeo.getAttribute('position');
  const uvs = new Float32Array(pos.count * 2);
  bladeGeo.computeBoundingBox();
  const b2 = bladeGeo.boundingBox;
  const spanX = b2.max.x - b2.min.x;
  const spanZ = b2.max.z - b2.min.z;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > -0.008) y = 0.0;
    pos.setY(i, y);
    // Clean continuous wood-grain planar UVs along paddle length (V) & width (U)
    uvs[i * 2] = (x - b2.min.x) / spanX;
    uvs[i * 2 + 1] = (z - b2.min.z) / spanZ;
  }
  pos.needsUpdate = true;
  bladeGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  bladeGeo.computeVertexNormals();

  const parts = [];
  parts.push(buildPart('OakPaddleBlade', bladeGeo, oakMat));

  // Decorative recessed handle grip collar bands slightly below top surface (y <= -0.005 so top remains strictly flat y=0)
  const collar1 = new THREE.BoxGeometry(0.41, 0.12, 0.065);
  collar1.translate(0, -0.105, -0.92);
  parts.push(buildPart('HandleCollar', collar1, edgeOakMat));

  // Brass eyelet grommet lining inside the hanging hole
  const eyelet = rotateGeoEuler(
    new THREE.TorusGeometry(0.072, 0.016, 10, 20),
    Math.PI / 2,
    0,
    0,
    0,
    -0.022,
    -1.88,
  );
  // Check actual hole Z coordinate after rotateX(-PI/2): (x, y, z) -> (x, z, -y) so y=+1.88 became z=-1.88!
  parts.push(buildPart('BrassEyeletRing', eyelet, brassMat));

  // Subtle underside reinforcement spine rib (below y = -0.18, never poking above y = 0)
  const spineGeo = new THREE.CylinderGeometry(0.09, 0.14, 1.8, 12);
  rotateGeoEuler(spineGeo, Math.PI / 2, 0, 0, 0, -0.19, 0.25);
  // Squash vertically so it hugs the paddle underside smoothly
  spineGeo.scale(1.6, 0.35, 1.0);
  parts.push(buildPart('UndersideSpineRib', spineGeo, edgeOakMat));

  return packGlb({ assetName: 'wooden-paddle', rootParts: parts });
}

// 4) Sculpted Hammered Copper French Stockpot (~1.05 body radius, ~1.58 tall, bottom at y = 0)
function buildCopperPot() {
  const copperTex = generateHammeredCopperTextures();
  const brassTex = generateAgedMetalTextures([204, 162, 82], 0.2, 0.34, 0.92, 131);

  const copperMat = {
    name: 'HammeredCopper',
    baseColorFactor: [1, 1, 1, 1],
    baseColorPng: copperTex.albedo,
    normalPng: copperTex.normal,
    normalScale: 0.95,
    mrPng: copperTex.mr,
  };
  const brassMat = {
    name: 'PotBrassHandle',
    baseColorFactor: [1, 1, 1, 1],
    baseColorPng: brassTex.albedo,
    normalPng: brassTex.normal,
    normalScale: 0.35,
    mrPng: brassTex.mr,
  };
  const tinMat = {
    name: 'PotTinLining',
    baseColorFactor: [0.76, 0.77, 0.79, 1],
    metallicFactor: 0.82,
    roughnessFactor: 0.34,
  };

  const parts = [];

  // Rounded-bottom hammered copper stockpot outer shell (y = 0 at base, rim at y = 1.15)
  const bodyPts = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.68, 0.0),
    new THREE.Vector2(0.84, 0.04),
    new THREE.Vector2(0.95, 0.14),
    new THREE.Vector2(1.01, 0.28),
    new THREE.Vector2(1.04, 0.56),
    new THREE.Vector2(1.02, 0.88),
    new THREE.Vector2(0.985, 1.07),
    new THREE.Vector2(1.05, 1.13),
    new THREE.Vector2(1.06, 1.17),
    new THREE.Vector2(0.98, 1.18),
    new THREE.Vector2(0.95, 1.12),
  ];
  parts.push(buildPart('CopperPotBody', new THREE.LatheGeometry(bodyPts, 56), copperMat));

  // Interior tin lining visible slightly beneath lid edge
  const linerPts = [
    new THREE.Vector2(0.96, 1.13),
    new THREE.Vector2(0.93, 0.82),
    new THREE.Vector2(0.89, 0.25),
    new THREE.Vector2(0.01, 0.12),
  ];
  const linerGeo = new THREE.LatheGeometry(linerPts, 36);
  // Reverse winding so interior faces inward/upward cleanly
  parts.push(buildPart('TinInterior', linerGeo, tinMat));

  // Rolled brass rim collar
  const rim = rotateGeoEuler(new THREE.TorusGeometry(1.03, 0.036, 14, 56), Math.PI / 2, 0, 0, 0, 1.155, 0);
  parts.push(buildPart('BrassRolledRim', rim, brassMat));

  // Decorative hammered copper belly band
  const bellyBand = rotateGeoEuler(new THREE.TorusGeometry(1.045, 0.018, 10, 56), Math.PI / 2, 0, 0, 0, 0.45, 0);
  parts.push(buildPart('CopperBellyRing', bellyBand, brassMat));

  // Twin arched riveted brass side handles (+X and -X)
  for (let s = 0; s < 2; s++) {
    const side = s === 0 ? 1 : -1;
    // Arched handle tube
    const handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 1.01, 0.80, -0.22),
      new THREE.Vector3(side * 1.24, 0.86, -0.20),
      new THREE.Vector3(side * 1.38, 0.96, -0.10),
      new THREE.Vector3(side * 1.40, 0.99, 0.0),
      new THREE.Vector3(side * 1.38, 0.96, 0.10),
      new THREE.Vector3(side * 1.24, 0.86, 0.20),
      new THREE.Vector3(side * 1.01, 0.80, 0.22),
    ]);
    parts.push(buildPart(`SideHandle_${s}`, new THREE.TubeGeometry(handleCurve, 28, 0.042, 12, false), brassMat));

    // Escutcheon anchor plates with twin rivets
    for (const zOff of [-0.22, 0.22]) {
      const plate = rotateGeoEuler(
        new THREE.CylinderGeometry(0.11, 0.12, 0.045, 16),
        0,
        0,
        Math.PI / 2,
        side * 1.02,
        0.80,
        zOff,
      );
      parts.push(buildPart(`HandlePlate_${s}_${zOff > 0 ? 'F' : 'B'}`, plate, brassMat));

      const rivet = new THREE.SphereGeometry(0.028, 8, 6);
      rivet.translate(side * 1.045, 0.80, zOff);
      parts.push(buildPart(`HandleRivet_${s}_${zOff > 0 ? 'F' : 'B'}`, rivet, brassMat));
    }
  }

  // Sculpted domed hammered copper lid sitting snugly on the rolled rim
  const lidPts = [
    new THREE.Vector2(1.03, 1.16),
    new THREE.Vector2(1.00, 1.22),
    new THREE.Vector2(0.90, 1.27),
    new THREE.Vector2(0.72, 1.34),
    new THREE.Vector2(0.46, 1.39),
    new THREE.Vector2(0.20, 1.42),
    new THREE.Vector2(0.01, 1.43),
  ];
  parts.push(buildPart('CopperLid', new THREE.LatheGeometry(lidPts, 48), copperMat));

  // Concentric brass lid step bead
  const lidBead = rotateGeoEuler(new THREE.TorusGeometry(0.78, 0.016, 10, 48), Math.PI / 2, 0, 0, 0, 1.315, 0);
  parts.push(buildPart('LidBrassBead', lidBead, brassMat));

  // Wide arched brass lid handle loop on top (reaches y ~ 1.62)
  const lidHandleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.30, 1.40, 0),
    new THREE.Vector3(-0.28, 1.54, 0),
    new THREE.Vector3(-0.14, 1.62, 0),
    new THREE.Vector3(0.0, 1.64, 0),
    new THREE.Vector3(0.14, 1.62, 0),
    new THREE.Vector3(0.28, 1.54, 0),
    new THREE.Vector3(0.30, 1.40, 0),
  ]);
  parts.push(buildPart('LidBrassHandle', new THREE.TubeGeometry(lidHandleCurve, 24, 0.036, 12, false), brassMat));

  // Lid handle base flange
  for (const xOff of [-0.30, 0.30]) {
    const flange = new THREE.CylinderGeometry(0.075, 0.095, 0.04, 14);
    flange.translate(xOff, 1.41, 0);
    parts.push(buildPart(`LidFlange_${xOff > 0 ? 'R' : 'L'}`, flange, brassMat));
  }

  return packGlb({ assetName: 'copper-pot', rootParts: parts });
}

// ---------------------------------------------------------------------------
// Main Execution
// ---------------------------------------------------------------------------

fs.mkdirSync(OUT_DIR, { recursive: true });

const jobs = [
  { file: 'kitchen-canister.glb', build: buildKitchenCanister },
  { file: 'kitchen-lantern.glb', build: buildKitchenLantern },
  { file: 'wooden-paddle.glb', build: buildWoodenPaddle },
  { file: 'copper-pot.glb', build: buildCopperPot },
];

for (const job of jobs) {
  const result = job.build();
  const outPath = path.join(OUT_DIR, job.file);
  fs.writeFileSync(outPath, result.buffer);
  const kb = (result.buffer.length / 1024).toFixed(1);
  console.log(
    `Generated ${job.file}: ${kb} KB | ${result.vertices} verts | ${result.triangles} tris | ${result.parts} parts | ${result.materials} mats | ${result.images} embedded PNGs`,
  );
}
