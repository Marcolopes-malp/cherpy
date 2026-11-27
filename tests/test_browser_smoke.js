'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const rootDir = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');

// Extrair todos os IDs do HTML
const htmlIds = new Set();
for (const m of html.matchAll(/id="([^"]+)"/g)) {
  htmlIds.add(m[1]);
}

// Verificar que todos os getElementById em game.js existem no index.html
const gameJs = fs.readFileSync(path.join(rootDir, 'src/game.js'), 'utf8');
for (const m of gameJs.matchAll(/getElementById\('([^']+)'\)/g)) {
  assert.ok(htmlIds.has(m[1]), `Missing DOM id in index.html: ${m[1]}`);
}

// Simular ambiente de navegador mínimo para executar todos os scripts na ordem do index.html
function makeMockCanvas() {
  const ops = [];
  const ctx = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    imageSmoothingEnabled: true,
    setTransform: () => {},
    fillRect: (...args) => ops.push(['fillRect', ...args]),
    clearRect: () => {},
    rect: () => {},
    clip: () => {},
    strokeRect: (...args) => ops.push(['strokeRect', ...args]),
    drawImage: () => {},
    save: () => {},
    restore: () => {},
    scale: () => {},
    translate: () => {},
    rotate: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    arc: () => {},
    ellipse: () => {},
    fill: () => ops.push(['fill']),
    stroke: () => ops.push(['stroke']),
    fillText: () => {},
    strokeText: () => {},
    measureText: (t) => ({ width: String(t).length * 7 }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
    createLinearGradient: () => ({ addColorStop: () => {} })
  };
  return {
    width: 960,
    height: 600,
    style: {},
    _ops: ops,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 600 }),
    addEventListener: () => {}
  };
}

function makeMockElement(id) {
  const classes = new Set();
  return {
    id,
    innerHTML: '',
    textContent: '',
    title: '',
    style: {},
    dataset: {},
    className: '',
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c)
    },
    appendChild: () => {},
    remove: () => {},
    addEventListener: () => {}
  };
}

const elements = {};
for (const id of htmlIds) {
  if (id === 'game-canvas') elements[id] = makeMockCanvas();
  else if (id === 'gl-canvas') {
    elements[id] = {
      id, width: 960, height: 600, style: {},
      getContext: () => null,
      addEventListener: () => {}
    };
  } else {
    elements[id] = makeMockElement(id);
  }
}

const sandbox = {
  console,
  Math,
  Date,
  JSON,
  Set,
  Map,
  Array,
  Object,
  Number,
  String,
  Boolean,
  Error,
  Float32Array,
  Uint8Array,
  ArrayBuffer,
  DataView,
  TextEncoder,
  setTimeout: () => 0,
  clearTimeout: () => {},
  performance: { now: () => 1000 },
  requestAnimationFrame: () => 1,
  localStorage: {
    _data: {},
    getItem(k) { return this._data[k] ?? null; },
    setItem(k, v) { this._data[k] = String(v); }
  },
  document: {
    getElementById: (id) => elements[id] || makeMockElement(id),
    createElement: (tag) => (tag === 'canvas' ? makeMockCanvas() : makeMockElement(tag)),
    querySelectorAll: () => []
  },
  innerWidth: 960,
  innerHeight: 600,
  addEventListener: () => {}
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;

vm.createContext(sandbox);

const scripts = [
  'src/data.js',
  'src/world.js',
  'src/state.js',
  'src/audio.js',
  'src/sprites.js',
  'src/assets3d.js',
  'src/renderer3d.js',
  'src/game.js'
];

for (const rel of scripts) {
  const code = fs.readFileSync(path.join(rootDir, rel), 'utf8');
  vm.runInContext(code, sandbox, { filename: rel });
}

// Verificar que todos os itens têm desenho de sprite não vazio
const { ITEMS, CRAFTING_RECIPES, NPCS, CROPS } = sandbox.ValeDourado.DATA;
const { getItemIconCanvas } = sandbox.ValeDourado.SPRITES;

for (const itemId of Object.keys(ITEMS)) {
  const c = getItemIconCanvas(itemId);
  assert.ok(c._ops.length > 0, `Item '${itemId}' produced empty pixel sprite`);
}

// Verificar consistência referencial de receitas, colheitas e presentes de NPCs
for (const r of CRAFTING_RECIPES) {
  assert.ok(ITEMS[r.outputId], `Missing crafting output ${r.outputId}`);
  for (const ing of r.ingredients) {
    assert.ok(ITEMS[ing.id], `Missing crafting ingredient ${ing.id}`);
  }
}
for (const c of Object.values(CROPS)) {
  assert.ok(ITEMS[c.id], `Missing crop item ${c.id}`);
  assert.ok(ITEMS[c.seedId], `Missing seed item ${c.seedId}`);
}
for (const npc of Object.values(NPCS)) {
  for (const g of [...npc.lovedGifts, ...npc.likedGifts]) {
    assert.ok(ITEMS[g], `Missing NPC gift item ${g} for ${npc.id}`);
  }
}

// Verificar matemática 3D e pipeline WebGL completo (Órbita 360° e 1ª Pessoa 360°)
const R3D = sandbox.ValeDourado.RENDERER3D;
assert.ok(R3D && typeof R3D.createRenderer3D === 'function', 'RENDERER3D missing');

// Validar consistência de precisão GLSL ES 1.00 entre Vertex e Fragment Shaders (evita erro de linkagem WebGL)
for (const [label, vs, fs] of [['Main', R3D.VS_SRC, R3D.FS_SRC], ['Shadow', R3D.SHADOW_VS_SRC, R3D.SHADOW_FS_SRC]]) {
  const vsPrecMatches = [...vs.matchAll(/precision\s+(lowp|mediump|highp)\s+float\s*;/g)].map(m => m[1]).join(',');
  const fsPrecMatches = [...fs.matchAll(/precision\s+(lowp|mediump|highp)\s+float\s*;/g)].map(m => m[1]).join(',');
  assert.ok(fsPrecMatches.length > 0, `${label} Fragment shader must declare float precision`);
  assert.strictEqual(vsPrecMatches, fsPrecMatches, `${label} GLSL float precision mismatch: VS=${vsPrecMatches} vs FS=${fsPrecMatches}`);
}
const proj = R3D.mat4Perspective(1.0, 16 / 9, 0.1, 100);
const view = R3D.mat4LookAt([7.5, 4.5, 14.5], [7.5, 0.5, 8.5], [0, 1, 0]);
const vp = R3D.mat4Multiply(proj, view);
const inv = R3D.mat4Invert(vp);
assert.ok(inv, 'ViewProj matrix should be invertible');
const clip = R3D.transformVec4(vp, 7.5, 0.5, 8.5, 1);
assert.ok(Math.abs(clip[0] / clip[3]) < 1e-4 && Math.abs(clip[1] / clip[3]) < 1e-4, 'Target should project to center NDC');

let drawCalls = 0;
let attrCounter = 0;
const attrMap = new Map();
const enabledAttrs = new Set();
let activeTexUnit = 13;
const boundTex = new Map();
let boundFbo = null;
const fboAttachments = new Map();

const glMock = {
  VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4,
  DEPTH_TEST: 5, CULL_FACE: 6, BLEND: 7, SRC_ALPHA: 8, ONE_MINUS_SRC_ALPHA: 9,
  ARRAY_BUFFER: 10, STATIC_DRAW: 11, TEXTURE_2D: 12, TEXTURE0: 13, TEXTURE1: 27, RGBA: 14,
  UNSIGNED_BYTE: 15, TEXTURE_MIN_FILTER: 16, TEXTURE_MAG_FILTER: 17,
  TEXTURE_WRAP_S: 18, TEXTURE_WRAP_T: 19, LINEAR_MIPMAP_LINEAR: 20, LINEAR: 21, NEAREST: 28,
  CLAMP_TO_EDGE: 22, COLOR_BUFFER_BIT: 23, DEPTH_BUFFER_BIT: 24, FLOAT: 25, TRIANGLES: 26,
  FRAMEBUFFER: 29, RENDERBUFFER: 30, DEPTH_COMPONENT16: 31, COLOR_ATTACHMENT0: 32,
  DEPTH_ATTACHMENT: 33, FRAMEBUFFER_COMPLETE: 34,
  createShader: () => ({}), shaderSource: () => {}, compileShader: () => {},
  getShaderParameter: () => true, getShaderInfoLog: () => '',
  createProgram: () => ({ id: Math.random() }), attachShader: () => {}, linkProgram: () => {},
  getProgramParameter: () => true, getProgramInfoLog: () => '', useProgram: () => {},
  getAttribLocation: (p, name) => {
    const key = `${p.id}:${name}`;
    if (!attrMap.has(key)) attrMap.set(key, attrCounter++);
    return attrMap.get(key);
  },
  getUniformLocation: () => ({}),
  enable: () => {}, disable: () => {}, blendFunc: () => {}, depthMask: () => {},
  createBuffer: () => ({}), bindBuffer: () => {}, bufferData: () => {}, deleteBuffer: () => {},
  createTexture: () => ({ texId: Math.random() }),
  bindTexture: (_target, tex) => { boundTex.set(activeTexUnit, tex); },
  texImage2D: () => {}, generateMipmap: () => {},
  texParameteri: () => {}, deleteTexture: () => {},
  activeTexture: (u) => { activeTexUnit = u; },
  createFramebuffer: () => ({ fboId: Math.random() }),
  bindFramebuffer: (_target, fbo) => { boundFbo = fbo; },
  createRenderbuffer: () => ({}), bindRenderbuffer: () => {}, renderbufferStorage: () => {},
  framebufferTexture2D: (_t, _att, _tt, tex) => { if (boundFbo) fboAttachments.set(boundFbo, tex); },
  framebufferRenderbuffer: () => {},
  checkFramebufferStatus: () => 34,
  deleteFramebuffer: () => {}, deleteRenderbuffer: () => {},
  viewport: () => {}, clearColor: () => {}, clear: () => {},
  enableVertexAttribArray: (idx) => { enabledAttrs.add(idx); },
  disableVertexAttribArray: (idx) => { enabledAttrs.delete(idx); },
  vertexAttribPointer: () => {},
  uniform1i: () => {}, uniform1f: () => {}, uniform3fv: () => {}, uniformMatrix4fv: () => {},
  drawArrays: () => {
    if (boundFbo) {
      const fboTex = fboAttachments.get(boundFbo);
      assert.notStrictEqual(boundTex.get(27), fboTex, 'WebGL feedback loop: shadow texture still bound to TEXTURE1 during FBO draw');
      assert.strictEqual(enabledAttrs.size, 1, `Shadow pass should only have 1 enabled attribute, found ${enabledAttrs.size}`);
    }
    drawCalls++;
  }
};
const glCanvasMock = { width: 960, height: 600, getContext: () => glMock };
const r3 = R3D.createRenderer3D(glCanvasMock);
assert.ok(r3, 'createRenderer3D should succeed with WebGL context');

const testState = sandbox.ValeDourado.STATE.createNewGameState();
// Testar todas as espécies de plantações maduras e em crescimento no 3D!
let cropIdx = 0;
for (const cropId of Object.keys(CROPS)) {
  testState.tilled[`${8 + cropIdx},10`] = { watered: cropIdx % 2 === 0, crop: { id: cropId, stageDays: 10, ready: true, isRegrow: false } };
  cropIdx++;
}
const testRuntime = { animTick: 25, viewW: 960, viewH: 600, targetTile3D: { x: 7, y: 9 }, particles3D: [], fishing: null };
r3.renderScene(testState, testRuntime, { mode: 'orbit', yaw: -0.28, pitch: -0.46, dist: 10.6 });
// Renderizar segundo quadro consecutivo para validar transição Frame 1 -> Frame 2 do Shadow Map FBO!
testRuntime.animTick = 26;
r3.renderScene(testState, testRuntime, { mode: 'orbit', yaw: -0.28, pitch: -0.46, dist: 10.6 });
assert.ok(drawCalls > 10, '3D orbit scene should emit draw calls');
const rayHit = r3.screenToTile(480, 300);
assert.ok(rayHit && Number.isFinite(rayHit.x) && Number.isFinite(rayHit.y), '3D raycast should hit ground');
const projected = r3.projectToScreen(testState.player.x + 0.5, 1.0, testState.player.y + 0.5);
assert.ok(projected && Number.isFinite(projected.x) && Number.isFinite(projected.y), '3D projection should return screen coords');

testState.timeMinutes = 1260; // noite com estrelas
testState.weather = 'rainy';
r3.renderScene(testState, testRuntime, { mode: 'first', yaw: 3.14, pitch: 0.15, dist: 9.5 });

// Testar reconstrução de terreno, céu e vegetações nas 4 estações
for (let sIdx = 0; sIdx < 4; sIdx++) {
  testState.seasonIndex = sIdx;
  r3.renderScene(testState, testRuntime, { mode: 'orbit', yaw: sIdx * 1.5, pitch: -0.55, dist: 10 });
}

// Validar Metodologia V2Fun: Especificações em 5 Blocos, Mesa Giratória 360° e Exportação Binária .GLB
const A3D = sandbox.ValeDourado.ASSETS3D;
assert.ok(A3D && A3D.ASSET_SPECS.length >= 8, 'ASSETS3D V2Fun catalog missing');
const studio = R3D.createStudioTurntableRenderer(glCanvasMock);
assert.ok(studio, 'Studio 360 turntable should initialize');

for (const spec of A3D.ASSET_SPECS) {
  const prompt = A3D.composeV2FunPrompt(spec);
  assert.ok(prompt.length > 40, `Invalid V2Fun prompt for ${spec.id}`);
  studio.renderAsset(spec.id, 0.8, -0.3, 2.8, null, 0.9);
  studio.renderAsset(spec.id, 1.4, -0.3, 2.8, { roughness: 0.25, metallic: 0.88 }, 1.2);

  const verts = R3D.getIsolatedAssetVerts(spec.id);
  assert.ok(verts.length >= 39 && verts.length % 13 === 0, `Invalid PBR vertex stride for ${spec.id}`);
  const glb = A3D.exportMeshToGLB(verts, spec.id);
  const dv = new DataView(glb);
  assert.strictEqual(dv.getUint32(0, true), 0x46546C67, `GLB magic header mismatch for ${spec.id}`);
  assert.strictEqual(dv.getUint32(4, true), 2, `GLB version mismatch for ${spec.id}`);
  assert.strictEqual(dv.getUint32(8, true), glb.byteLength, `GLB total length mismatch for ${spec.id}`);
}

console.log(`Browser + PBR V2Fun 3D/360 + GLB test OK: ${Object.keys(ITEMS).length} itens, ${A3D.ASSET_SPECS.length} ativos GLB e ${drawCalls} draw calls!`);
