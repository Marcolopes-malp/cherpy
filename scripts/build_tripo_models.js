#!/usr/bin/env node
// Converte os modelos gerados pela Tripo (Pacotes/Tripo/<nome>/model.glb) para o jogo:
//   src/models_tripo.js (malha compacta em base64, mesmo formato do models_nature.js)
//   assets/tripo/<nome>.png (textura reduzida; o JPEG do GLB vira PNG com o `sips` do macOS)
// Cada modelo é separado em partes pela malha (pedaços soltos) e pela cor da textura:
//   body  = textura (olhos, corpo...)   glow = brilho próprio (ex.: a lanterna do vagalume)   wings = asas (batem)
// Uso: node scripts/build_tripo_models.js [--analisar]
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'Pacotes', 'Tripo');
const OUT_JS = path.join(ROOT, 'src', 'models_tripo.js');
const OUT_TEX = path.join(ROOT, 'assets', 'tripo');
const TEX_SIZE = 512;

// Como cada modelo entra no jogo (altura final em blocos e regras das partes)
const MODELS = {
  vagalume: {
    height: 1, // normalizado; o jogo escala na hora de desenhar
    // Lanterna: pedaço amarelo grande -> brilho próprio
    glow: (c) => c.col[0] > 0.45 && c.col[1] > 0.4 && c.col[2] < 0.3,
    // Asas: os dois pedaços pequenos afastados do eixo do corpo
    wings: (c) => c.side > 0.15 && c.tris.length < 200,
    // A Tripo exporta com a frente em +x (export_orientation); no jogo a frente é +z
    yaw: Math.PI / 2
  }
};

// -------------------- PNG (8 bits RGB/RGBA) --------------------
function decodePng(buf) {
  let off = 8, w = 0, h = 0, ct = 0, depth = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off), type = buf.toString('latin1', off + 4, off + 8), d = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; ct = d[9]; if (d[12]) throw new Error('PNG entrelaçado'); }
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (depth !== 8 || (ct !== 2 && ct !== 6)) throw new Error(`PNG não suportado (bits ${depth}, tipo ${ct})`);
  const bpp = ct === 6 ? 4 : 3, raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp, px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= bpp ? px[y * stride + x - bpp] : 0, b = y ? px[(y - 1) * stride + x] : 0, c = x >= bpp && y ? px[(y - 1) * stride + x - bpp] : 0;
      let r = v;
      if (f === 1) r = v + a; else if (f === 2) r = v + b; else if (f === 3) r = v + ((a + b) >> 1);
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
      px[y * stride + x] = r & 255;
    }
  }
  return { w, h, bpp, px };
}

// -------------------- GLB --------------------
function loadGlb(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error(`${file}: não é GLB`);
  const jl = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + jl).toString());
  const bin = b.subarray(20 + jl + 8);
  const acc = (i) => {
    const a = j.accessors[i], bv = j.bufferViews[a.bufferView];
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const T = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Uint8Array }[a.componentType];
    if (bv.byteStride && bv.byteStride !== n * T.BYTES_PER_ELEMENT) throw new Error('Buffer intercalado não suportado');
    const o = (bv.byteOffset || 0) + (a.byteOffset || 0);
    return new T(bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + a.count * n * T.BYTES_PER_ELEMENT));
  };
  if (j.meshes.length !== 1 || j.meshes[0].primitives.length !== 1) throw new Error('Esperado 1 malha com 1 primitiva');
  const node = j.nodes.find((n) => n.mesh === 0);
  if (node && (node.rotation || node.scale || node.matrix || node.translation)) throw new Error('Nó com transformação não suportado');
  const p = j.meshes[0].primitives[0];
  const img = j.images && j.images[0];
  const imgBytes = img ? (() => { const bv = j.bufferViews[img.bufferView]; return bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength); })() : null;
  return {
    pos: acc(p.attributes.POSITION),
    nrm: acc(p.attributes.NORMAL),
    uv: acc(p.attributes.TEXCOORD_0),
    idx: acc(p.indices),
    image: imgBytes ? { bytes: imgBytes, mime: img.mimeType } : null
  };
}

// Textura: JPEG/PNG do GLB -> PNG TEX_SIZE (via sips) -> decodificada para amostrar cores
function bakeTexture(name, image) {
  fs.mkdirSync(OUT_TEX, { recursive: true });
  const tmp = path.join(require('os').tmpdir(), `tripo_${name}_${process.pid}${image.mime === 'image/png' ? '.png' : '.jpg'}`);
  fs.writeFileSync(tmp, image.bytes);
  const out = path.join(OUT_TEX, `${name}.png`);
  try {
    execFileSync('sips', ['-s', 'format', 'png', '-Z', String(TEX_SIZE), tmp, '--out', out], { stdio: 'ignore' });
  } catch (e) {
    throw new Error('Não consegui converter a textura (o conversor usa o `sips` do macOS).');
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  return { file: out, tex: decodePng(fs.readFileSync(out)) };
}

function sampler(tex) {
  return (u, v) => {
    const x = Math.min(tex.w - 1, Math.max(0, Math.floor(u * tex.w))), y = Math.min(tex.h - 1, Math.max(0, Math.floor(v * tex.h)));
    const o = (y * tex.w + x) * tex.bpp;
    return [tex.px[o] / 255, tex.px[o + 1] / 255, tex.px[o + 2] / 255];
  };
}

// Pedaços soltos da malha (vértices soldados por posição) com cor média, caixa e "achatamento"
function components(m, sample) {
  const nV = m.pos.length / 3, parent = new Int32Array(nV).map((_, i) => i);
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
  const weld = new Map();
  for (let i = 0; i < nV; i++) {
    const k = `${m.pos[i * 3].toFixed(4)},${m.pos[i * 3 + 1].toFixed(4)},${m.pos[i * 3 + 2].toFixed(4)}`;
    if (weld.has(k)) union(i, weld.get(k)); else weld.set(k, i);
  }
  for (let t = 0; t < m.idx.length; t += 3) { union(m.idx[t], m.idx[t + 1]); union(m.idx[t], m.idx[t + 2]); }
  const comps = new Map();
  for (let t = 0; t < m.idx.length; t += 3) {
    const r = find(m.idx[t]);
    let c = comps.get(r);
    if (!c) { c = { tris: [], col: [0, 0, 0], min: [9, 9, 9], max: [-9, -9, -9] }; comps.set(r, c); }
    c.tris.push(t);
    for (let k = 0; k < 3; k++) {
      const i = m.idx[t + k], s = sample(m.uv[i * 2], m.uv[i * 2 + 1]);
      for (let q = 0; q < 3; q++) { c.col[q] += s[q] / 3; c.min[q] = Math.min(c.min[q], m.pos[i * 3 + q]); c.max[q] = Math.max(c.max[q], m.pos[i * 3 + q]); }
    }
  }
  return [...comps.values()].map((c) => {
    c.col = c.col.map((v) => v / c.tris.length);
    c.lum = (c.col[0] + c.col[1] + c.col[2]) / 3;
    const size = [0, 1, 2].map((q) => c.max[q] - c.min[q]);
    c.flat = Math.min(...size) < Math.max(...size) * 0.22;
    c.center = [0, 1, 2].map((q) => (c.max[q] + c.min[q]) / 2);
    c.side = Math.hypot(c.center[0], c.center[2]);
    c.size = size;
    return c;
  }).sort((a, b) => b.tris.length - a.tris.length);
}

// -------------------- Saída (mesmo formato de parte do models_nature.js) --------------------
function encodeRawPart(pos, nrm, uv, col, idx) {
  if (pos.length / 3 > 65535) throw new Error('Parte grande demais para índices de 16 bits');
  let maxAbs = 0;
  for (const v of pos) maxAbs = Math.max(maxAbs, Math.abs(v));
  const scale = (maxAbs || 1) / 32767;
  const P = Buffer.alloc(pos.length * 2),
    N = Buffer.alloc(nrm.length),
    U = Buffer.alloc(uv.length * 2),
    C = Buffer.alloc(col.length),
    I = Buffer.alloc(idx.length * 2);
  pos.forEach((v, q) => P.writeInt16LE(Math.round(v / scale), q * 2));
  nrm.forEach((v, q) => {
    const s = Math.max(-127, Math.min(127, Math.round(v * 127)));
    N[q] = s < 0 ? s + 256 : s;
  });
  uv.forEach((v, q) =>
    U.writeUInt16LE(Math.round(Math.max(0, Math.min(1, v)) * 65535), q * 2)
  );
  col.forEach((v, q) => {
    C[q] = Math.round(Math.max(0, Math.min(1, v)) * 255);
  });
  idx.forEach((v, q) => I.writeUInt16LE(v, q * 2));
  return {
    scale,
    pos: P.toString('base64'),
    nrm: N.toString('base64'),
    uv: U.toString('base64'),
    col: C.toString('base64'),
    idx: I.toString('base64')
  };
}

function encodePart(m, tris, colorOf, uvOverride) {
  const map = new Map(),
    pos = [],
    nrm = [],
    uv = [],
    col = [],
    idx = [];
  for (const t of tris) {
    for (let k = 0; k < 3; k++) {
      const i = m.idx[t + k];
      if (!map.has(i)) {
        map.set(i, pos.length / 3);
        pos.push(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]);
        nrm.push(m.nrm[i * 3], m.nrm[i * 3 + 1], m.nrm[i * 3 + 2]);
        uv.push(
          uvOverride ? uvOverride[0] : m.uv[i * 2],
          uvOverride ? uvOverride[1] : m.uv[i * 2 + 1]
        );
        const c = colorOf(i);
        col.push(c[0], c[1], c[2]);
      }
      idx.push(map.get(i));
    }
  }
  return encodeRawPart(pos, nrm, uv, col, idx);
}

// Simplifica caixas chanfradas de 108 triângulos na caixa orientada exata de 12 triângulos
function debevel108(pos, nrm, idx) {
  if (idx.length !== 324) return null;
  const dirs = [];
  for (let t = 0; t < idx.length; t += 3) {
    const i0 = idx[t] * 3,
      i1 = idx[t + 1] * 3,
      i2 = idx[t + 2] * 3;
    const ax = pos[i1] - pos[i0],
      ay = pos[i1 + 1] - pos[i0 + 1],
      az = pos[i1 + 2] - pos[i0 + 2];
    const bx = pos[i2] - pos[i0],
      by = pos[i2 + 1] - pos[i0 + 1],
      bz = pos[i2 + 2] - pos[i0 + 2];
    const cx = ay * bz - az * by,
      cy = az * bx - ax * bz,
      cz = ax * by - ay * bx;
    const area2 = Math.hypot(cx, cy, cz);
    if (area2 < 1e-12) continue;
    const nx = cx / area2,
      ny = cy / area2,
      nz = cz / area2;
    let found = null;
    for (const d of dirs) {
      if (Math.abs(d.nx * nx + d.ny * ny + d.nz * nz) > 0.995) {
        found = d;
        break;
      }
    }
    if (!found) {
      found = { nx, ny, nz, area: 0 };
      dirs.push(found);
    }
    found.area += area2;
  }
  dirs.sort((a, b) => b.area - a.area);
  const axes = [];
  for (const d of dirs) {
    if (
      axes.every(
        (a) => Math.abs(a[0] * d.nx + a[1] * d.ny + a[2] * d.nz) < 0.15
      )
    ) {
      axes.push([d.nx, d.ny, d.nz]);
      if (axes.length === 3) break;
    }
  }
  if (axes.length < 3) return null;
  const u = axes[0];
  let vx =
      axes[1][0] -
      (axes[1][0] * u[0] + axes[1][1] * u[1] + axes[1][2] * u[2]) * u[0],
    vy =
      axes[1][1] -
      (axes[1][0] * u[0] + axes[1][1] * u[1] + axes[1][2] * u[2]) * u[1],
    vz =
      axes[1][2] -
      (axes[1][0] * u[0] + axes[1][1] * u[1] + axes[1][2] * u[2]) * u[2];
  const vl = Math.hypot(vx, vy, vz) || 1;
  const v = [vx / vl, vy / vl, vz / vl];
  const w = [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0]
  ];
  const B = [u, v, w];
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) {
    const px = pos[i],
      py = pos[i + 1],
      pz = pos[i + 2];
    for (let k = 0; k < 3; k++) {
      const p = px * B[k][0] + py * B[k][1] + pz * B[k][2];
      if (p < min[k]) min[k] = p;
      if (p > max[k]) max[k] = p;
    }
  }
  const faces = [
    {
      n: [-u[0], -u[1], -u[2]],
      c: [
        [min[0], min[1], min[2]],
        [min[0], min[1], max[2]],
        [min[0], max[1], max[2]],
        [min[0], max[1], min[2]]
      ]
    },
    {
      n: [u[0], u[1], u[2]],
      c: [
        [max[0], min[1], max[2]],
        [max[0], min[1], min[2]],
        [max[0], max[1], min[2]],
        [max[0], max[1], max[2]]
      ]
    },
    {
      n: [-v[0], -v[1], -v[2]],
      c: [
        [min[0], min[1], min[2]],
        [max[0], min[1], min[2]],
        [max[0], min[1], max[2]],
        [min[0], min[1], max[2]]
      ]
    },
    {
      n: [v[0], v[1], v[2]],
      c: [
        [min[0], max[1], max[2]],
        [max[0], max[1], max[2]],
        [max[0], max[1], min[2]],
        [min[0], max[1], min[2]]
      ]
    },
    {
      n: [-w[0], -w[1], -w[2]],
      c: [
        [max[0], min[1], min[2]],
        [min[0], min[1], min[2]],
        [min[0], max[1], min[2]],
        [max[0], max[1], min[2]]
      ]
    },
    {
      n: [w[0], w[1], w[2]],
      c: [
        [min[0], min[1], max[2]],
        [max[0], min[1], max[2]],
        [max[0], max[1], max[2]],
        [min[0], max[1], max[2]]
      ]
    }
  ];
  const outPos = [],
    outNrm = [],
    outIdx = [];
  for (const f of faces) {
    const base = outPos.length / 3;
    for (const lc of f.c) {
      outPos.push(
        lc[0] * u[0] + lc[1] * v[0] + lc[2] * w[0],
        lc[0] * u[1] + lc[1] * v[1] + lc[2] * w[1],
        lc[0] * u[2] + lc[1] * v[2] + lc[2] * w[2]
      );
      outNrm.push(f.n[0], f.n[1], f.n[2]);
    }
    outIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { pos: outPos, nrm: outNrm, idx: outIdx };
}

const VENDINHA_ROOF_RE =
  /^(Overlapping_green_shingle|Full_roof_interior_slope|Roof_ridge|Gable_oak_rake|Plaster_gable|Interior_ceiling|Interior_ceiling_beam)/;
const VENDINHA_COLLIDER_RE =
  /^(Front_wall_pier|Wall_below_window|Back_double_faced_wall|Left_double_faced_wall|Right_double_faced_wall|Facade_oak_post|Side_oak_post|Open_wooden_door|Trading_counter_cabinet|Trading_counter_top|Counter_inset|Low_left_shelf|Shelf_upright|Seed_drawer_cabinet)/;

function convertVendinha(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error(`${file}: não é GLB`);
  const jl = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + jl).toString());
  const bin = b.subarray(20 + jl + 8);
  const acc = (i) => {
    const a = j.accessors[i],
      bv = j.bufferViews[a.bufferView];
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const T = {
      5126: Float32Array,
      5123: Uint16Array,
      5125: Uint32Array,
      5121: Uint8Array
    }[a.componentType];
    const o = (bv.byteOffset || 0) + (a.byteOffset || 0);
    return new T(
      bin.buffer.slice(
        bin.byteOffset + o,
        bin.byteOffset + o + a.count * n * T.BYTES_PER_ELEMENT
      )
    );
  };
  let oakSample = null;
  if (j.images && j.images[0]) {
    const bv = j.bufferViews[j.images[0].bufferView];
    const imgBytes = bin.subarray(
      bv.byteOffset || 0,
      (bv.byteOffset || 0) + bv.byteLength
    );
    oakSample = sampler(decodePng(imgBytes));
  }
  const linToSrgb = (c) => Math.min(1, Math.pow(Math.max(0, c), 1 / 2.2) * 1.08);
  const matColors = (j.materials || []).map((mat) => {
    const pbr = mat.pbrMetallicRoughness || {};
    if (pbr.baseColorTexture && oakSample) return { textured: true };
    if (
      mat.emissiveFactor &&
      mat.emissiveFactor.some((v) => v > 0.1)
    ) {
      return {
        rgb: mat.emissiveFactor.map((v) => Math.min(1, linToSrgb(v) * 1.12))
      };
    }
    const bc = pbr.baseColorFactor || [0.8, 0.8, 0.8, 1];
    return {
      rgb: [linToSrgb(bc[0]), linToSrgb(bc[1]), linToSrgb(bc[2])],
      alpha: bc[3] !== undefined ? bc[3] : 1,
      blend: mat.alphaMode === 'BLEND'
    };
  });

  // Posicionamento na vila: frente (+X original -> +Z do mundo via rotação +90° em Y)
  // centrada em (VX + 30.85, VY + 5.18) com escala 6.15 para encaixar em SHOP (lx=28..33, ly=2..7, porta em 32,7)
  const S = 6.15;
  const CX = 30.85;
  const CZ = 5.18;
  const buckets = {
    base: { pos: [], nrm: [], uv: [], col: [], idx: [] },
    roof: { pos: [], nrm: [], uv: [], col: [], idx: [] },
    collider: { pos: [], nrm: [], uv: [], col: [], idx: [] }
  };

  const pushToBucket = (bucket, posArr, nrmArr, idxArr, colorFn) => {
    const base = bucket.pos.length / 3;
    const nV = posArr.length / 3;
    for (let i = 0; i < nV; i++) {
      const xr = posArr[i * 3],
        yr = posArr[i * 3 + 1],
        zr = posArr[i * 3 + 2];
      const nxr = nrmArr[i * 3],
        nyr = nrmArr[i * 3 + 1],
        nzr = nrmArr[i * 3 + 2];
      bucket.pos.push(CX + zr * S, yr * S, CZ - xr * S);
      bucket.nrm.push(nzr, nyr, -nxr);
      bucket.uv.push(0.5, 0.5);
      const c = colorFn(i);
      bucket.col.push(c[0], c[1], c[2]);
    }
    for (let k = 0; k < idxArr.length; k++) {
      bucket.idx.push(base + idxArr[k]);
    }
  };

  for (const node of j.nodes) {
    if (node.mesh === undefined) continue;
    const mesh = j.meshes[node.mesh];
    const name = node.name || mesh.name || '';
    const isRoof = VENDINHA_ROOF_RE.test(name);
    const isCollider = VENDINHA_COLLIDER_RE.test(name);
    for (const p of mesh.primitives) {
      const mc = matColors[p.material] || { rgb: [0.8, 0.8, 0.8] };
      if (mc.blend && mc.alpha < 0.2) continue; // Vidro transparente da vitrine
      const pos = acc(p.attributes.POSITION);
      const nrm = acc(p.attributes.NORMAL);
      const uv = p.attributes.TEXCOORD_0 !== undefined ? acc(p.attributes.TEXCOORD_0) : null;
      const idx = acc(p.indices);

      let avgCol = mc.rgb || [0.62, 0.42, 0.22];
      if (mc.textured && oakSample && uv) {
        let r = 0,
          g = 0,
          bl = 0;
        const nV = pos.length / 3;
        for (let i = 0; i < nV; i++) {
          const s = oakSample(uv[i * 2], uv[i * 2 + 1]);
          r += s[0];
          g += s[1];
          bl += s[2];
        }
        avgCol = [
          linToSrgb(r / nV),
          linToSrgb(g / nV),
          linToSrgb(bl / nV)
        ];
      }

      const simplified = idx.length === 324 ? debevel108(pos, nrm, idx) : null;
      const targetBucket = isRoof ? buckets.roof : buckets.base;
      if (simplified) {
        pushToBucket(
          targetBucket,
          simplified.pos,
          simplified.nrm,
          simplified.idx,
          () => avgCol
        );
      } else {
        pushToBucket(targetBucket, pos, nrm, idx, (i) => {
          if (mc.textured && oakSample && uv) {
            const s = oakSample(uv[i * 2], uv[i * 2 + 1]);
            return [linToSrgb(s[0]), linToSrgb(s[1]), linToSrgb(s[2])];
          }
          return avgCol;
        });
      }

      if (isCollider) {
        const colBox = simplified || debevel108(pos, nrm, idx);
        if (colBox) {
          pushToBucket(
            buckets.collider,
            colBox.pos,
            colBox.nrm,
            colBox.idx,
            () => avgCol
          );
        } else {
          pushToBucket(buckets.collider, pos, nrm, idx, () => avgCol);
        }
      }
    }
  }

  console.log(
    `vendinha     base ${buckets.base.idx.length / 3} tri • telhado ${buckets.roof.idx.length / 3} tri • colisor ${buckets.collider.idx.length / 3} tri`
  );
  return {
    scale: S,
    cx: CX,
    cz: CZ,
    parts: {
      base: encodeRawPart(
        buckets.base.pos,
        buckets.base.nrm,
        buckets.base.uv,
        buckets.base.col,
        buckets.base.idx
      ),
      roof: encodeRawPart(
        buckets.roof.pos,
        buckets.roof.nrm,
        buckets.roof.uv,
        buckets.roof.col,
        buckets.roof.idx
      ),
      collider: encodeRawPart(
        buckets.collider.pos,
        buckets.collider.nrm,
        buckets.collider.uv,
        buckets.collider.col,
        buckets.collider.idx
      )
    }
  };
}

function convert(name, cfg, analyze) {
  const m = loadGlb(path.join(SRC_DIR, name, 'model.glb'));
  if (!m.image) throw new Error(`${name}: GLB sem textura`);
  const { file, tex } = bakeTexture(name, m.image);
  const sample = sampler(tex);
  const comps = components(m, sample);
  // Centraliza: base no chão (y = 0) e meio no eixo; altura normalizada para cfg.height
  let minY = Infinity, maxY = -Infinity, cx = 0, cz = 0;
  for (let i = 0; i < m.pos.length; i += 3) { minY = Math.min(minY, m.pos[i + 1]); maxY = Math.max(maxY, m.pos[i + 1]); }
  const s = cfg.height / (maxY - minY);
  if (analyze) {
    // Olhos (brancos) mostram para onde o modelo olha
    const bright = [];
    for (const t of comps[0].tris) {
      let lum = 0, c = [0, 0, 0];
      for (let k = 0; k < 3; k++) { const i = m.idx[t + k]; const col = sample(m.uv[i * 2], m.uv[i * 2 + 1]); lum += (col[0] + col[1] + col[2]) / 9; for (let q = 0; q < 3; q++) c[q] += m.pos[i * 3 + q] / 3; }
      if (lum > 0.8 && c[1] > 0.2) bright.push(c);
    }
    const avg = [0, 1, 2].map((q) => bright.reduce((a, c) => a + c[q], 0) / Math.max(1, bright.length));
    console.log(`  olhos (${bright.length} tri brancos no alto): centro ${avg.map((v) => v.toFixed(2)).join(',')}`);
    const side = (q) => [bright.filter((c) => c[q] > 0.04).length, bright.filter((c) => c[q] < -0.04).length];
    console.log(`  olhos: x+ ${side(0)[0]} / x- ${side(0)[1]} • z+ ${side(2)[0]} / z- ${side(2)[1]}`);
  }
  const cy = Math.cos(cfg.yaw || 0), sy = Math.sin(cfg.yaw || 0);
  for (let i = 0; i < m.pos.length; i += 3) {
    const x = m.pos[i] - cx, z = m.pos[i + 2] - cz;
    m.pos[i] = (x * cy - z * sy) * s; m.pos[i + 1] = (m.pos[i + 1] - minY) * s; m.pos[i + 2] = (x * sy + z * cy) * s;
    const nx = m.nrm[i], nz = m.nrm[i + 2];
    m.nrm[i] = nx * cy - nz * sy; m.nrm[i + 2] = nx * sy + nz * cy;
  }
  const parts = { body: [], glow: [], wings: [] };
  for (const c of comps) {
    const kind = cfg.glow && cfg.glow(c) ? 'glow' : cfg.wings && cfg.wings(c) ? 'wings' : 'body';
    if (analyze) {
      console.log(`  ${String(c.tris.length).padStart(5)} tri  cor ${c.col.map((v) => v.toFixed(2)).join(',')}  centro ${c.center.map((v) => v.toFixed(2)).join(',')}  tamanho ${c.size.map((v) => v.toFixed(2)).join(',')}${c.flat ? ' fino' : ''}  -> ${kind}`);
    }
    parts[kind].push(...c.tris);
  }
  // Brilho: cor da textura no vértice (o shader de brilho não usa a textura do modelo)
  const vertCol = (i) => sample(m.uv[i * 2], m.uv[i * 2 + 1]);
  const white = () => [1, 1, 1];
  const out = { height: cfg.height, texture: path.relative(ROOT, file).split(path.sep).join('/'), parts: {} };
  if (parts.body.length) out.parts.body = encodePart(m, parts.body, white);
  if (parts.wings.length) out.parts.wings = encodePart(m, parts.wings, white);
  if (parts.glow.length) out.parts.glow = encodePart(m, parts.glow, (i) => vertCol(i).map((v) => Math.min(1, v * 1.15)), [0.02, 0.02]);
  console.log(`${name.padEnd(12)} corpo ${parts.body.length} tri • brilho ${parts.glow.length} • asas ${parts.wings.length}  (${comps.length} pedaços)`);
  return out;
}

function main() {
  const analyze = process.argv.includes('--analisar');
  const models = {};
  for (const [name, cfg] of Object.entries(MODELS)) {
    if (!fs.existsSync(path.join(SRC_DIR, name, 'model.glb'))) {
      console.log(`${name}: sem model.glb (pulei)`);
      continue;
    }
    models[name] = convert(name, cfg, analyze);
  }
  const vendinhaPath = [
    path.join(ROOT, 'Pacotes', 'vendinha.glb'),
    path.join(SRC_DIR, 'vendinha', 'model.glb')
  ].find((p) => fs.existsSync(p));
  if (vendinhaPath) {
    models.vendinha = convertVendinha(vendinhaPath);
  }
  const js = `// GERADO por scripts/build_tripo_models.js a partir de Pacotes/Tripo (modelos gerados na Tripo AI). Não editar à mão.
// Partes no mesmo formato do models_nature.js; a textura de cada modelo fica em assets/tripo/<nome>.png
(function (root) {
  'use strict';
  const TRIPO_MODELS = ${JSON.stringify({ models })};
  if (typeof module !== 'undefined' && module.exports) module.exports = TRIPO_MODELS;
  else {
    root.ValeDourado = root.ValeDourado || {};
    root.ValeDourado.TRIPO_MODELS = TRIPO_MODELS;
  }
})(typeof window !== 'undefined' ? window : globalThis);
`;
  fs.writeFileSync(OUT_JS, js);
  console.log(`-> ${path.relative(ROOT, OUT_JS)} (${(js.length / 1024).toFixed(0)} KB)`);
}

if (require.main === module) main();
else module.exports = { loadGlb, decodePng, sampler, components };
