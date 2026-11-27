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
      contains: (c) => classes.has(c),
      toggle: (c, force) => {
        const on = force === undefined ? !classes.has(c) : !!force;
        if (on) classes.add(c); else classes.delete(c);
        return on;
      }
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

let simNow = 1000;
const docListeners = {};
const winListeners = {};
const canvasListeners = {};

function addListener(map, type, fn) {
  if (!map[type]) map[type] = [];
  map[type].push(fn);
}
function dispatch(map, type, ev = {}) {
  for (const fn of map[type] || []) fn(ev);
}

let bootDrawCalls = 0;
let bootActiveTex = 13;
const bootBoundTex = new Map();
let bootBoundFbo = null;
const bootFboAtt = new Map();
let bootAttrIdx = 0;
const bootAttrMap = new Map();
const bootEnabledAttrs = new Set();

const bootGlMock = {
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
  getAttribLocation: (p, n) => { const k = `${p.id}:${n}`; if (!bootAttrMap.has(k)) bootAttrMap.set(k, bootAttrIdx++); return bootAttrMap.get(k); },
  getUniformLocation: () => ({}),
  enable: () => {}, disable: () => {}, blendFunc: () => {}, depthMask: () => {},
  createBuffer: () => ({}), bindBuffer: () => {}, bufferData: () => {}, bufferSubData: () => {}, deleteBuffer: () => {},
  createTexture: () => ({ texId: Math.random() }),
  bindTexture: (_t, tex) => { bootBoundTex.set(bootActiveTex, tex); },
  texImage2D: () => {}, generateMipmap: () => {},
  texParameteri: () => {}, deleteTexture: () => {},
  activeTexture: (u) => { bootActiveTex = u; },
  createFramebuffer: () => ({ fboId: Math.random() }),
  bindFramebuffer: (_t, fbo) => { bootBoundFbo = fbo; },
  createRenderbuffer: () => ({}), bindRenderbuffer: () => {}, renderbufferStorage: () => {},
  framebufferTexture2D: (_t, _a, _tt, tex) => { if (bootBoundFbo) bootFboAtt.set(bootBoundFbo, tex); },
  framebufferRenderbuffer: () => {},
  checkFramebufferStatus: () => 34,
  deleteFramebuffer: () => {}, deleteRenderbuffer: () => {},
  viewport: () => {}, clearColor: () => {}, clear: () => {},
  enableVertexAttribArray: (i) => { bootEnabledAttrs.add(i); },
  disableVertexAttribArray: (i) => { bootEnabledAttrs.delete(i); },
  vertexAttribPointer: () => {},
  uniform1i: () => {}, uniform1f: () => {}, uniform3fv: () => {}, uniform4fv: () => {}, uniformMatrix4fv: () => {},
  drawArrays: () => { bootDrawCalls++; }
};

elements['gl-canvas'].getContext = () => bootGlMock;
elements['game-canvas'].addEventListener = (t, fn) => addListener(canvasListeners, t, fn);
let pointerLockLastOptions = undefined;
elements['game-canvas'].requestPointerLock = (opts) => {
  // Garantir compatibilidade macOS: nunca passar { unadjustedMovement: true }!
  pointerLockLastOptions = opts;
  assert.strictEqual(opts, undefined, 'requestPointerLock must be called without options on macOS to avoid NotSupportedError');
  sandbox.document.pointerLockElement = elements['game-canvas'];
  dispatch(docListeners, 'pointerlockchange');
  return Promise.resolve();
};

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
  Promise,
  Float32Array,
  Uint8Array,
  ArrayBuffer,
  DataView,
  TextEncoder,
  setTimeout: () => 0,
  clearTimeout: () => {},
  performance: { now: () => simNow },
  requestAnimationFrame: (cb) => { sandbox._rafCb = cb; return 1; },
  localStorage: {
    _data: {},
    getItem(k) { return this._data[k] ?? null; },
    setItem(k, v) { this._data[k] = String(v); }
  },
  document: {
    pointerLockElement: null,
    exitPointerLock: () => {
      if (sandbox.document.pointerLockElement) {
        sandbox.document.pointerLockElement = null;
        dispatch(docListeners, 'pointerlockchange');
      }
    },
    addEventListener: (t, fn) => addListener(docListeners, t, fn),
    getElementById: (id) => elements[id] || makeMockElement(id),
    createElement: (tag) => (tag === 'canvas' ? makeMockCanvas() : makeMockElement(tag)),
    querySelectorAll: () => []
  },
  innerWidth: 960,
  innerHeight: 600,
  addEventListener: (t, fn) => addListener(winListeners, t, fn)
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
  'src/models_farm.js',
  'src/models_animals.js',
  'src/models_food.js',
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
  createBuffer: () => ({}), bindBuffer: () => {}, bufferData: () => {}, bufferSubData: () => {}, deleteBuffer: () => {},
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
  uniform1i: () => {}, uniform1f: () => {}, uniform3fv: () => {}, uniform4fv: () => {}, uniformMatrix4fv: () => {},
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
// Colinas/montanhas/bosques do horizonte nunca podem invadir o mapa jogável (bug: jogador "dentro" de colina)
{
  const hv = r3.debugHorizonVerts();
  assert.ok(hv && hv.length > 0, 'Horizon mesh should be built');
  let intrusions = 0;
  for (let i = 0; i < hv.length; i += 13) {
    const x = hv[i], y = hv[i + 1], z = hv[i + 2];
    if (y > 0.05 && x > 0.5 && x < sandbox.ValeDourado.DATA.MAP_WIDTH - 0.5 && z > 0.5 && z < sandbox.ValeDourado.DATA.MAP_HEIGHT - 0.5) intrusions++;
  }
  assert.strictEqual(intrusions, 0, `Horizon geometry intrudes into the playable map (${intrusions} vertices)`);
}
// Câmera de 3ª pessoa ao lado do paredão da cachoeira não pode colapsar para dentro da cabeça do personagem
{
  const camState = sandbox.ValeDourado.STATE.createNewGameState();
  camState.player.x = 14;
  camState.player.y = 2;
  for (const yaw of [0, Math.PI / 2]) {
    const v = r3.debugCameraVectors(camState, { mode: 'orbit', yaw, pitch: -0.46, dist: 10.6 });
    const d = Math.hypot(v.eye[0] - v.target[0], v.eye[1] - v.target[1], v.eye[2] - v.target[2]);
    assert.ok(d > 5, `Orbit camera collapsed next to the cliff (yaw ${yaw.toFixed(2)}, dist ${d.toFixed(2)})`);
  }
  // Atrás do paredão a câmera é puxada para fora da pedra (não atravessa)
  camState.player.x = 20;
  camState.player.y = 4;
  const vb = r3.debugCameraVectors(camState, { mode: 'orbit', yaw: Math.PI, pitch: -0.3, dist: 10.6 });
  assert.ok(vb.eye[2] > 2.0 || vb.eye[1] > 4.9, 'Camera must not sit inside the cliff rock');
}
const rayHit = r3.screenToTile(480, 300);
assert.ok(rayHit && Number.isFinite(rayHit.x) && Number.isFinite(rayHit.y), '3D raycast should hit ground');
const projected = r3.projectToScreen(testState.player.x + 0.5, 1.0, testState.player.y + 0.5);
assert.ok(projected && Number.isFinite(projected.x) && Number.isFinite(projected.y), '3D projection should return screen coords');

testState.timeMinutes = 1260; // noite com estrelas
testState.weather = 'rainy';
r3.renderScene(testState, testRuntime, { mode: 'first', yaw: 2.68, pitch: -0.25, dist: 9.5, jumpY: 0.2, fovBoost: 0.08 });
const fpHit = r3.raycastTarget(480, 300, testState, 5.2);
assert.ok(fpHit && Number.isFinite(fpHit.x) && Number.isFinite(fpHit.y), 'First-person 3D raycastTarget should hit terrain/object');

// Testar Viewmodel em 1ª pessoa com semente, recurso, consumível e mão vazia
testState.inventory[0] = { id: 'parsnip_seed', qty: 5, quality: 0 };
testState.selectedSlot = 0;
r3.renderScene(testState, testRuntime, { mode: 'first', yaw: 2.68, pitch: -0.1, dist: 9.5 });
testState.inventory[0] = { id: 'coffee', qty: 1, quality: 0 };
r3.renderScene(testState, testRuntime, { mode: 'first', yaw: 2.68, pitch: -0.1, dist: 9.5 });
testState.inventory[0] = null;
r3.renderScene(testState, testRuntime, { mode: 'first', yaw: 2.68, pitch: -0.1, dist: 9.5 });

// Testar reconstrução de terreno, céu e vegetações nas 4 estações
for (let sIdx = 0; sIdx < 4; sIdx++) {
  testState.seasonIndex = sIdx;
  r3.renderScene(testState, testRuntime, { mode: 'orbit', yaw: sIdx * 1.5, pitch: -0.55, dist: 10 });
}

// Validar Metodologia V2Fun: Especificações em 5 Blocos, Mesa Giratória 360° e Exportação Binária .GLB
const FARM_MODELS = sandbox.ValeDourado.FARM_MODELS;
assert.ok(FARM_MODELS && Object.keys(FARM_MODELS.models).length === 13, 'Quaternius FARM_MODELS should contain all 13 models');
const ANIMAL_MODELS = sandbox.ValeDourado.ANIMAL_MODELS;
assert.ok(ANIMAL_MODELS && Object.keys(ANIMAL_MODELS).length === 5, 'FarmAnimals ANIMAL_MODELS should contain all 5 animals');
const FOOD_MODELS = sandbox.ValeDourado.FOOD_MODELS;
assert.ok(FOOD_MODELS && FOOD_MODELS.models && Object.keys(FOOD_MODELS.models).length >= 20, 'Kenney FOOD_MODELS should be loaded');
for (const [fname, fm] of Object.entries(FOOD_MODELS.models)) {
  assert.ok(fm.v.length > 0 && fm.v.length % 3 === 0 && fm.n.length === fm.v.length, `Food model ${fname} has invalid vertex arrays`);
  assert.strictEqual(fm.c.length, fm.v.length / 3, `Food model ${fname} needs one palette color per vertex`);
  assert.ok(fm.t.length > 0 && fm.t.length % 3 === 0, `Food model ${fname} has invalid triangles`);
  assert.ok(fm.t.every((i) => i < fm.c.length) && fm.c.every((ci) => ci < FOOD_MODELS.palette.length), `Food model ${fname} has out-of-range indices`);
}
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

// Validar máquina de estados de Pointer Lock estilo Minecraft (Captura, Rotação 360°, Anti-Jump, ESC -> Pausa, Inventário -> Libera e Retoma!)
assert.strictEqual(sandbox.document.pointerLockElement, null, 'Pointer should start unlocked before user gesture');
dispatch(canvasListeners, 'mousedown', { button: 0 });
assert.strictEqual(sandbox.document.pointerLockElement, elements['game-canvas'], 'Clicking canvas should acquire Pointer Lock');

// Verificar proteção contra saltos bruscos nos primeiros 55ms após travar o cursor e rotação fluida imediata
const compassBefore = elements['hud-compass'].textContent;
dispatch(winListeners, 'mousemove', { movementX: 500, movementY: -400 }); // spike > 95px nos primeiros 55ms ignorado!
assert.strictEqual(elements['hud-compass'].textContent, compassBefore, 'Initial warp spike must not jump camera');
dispatch(winListeners, 'mousemove', { movementX: 35, movementY: -10 }); // movimento legítimo funciona imediatamente mesmo no 1º instante!
assert.notStrictEqual(elements['hud-compass'].textContent, compassBefore, 'Valid mouse movement should rotate 1st-person camera immediately');

// Simular ESC nativo liberando o Pointer Lock -> deve abrir automaticamente o Menu de Pausa!
sandbox.document.pointerLockElement = null;
dispatch(docListeners, 'pointerlockchange');
assert.strictEqual(elements['modal-overlay'].classList.contains('hidden'), false, 'Releasing Pointer Lock via ESC must open Pause Menu');
assert.ok(elements['modal-title'].textContent.includes('Pausado'), 'Modal title must indicate Pause Menu');

// Fechar pausa e abrir Inventário (I) -> deve liberar cursor sem cair na tela de pausa por cima!
dispatch(winListeners, 'keydown', { code: 'Escape', preventDefault: () => {} });
assert.strictEqual(sandbox.document.pointerLockElement, elements['game-canvas'], 'Closing Pause Menu should recapture Pointer Lock');
dispatch(winListeners, 'keydown', { code: 'KeyI', preventDefault: () => {} });
assert.strictEqual(sandbox.document.pointerLockElement, null, 'Opening Inventory must release Pointer Lock');
assert.ok(elements['modal-title'].textContent.includes('Mochila'), 'Inventory modal should remain active without Pause override');
dispatch(winListeners, 'keydown', { code: 'KeyI', preventDefault: () => {} });
assert.strictEqual(sandbox.document.pointerLockElement, elements['game-canvas'], 'Closing Inventory should recapture Pointer Lock');

// Simular frames reais do loop principal com WASD + Shift + Espaço + troca de hotbar pressionados!
assert.strictEqual(typeof sandbox._rafCb, 'function', 'Game loop requestAnimationFrame should be registered');
dispatch(winListeners, 'keydown', { code: 'KeyW', preventDefault: () => {} });
dispatch(winListeners, 'keydown', { code: 'KeyD', preventDefault: () => {} });
dispatch(winListeners, 'keydown', { code: 'ShiftLeft', preventDefault: () => {} });
dispatch(winListeners, 'keydown', { code: 'Space', preventDefault: () => {} });
dispatch(winListeners, 'keydown', { code: 'Digit2', preventDefault: () => {} });
for (let f = 1; f <= 15; f++) {
  simNow += 32;
  sandbox._rafCb(simNow);
}
dispatch(winListeners, 'keyup', { code: 'KeyW' });
dispatch(winListeners, 'keyup', { code: 'KeyD' });
dispatch(winListeners, 'keyup', { code: 'ShiftLeft' });
dispatch(winListeners, 'keyup', { code: 'Space' });
assert.strictEqual(sandbox.document.pointerLockElement, elements['game-canvas'], 'WASD + Jump + Sprint frames must keep Pointer Lock active without errors');

// Limite de FPS: quadros mais rápidos que 180 FPS (monitor 240Hz) não devem rodar update/render
const drawsBefore = bootDrawCalls;
sandbox._rafCb(simNow + 1.0);
assert.strictEqual(bootDrawCalls, drawsBefore, 'Frames above the FPS limit must be skipped');
simNow += 6;
sandbox._rafCb(simNow);
assert.ok(bootDrawCalls > drawsBefore, 'Frames within the FPS limit must render');

console.log(`Browser + 1st-Person Pointer Lock + PBR V2Fun 3D/360 + GLB test OK: ${Object.keys(ITEMS).length} itens, ${A3D.ASSET_SPECS.length} ativos GLB e ${drawCalls} draw calls!`);
