#!/usr/bin/env node
// Converte o Stylized Nature MegaKit (Quaternius, CC0) em src/models_nature.js + assets/nature_atlas.png.
//
// Uso:  node scripts/build_nature_models.js
//
// - Folhas, flores, samambaias e trevos (materiais MASK) usam um atlas de textura com recorte (alpha test).
// - Tronco, pedras, seixos, cogumelos e grama (materiais opacos) viram cor por vértice amostrada da textura
//   (a casca repete em V, por isso não entra no atlas).
// - Cada árvore ganha também um LOD1 leve: tronco em cone + 1/3 dos cartões de folha (um pouco maiores).
// - Malhas indexadas em base64: posição Int16, normal Int8, UV Uint16 (no atlas), cor Uint8.
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const PACK = path.join(ROOT, 'Pacotes', 'Stylized Nature MegaKit[Standard]');
const GLTF_DIR = path.join(PACK, 'glTF');
const TEX_DIR = path.join(PACK, 'Textures');
const OUT_JS = path.join(ROOT, 'src', 'models_nature.js');
const OUT_ATLAS = path.join(ROOT, 'assets', 'nature_atlas.png');

// Modelos usados pelo jogo (escala: 1 unidade do pacote ~ 1 m; o jogo usa ~0,3 nas árvores)
const MODELS = [
  'CommonTree_1', 'CommonTree_2', 'CommonTree_3', 'CommonTree_4', 'CommonTree_5',
  'Pine_1', 'Pine_2', 'Pine_3', 'Pine_4', 'Pine_5',
  'DeadTree_1', 'DeadTree_2', 'DeadTree_3',
  'TwistedTree_3',
  'Bush_Common', 'Bush_Common_Flowers',
  'Fern_1', 'Clover_1', 'Clover_2', 'Plant_1', 'Plant_1_Big', 'Plant_7', 'Plant_7_Big',
  'Flower_3_Group', 'Flower_3_Single', 'Flower_4_Group', 'Flower_4_Single',
  'Grass_Common_Short', 'Grass_Common_Tall', 'Grass_Wispy_Short', 'Grass_Wispy_Tall',
  'Mushroom_Common',
  'Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3',
  'Pebble_Round_1', 'Pebble_Round_2', 'Pebble_Round_3', 'Pebble_Round_4', 'Pebble_Round_5',
  'Pebble_Square_1', 'Pebble_Square_2', 'Pebble_Square_3'
];
const TREE_PREFIXES = ['CommonTree', 'Pine', 'DeadTree', 'TwistedTree'];
// Troca de textura por modelo (o arbusto comum usa as folhas vermelhas da árvore retorcida; no jogo ele é verde)
const TEXTURE_SWAP = { Bush_Common: { 'Leaves_TwistedTree_C.png': 'Leaves_NormalTree_C.png' } };

// Texturas com recorte -> fatias do atlas (2048 x 1024, fatias de 512)
const ATLAS_W = 2048, ATLAS_H = 1024, SLOT = 512;
const ATLAS_SLOTS = {
  'Leaves_NormalTree_C.png': [0, 0],
  'Leaf_Pine_C.png': [1, 0],
  'Leaves_TwistedTree_C.png': [2, 0],
  'Leaves.png': [3, 0],
  'Flowers.png': [0, 1]
};

// -------------------- PNG (8 bits RGB/RGBA, sem entrelaçamento) --------------------
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('PNG inválido');
  let off = 8, w = 0, h = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('latin1', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4); bitDepth = data[8]; colorType = data[9];
      if (data[12] !== 0) throw new Error('PNG entrelaçado não suportado');
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) throw new Error(`PNG não suportado (bits ${bitDepth}, tipo ${colorType})`);
  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  const px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= bpp ? px[y * stride + x - bpp] : 0;
      const b = y > 0 ? px[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? px[(y - 1) * stride + x - bpp] : 0;
      let r;
      if (f === 0) r = v;
      else if (f === 1) r = v + a;
      else if (f === 2) r = v + b;
      else if (f === 3) r = v + ((a + b) >> 1);
      else {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      }
      px[y * stride + x] = r & 255;
    }
  }
  // Sempre RGBA na saída
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = px[i * bpp]; rgba[i * 4 + 1] = px[i * bpp + 1]; rgba[i * 4 + 2] = px[i * bpp + 2];
    rgba[i * 4 + 3] = bpp === 4 ? px[i * bpp + 3] : 255;
  }
  return { w, h, px: rgba };
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))
  ]);
}
// Reduz por média de caixa (texturas do pacote são potências de 2)
function downscale(img, size) {
  const f = img.w / size;
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0, aw = 0;
      for (let sy = Math.floor(y * f); sy < Math.floor((y + 1) * f); sy++) {
        for (let sx = Math.floor(x * f); sx < Math.floor((x + 1) * f); sx++) {
          const i = (sy * img.w + sx) * 4;
          const al = img.px[i + 3];
          // cor ponderada pelo alfa (sem halo escuro em volta das folhas recortadas)
          r += img.px[i] * al; g += img.px[i + 1] * al; b += img.px[i + 2] * al; aw += al;
          a += al; n++;
        }
      }
      const o = (y * size + x) * 4;
      out[o] = aw ? Math.round(r / aw) : 0; out[o + 1] = aw ? Math.round(g / aw) : 0; out[o + 2] = aw ? Math.round(b / aw) : 0;
      out[o + 3] = Math.round(a / n);
    }
  }
  return { w: size, h: size, px: out };
}

// -------------------- glTF --------------------
const COMP = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Uint8Array };
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
function loadGltf(name) {
  const g = JSON.parse(fs.readFileSync(path.join(GLTF_DIR, `${name}.gltf`), 'utf8'));
  const bin = fs.readFileSync(path.join(GLTF_DIR, g.buffers[0].uri));
  const acc = (i) => {
    const a = g.accessors[i], bv = g.bufferViews[a.bufferView];
    const T = COMP[a.componentType], n = NCOMP[a.type];
    const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
    const stride = bv.byteStride || 0;
    if (stride && stride !== n * T.BYTES_PER_ELEMENT) throw new Error(`${name}: buffer intercalado não suportado`);
    return new T(bin.buffer.slice(bin.byteOffset + off, bin.byteOffset + off + a.count * n * T.BYTES_PER_ELEMENT));
  };
  const prims = [];
  for (const node of g.nodes) {
    if (node.mesh === undefined) continue;
    if (node.rotation || node.scale || node.matrix || (node.translation && node.translation.some((v) => Math.abs(v) > 1e-6))) {
      throw new Error(`${name}: nó com transformação não suportado`);
    }
    for (const p of g.meshes[node.mesh].primitives) {
      const mat = g.materials[p.material];
      const pbr = mat.pbrMetallicRoughness || {};
      let tex = pbr.baseColorTexture ? g.images[g.textures[pbr.baseColorTexture.index].source].uri : null;
      const swap = TEXTURE_SWAP[name] && tex && TEXTURE_SWAP[name][path.basename(tex)];
      if (swap) tex = path.join(path.dirname(tex), swap);
      prims.push({
        material: mat.name,
        // Recorte só para folhas/flores (a casca vem marcada MASK no glTF, mas a textura dela é opaca)
        mask: mat.alphaMode === 'MASK' && !!tex && !!ATLAS_SLOTS[path.basename(tex)],
        texture: tex ? path.basename(tex) : null,
        pos: acc(p.attributes.POSITION),
        nrm: acc(p.attributes.NORMAL),
        uv: p.attributes.TEXCOORD_0 !== undefined ? acc(p.attributes.TEXCOORD_0) : null,
        idx: p.indices !== undefined ? acc(p.indices) : null
      });
    }
  }
  return prims;
}

const textureCache = new Map();
function texture(file) {
  if (!textureCache.has(file)) textureCache.set(file, decodePng(fs.readFileSync(path.join(TEX_DIR, file))));
  return textureCache.get(file);
}
function sampleTex(file, u, v) {
  const t = texture(file);
  const x = Math.max(0, Math.min(t.w - 1, Math.floor((u - Math.floor(u)) * t.w)));
  const y = Math.max(0, Math.min(t.h - 1, Math.floor((v - Math.floor(v)) * t.h)));
  const i = (y * t.w + x) * 4;
  return [t.px[i] / 255, t.px[i + 1] / 255, t.px[i + 2] / 255];
}
// Cor média da textura numa vizinhança (casca/pedra ficam com variação suave, sem ruído de pixel)
function sampleTexSoft(file, u, v) {
  let r = 0, g = 0, b = 0;
  const d = 0.02;
  for (const [du, dv] of [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d]]) {
    const c = sampleTex(file, u + du, v + dv);
    r += c[0]; g += c[1]; b += c[2];
  }
  return [r / 5, g / 5, b / 5];
}

// -------------------- Montagem das malhas --------------------
// Uma "parte" = lista indexada de vértices { p, n, uv, c } + índices; cutout = folhas com recorte
function buildPart(prims, wantMask) {
  const verts = [];
  const idx = [];
  for (const pr of prims) {
    if (pr.mask !== wantMask) continue;
    const slot = wantMask ? ATLAS_SLOTS[pr.texture] : null;
    if (wantMask && !slot) throw new Error(`Textura com recorte sem fatia no atlas: ${pr.texture}`);
    const base = verts.length;
    const count = pr.pos.length / 3;
    // UV de folhas que repetem 2x (0..2) é comprimida para 0..1 (cartão um pouco maior em vez de repetir)
    let uMax = 0, vMax = 0;
    if (pr.uv) for (let i = 0; i < pr.uv.length; i += 2) { uMax = Math.max(uMax, pr.uv[i]); vMax = Math.max(vMax, pr.uv[i + 1]); }
    const uvScale = wantMask && (uMax > 1.05 || vMax > 1.05) ? 0.5 : 1;
    for (let i = 0; i < count; i++) {
      const u = pr.uv ? pr.uv[i * 2] : 0, v = pr.uv ? pr.uv[i * 2 + 1] : 0;
      const vert = {
        p: [pr.pos[i * 3], pr.pos[i * 3 + 1], pr.pos[i * 3 + 2]],
        n: [pr.nrm[i * 3], pr.nrm[i * 3 + 1], pr.nrm[i * 3 + 2]],
        uv: [0, 0],
        c: [1, 1, 1]
      };
      if (wantMask) {
        const uu = Math.max(0, Math.min(1, u * uvScale)), vv = Math.max(0, Math.min(1, v * uvScale));
        vert.uv = [(slot[0] * SLOT + uu * (SLOT - 2) + 1) / ATLAS_W, (slot[1] * SLOT + vv * (SLOT - 2) + 1) / ATLAS_H];
      } else if (pr.texture) {
        vert.c = sampleTexSoft(pr.texture, u, v);
      }
      verts.push(vert);
    }
    if (pr.idx) for (const k of pr.idx) idx.push(base + k);
    else for (let i = 0; i < count; i++) idx.push(base + i);
  }
  return { verts, idx };
}

// Casca simplificada: fica só com os maiores triângulos (tronco e galhos grossos) até ~70% da área
function simplifyByArea(part, keepFrac) {
  const tris = [];
  for (let i = 0; i < part.idx.length; i += 3) {
    const a = part.verts[part.idx[i]].p, b = part.verts[part.idx[i + 1]].p, c = part.verts[part.idx[i + 2]].p;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    tris.push([area, i]);
  }
  tris.sort((x, y) => y[0] - x[0]);
  const total = tris.reduce((acc, t) => acc + t[0], 0);
  const out = { verts: part.verts, idx: [] };
  let acc = 0;
  for (const [area, i] of tris) {
    if (acc >= total * keepFrac) break;
    acc += area;
    out.idx.push(part.idx[i], part.idx[i + 1], part.idx[i + 2]);
  }
  // compacta os vértices usados
  const remap = new Map();
  const verts = [];
  out.idx = out.idx.map((k) => {
    if (!remap.has(k)) { remap.set(k, verts.length); verts.push(part.verts[k]); }
    return remap.get(k);
  });
  out.verts = verts;
  return out;
}

// LOD1 de árvore: cone no lugar do tronco/galhos + 1 a cada 3 cartões de folha (quads), 35% maiores.
// Árvore seca (sem folhas): a própria casca simplificada, para manter a silhueta dos galhos.
function buildTreeLod(full) {
  const bark = full.opaque, leaves = full.cutout;
  if (!leaves.verts.length) return { opaque: simplifyByArea(bark, 0.7), cutout: { verts: [], idx: [] } };
  let maxY = 0, trunkTop = 0;
  for (const v of leaves.verts) maxY = Math.max(maxY, v.p[1]);
  let minLeafY = Infinity;
  for (const v of leaves.verts) minLeafY = Math.min(minLeafY, v.p[1]);
  for (const v of bark.verts) maxY = Math.max(maxY, v.p[1]);
  trunkTop = leaves.verts.length ? Math.max(minLeafY + (maxY - minLeafY) * 0.35, maxY * 0.45) : maxY * 0.92;
  // Raio do tronco: vértices da casca perto do chão
  let rSum = 0, rN = 0, cr = 0, cg = 0, cb = 0;
  for (const v of bark.verts) {
    cr += v.c[0]; cg += v.c[1]; cb += v.c[2];
    if (v.p[1] < maxY * 0.06) { rSum += Math.hypot(v.p[0], v.p[2]); rN++; }
  }
  const rBase = rN ? (rSum / rN) * 0.9 : maxY * 0.035;
  const barkCol = bark.verts.length ? [cr / bark.verts.length, cg / bark.verts.length, cb / bark.verts.length] : [0.4, 0.3, 0.2];
  const trunk = { verts: [], idx: [] };
  const SEG = 7;
  for (let k = 0; k <= SEG; k++) {
    const a = (k / SEG) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    trunk.verts.push({ p: [ca * rBase, 0, sa * rBase], n: [ca, 0.15, sa], uv: [0, 0], c: barkCol.map((x) => x * 0.85) });
    trunk.verts.push({ p: [ca * rBase * 0.35, trunkTop, sa * rBase * 0.35], n: [ca, 0.15, sa], uv: [0, 0], c: barkCol });
  }
  for (let k = 0; k < SEG; k++) {
    const i0 = k * 2;
    trunk.idx.push(i0, i0 + 2, i0 + 1, i0 + 1, i0 + 2, i0 + 3);
  }
  const leafOut = { verts: [], idx: [] };
  if (leaves.idx.length) {
    const quads = Math.floor(leaves.idx.length / 6);
    for (let q = 0; q < quads; q += 3) {
      const tri = leaves.idx.slice(q * 6, q * 6 + 6);
      const uniq = [...new Set(tri)];
      let mx = 0, my = 0, mz = 0;
      for (const k of uniq) { mx += leaves.verts[k].p[0]; my += leaves.verts[k].p[1]; mz += leaves.verts[k].p[2]; }
      mx /= uniq.length; my /= uniq.length; mz /= uniq.length;
      const remap = new Map();
      for (const k of uniq) {
        const v = leaves.verts[k];
        remap.set(k, leafOut.verts.length);
        leafOut.verts.push({
          p: [mx + (v.p[0] - mx) * 1.35, my + (v.p[1] - my) * 1.35, mz + (v.p[2] - mz) * 1.35],
          n: v.n, uv: v.uv, c: v.c
        });
      }
      for (const k of tri) leafOut.idx.push(remap.get(k));
    }
  }
  return { opaque: trunk, cutout: leafOut };
}

// -------------------- Codificação --------------------
function encodePart(part) {
  if (!part.verts.length) return null;
  let ext = 1e-6;
  for (const v of part.verts) ext = Math.max(ext, Math.abs(v.p[0]), Math.abs(v.p[1]), Math.abs(v.p[2]));
  const q = 32767 / ext;
  const n = part.verts.length;
  if (n > 65535) throw new Error('Malha com vértices demais para índice de 16 bits');
  const pos = Buffer.alloc(n * 6), nrm = Buffer.alloc(n * 3), uv = Buffer.alloc(n * 4), col = Buffer.alloc(n * 3);
  part.verts.forEach((v, i) => {
    for (let a = 0; a < 3; a++) pos.writeInt16LE(Math.round(v.p[a] * q), i * 6 + a * 2);
    const nl = Math.hypot(v.n[0], v.n[1], v.n[2]) || 1;
    for (let a = 0; a < 3; a++) nrm.writeInt8(Math.max(-127, Math.min(127, Math.round((v.n[a] / nl) * 127))), i * 3 + a);
    uv.writeUInt16LE(Math.round(Math.max(0, Math.min(1, v.uv[0])) * 65535), i * 4);
    uv.writeUInt16LE(Math.round(Math.max(0, Math.min(1, v.uv[1])) * 65535), i * 4 + 2);
    for (let a = 0; a < 3; a++) col[i * 3 + a] = Math.round(Math.max(0, Math.min(1, v.c[a])) * 255);
  });
  const idx = Buffer.alloc(part.idx.length * 2);
  part.idx.forEach((k, i) => idx.writeUInt16LE(k, i * 2));
  return {
    verts: n, tris: part.idx.length / 3, scale: +(1 / q).toPrecision(7),
    pos: pos.toString('base64'), nrm: nrm.toString('base64'), uv: uv.toString('base64'),
    col: col.toString('base64'), idx: idx.toString('base64')
  };
}

function bounds(parts) {
  let h = 0, r = 0;
  for (const p of parts) for (const v of p.verts) { h = Math.max(h, v.p[1]); r = Math.max(r, Math.hypot(v.p[0], v.p[2])); }
  return { height: +h.toFixed(3), radius: +r.toFixed(3) };
}

function main() {
  // Atlas das texturas com recorte
  const atlas = Buffer.alloc(ATLAS_W * ATLAS_H * 4);
  for (const [file, [sx, sy]] of Object.entries(ATLAS_SLOTS)) {
    const small = downscale(texture(file), SLOT);
    for (let y = 0; y < SLOT; y++) small.px.copy(atlas, ((sy * SLOT + y) * ATLAS_W + sx * SLOT) * 4, y * SLOT * 4, (y + 1) * SLOT * 4);
  }
  fs.mkdirSync(path.dirname(OUT_ATLAS), { recursive: true });
  fs.writeFileSync(OUT_ATLAS, encodePng(ATLAS_W, ATLAS_H, atlas));

  const models = {};
  let totalTris = 0;
  for (const name of MODELS) {
    const prims = loadGltf(name);
    const full = { opaque: buildPart(prims, false), cutout: buildPart(prims, true) };
    const entry = { ...bounds([full.opaque, full.cutout]), full: { opaque: encodePart(full.opaque), cutout: encodePart(full.cutout) } };
    if (TREE_PREFIXES.some((p) => name.startsWith(p))) {
      const lod = buildTreeLod(full);
      entry.lod1 = { opaque: encodePart(lod.opaque), cutout: encodePart(lod.cutout) };
    }
    models[name] = entry;
    const t = (full.opaque.idx.length + full.cutout.idx.length) / 3;
    totalTris += t;
    const lodT = entry.lod1 ? ((entry.lod1.opaque ? entry.lod1.opaque.tris : 0) + (entry.lod1.cutout ? entry.lod1.cutout.tris : 0)) : 0;
    console.log(`${name.padEnd(22)} ${String(t).padStart(6)} triângulos${lodT ? `  (LOD1 ${lodT})` : ''}  altura ${entry.height}  raio ${entry.radius}`);
  }
  const js = `// GERADO por scripts/build_nature_models.js a partir do Stylized Nature MegaKit (Quaternius, CC0). Não editar à mão.
// Cada parte: vértices indexados em base64 (posição Int16 x scale, normal Int8/127, UV Uint16/65535 no atlas
// assets/nature_atlas.png, cor Uint8/255) e índices Uint16. "cutout" = folhas com recorte; "opaque" = cor por vértice.
(function (root) {
  'use strict';
  const NATURE_MODELS = ${JSON.stringify({ source: 'Stylized Nature MegaKit (Quaternius, CC0)', atlas: { file: 'assets/nature_atlas.png', w: ATLAS_W, h: ATLAS_H }, models })};
  if (typeof module !== 'undefined' && module.exports) module.exports = NATURE_MODELS;
  else {
    root.ValeDourado = root.ValeDourado || {};
    root.ValeDourado.NATURE_MODELS = NATURE_MODELS;
  }
})(typeof window !== 'undefined' ? window : globalThis);
`;
  fs.writeFileSync(OUT_JS, js);
  console.log(`\n${MODELS.length} modelos, ${totalTris} triângulos -> ${path.relative(ROOT, OUT_JS)} (${(fs.statSync(OUT_JS).size / 1024).toFixed(0)} KB) + ${path.relative(ROOT, OUT_ATLAS)} (${(fs.statSync(OUT_ATLAS).size / 1024).toFixed(0)} KB)`);
}

main();
