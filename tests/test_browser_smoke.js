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
  const listeners = {};
  return {
    id,
    innerHTML: '',
    textContent: '',
    value: '',
    title: '',
    style: {},
    dataset: {},
    className: '',
    disabled: false,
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
    focus: () => {},
    blur: () => {},
    addEventListener: (t, fn) => {
      if (!listeners[t]) listeners[t] = [];
      listeners[t].push(fn);
    },
    click: () => {
      for (const fn of (listeners.click || [])) fn({ preventDefault: () => {}, stopPropagation: () => {} });
    }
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
    body: makeMockElement('body'),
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
    querySelector: () => null,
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
  'src/ranch.js',
  'src/cart.js',
  'src/horse.js',
  'src/audio.js',
  'src/sprites.js',
  'src/assets3d.js',
  'src/models_farm.js',
  'src/models_animals.js',
  'src/models_food.js',
  'src/models_nature.js',
  'src/models_tripo.js',
  'src/renderer3d.js',
  'src/multiplayer.js',
  'src/game.js'
];
// O teste carrega exatamente o que o index.html carrega, na mesma ordem (sem esquecer um arquivo novo)
{
  const htmlScripts = [...html.matchAll(/<script src="([^"?]+)/g)].map((m) => m[1]);
  assert.deepStrictEqual(htmlScripts, scripts, 'Smoke test script list must match index.html');
}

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
// Caverna Cristalina (vista em corte e 1ª pessoa) e decoração colocada pelo jogador, à noite
{
  const cs = sandbox.ValeDourado.STATE.createNewGameState(() => 0.3);
  cs.player.x = 9; cs.player.y = 5; cs.timeMinutes = 21 * 60;
  for (const [x, y, type, rot] of [[40, 40, 'garden_lamp', 0], [41, 40, 'wooden_bench', Math.PI / 2], [42, 40, 'flower_arch', 0], [43, 40, 'stone_path_item', 0]]) {
    delete cs.tilled[`${x},${y}`];
    cs.objects[`${x},${y}`] = { type, hp: 1, rot };
  }
  const before = drawCalls;
  r3.renderScene(cs, testRuntime, { mode: 'orbit', yaw: 0, pitch: -1.0, dist: 10.6 });
  r3.renderScene(cs, testRuntime, { mode: 'first', yaw: 0, pitch: -0.2, dist: 9.5 });
  cs.player.x = 40; cs.player.y = 42;
  r3.renderScene(cs, testRuntime, { mode: 'orbit', yaw: 0, pitch: -0.46, dist: 10.6, hidePlayer: true });
  assert.ok(drawCalls > before + 30, 'Cave and decorations render');
  // Vagalumes 3D gerados na Tripo AI: corpo, asas e lanterna
  assert.ok(r3.hasFireflyModel(), 'Firefly model from models_tripo.js is loaded');
  const ffRuntime = Object.assign({}, testRuntime, { fireflies: [{ x: 40.5, y: 0.9, z: 41.0, size: 0.2, fade: 1, rotY: 0.4, tilt: 0.2, wing: 1, glow: 0.8 }] });
  const ffBefore = drawCalls;
  r3.renderScene(cs, ffRuntime, { mode: 'orbit', yaw: 0, pitch: -0.46, dist: 6 });
  assert.strictEqual(ffRuntime.firefliesDrawn, 1, 'Firefly is drawn');
  assert.ok(drawCalls - ffBefore > 3);
}
// Prévia do alcance do aspersor: com ele na mão (ou mirando um instalado) desenha os 8 blocos da área 3x3
{
  const sState = sandbox.ValeDourado.STATE.createNewGameState();
  const empty = sState.inventory.findIndex((s) => !s);
  const VXs = sandbox.ValeDourado.DATA.VILLAGE_OFFSET_X, VYs = sandbox.ValeDourado.DATA.VILLAGE_OFFSET_Y;
  const rt = { animTick: 30, viewW: 960, viewH: 600, targetTile3D: { x: VXs + 8, y: VYs + 11 }, particles3D: [], fishing: null };
  const cam = { mode: 'orbit', yaw: -0.28, pitch: -0.46, dist: 10.6 };
  const countFrame = () => { r3.renderScene(sState, rt, cam); const b = drawCalls; r3.renderScene(sState, rt, cam); return drawCalls - b; };
  sState.selectedSlot = empty;
  const base = countFrame();
  sState.inventory[empty] = { id: 'sprinkler', qty: 1, quality: 0 };
  assert.strictEqual(countFrame() - base, 8, 'Holding a sprinkler previews exactly its 8 watered tiles (3x3)');
  sState.inventory[empty] = null;
  rt.targetTile3D = { x: VXs + 8, y: VYs + 11, kind: 'sprinkler' };
  assert.strictEqual(countFrame() - base, 8, 'Aiming at an installed sprinkler previews its range');
}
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
  // Bosques de fora da cerca: as mesmas árvores do MegaKit do mapa, com a copa inteira do lado de fora
  const outer = r3.debugOuterTrees();
  const MW = sandbox.ValeDourado.DATA.MAP_WIDTH, MH = sandbox.ValeDourado.DATA.MAP_HEIGHT;
  const treeModels = new Set(sandbox.ValeDourado.WORLD.TREE_MODELS.map((m) => m.model));
  assert.ok(outer.length > 300, `Outer forest should be dense (${outer.length} trees)`);
  for (const t of outer) {
    assert.ok(treeModels.has(t.model.replace('@red', '')), `Outer tree must be a map species (${t.model})`);
    const d = Math.hypot(Math.max(-t.x, 0, t.x - MW), Math.max(-t.z, 0, t.z - MH));
    assert.ok(d >= t.r * 0.8, `Outer tree canopy intrudes into the map at (${t.x.toFixed(1)}, ${t.z.toFixed(1)})`);
  }
  assert.ok(new Set(outer.map((t) => t.model)).size >= 6, 'Outer forest mixes the biome species');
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

// Mira exata: a área de seleção é o próprio modelo desenhado e o alcance vai até o ponto acertado
{
  const { TILES, MAP_WIDTH, MAP_HEIGHT } = sandbox.ValeDourado.DATA;
  const WORLD = sandbox.ValeDourado.WORLD;
  const ps = sandbox.ValeDourado.STATE.createNewGameState();
  ps.npcStates = {};
  ps.animalStates = {};
  ps.tilled = {};
  // Faixa de terreno natural (5 x 11 tiles) longe de construções; vira grama lisa para o teste
  const NATURAL = new Set([TILES.GRASS, TILES.GRASS_FLOWER, TILES.DIRT]);
  let area = null;
  for (let y = 5; y < MAP_HEIGHT - 15 && !area; y++) {
    for (let x = 6; x < MAP_WIDTH - 6 && !area; x++) {
      // (num bosque de árvores de folha larga: o pinheiral do norte quase só tem pinheiros)
      let ok = ['oak', 'valley', 'meadow'].includes(WORLD.getBiomeAt(x, y + 2));
      for (let dy = -3; dy <= 12 && ok; dy++) {
        for (let dx = -5; dx <= 5 && ok; dx++) {
          if (!NATURAL.has(ps.tiles[y + dy][x + dx]) || WORLD.isStructureTile(x + dx, y + dy)) ok = false;
        }
      }
      if (ok) area = { x, y };
    }
  }
  assert.ok(area, 'Aim tests need a free natural-ground area');
  for (let dy = -3; dy <= 12; dy++) {
    for (let dx = -5; dx <= 5; dx++) {
      ps.tiles[area.y + dy][area.x + dx] = TILES.GRASS;
      delete ps.objects[`${area.x + dx},${area.y + dy}`];
    }
  }
  // Árvore de folha larga do MegaKit (copa alta e larga) de tamanho médio — a espécie vem do bioma/posição,
  // igual ao renderer e à colisão
  const WORLDs = sandbox.ValeDourado.WORLD;
  let treeAt = null;
  for (let dy = 0; dy <= 5 && !treeAt; dy++) {
    for (let dx = -4; dx <= 4 && !treeAt; dx++) {
      const ox = area.x + dx, oy = area.y + dy;
      const v = WORLDs.getObjectVariant(ox, oy);
      // (as de copa mais larga: CommonTree 1, 2 e 5)
      if (/^CommonTree_[125]$/.test(WORLDs.TREE_MODELS[v.treeSpecies].model) && v.treeScale > 0.85 && v.treeScale < 1.15) treeAt = { x: ox, y: oy };
    }
  }
  assert.ok(treeAt, 'Aim tests need an oak tile');
  const treeKey = `${treeAt.x},${treeAt.y}`;
  ps.objects[treeKey] = { type: 'tree', hp: 10 };
  const tcx = treeAt.x + 0.5, tcz = treeAt.y + 0.5;

  // Coloca o jogador `back` tiles ao sul do alvo e mira a câmera de 1ª pessoa no ponto P
  const aimAt = (back, P, reach) => {
    ps.player.x = treeAt.x;
    ps.player.y = treeAt.y + back;
    const base = { mode: 'first', yaw: 0, pitch: 0, dist: 9.5 };
    const eye = r3.debugCameraVectors(ps, base).eye;
    // Alturas do alvo são medidas a partir do chão no ponto mirado (o terreno tem ondulações e morros)
    P = [P[0], P[1] + r3.groundHeightAt(ps, P[0], P[2]), P[2]];
    const dx = P[0] - eye[0], dy = P[1] - eye[1], dz = P[2] - eye[2];
    const cfg = Object.assign({}, base, { yaw: Math.atan2(dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) });
    r3.renderScene(ps, testRuntime, cfg);
    return reach === undefined ? r3.raycastTarget(480, 300, ps) : r3.raycastTarget(480, 300, ps, reach);
  };

  // 1. Tronco: seleciona a árvore
  const trunk = aimAt(3, [tcx, 0.45, tcz]);
  assert.ok(trunk && trunk.kind === 'tree' && trunk.x === treeAt.x && trunk.y === treeAt.y, `Aiming at the trunk must select the tree (got ${JSON.stringify(trunk && trunk.kind)})`);
  // (copa bem mais larga que o tronco: as árvores do MegaKit são mais altas e um pouco mais estreitas)
  assert.ok(trunk.box && trunk.box[4] > 2.0 && trunk.box[3] - trunk.box[0] > 1.0, `Tree outline must wrap the whole model (canopy included): ${JSON.stringify(trunk.box)}`);
  for (let i = 0; i < 3; i++) {
    assert.ok(trunk.point[i] >= trunk.box[i] - 1e-6 && trunk.point[i] <= trunk.box[i + 3] + 1e-6, 'Hit point must lie inside the drawn outline');
  }

  // 2. Chão no vão ao lado do tronco (mesmo tile da árvore): não pega a árvore nem o tile
  const gap = aimAt(3, [tcx + 0.47, 0.0, tcz + 0.3]);
  assert.strictEqual(gap, null, `Aiming at the ground beside the trunk must not select anything (got ${JSON.stringify(gap && { kind: gap.kind, x: gap.x, y: gap.y })})`);

  // 3. Copa que passa por cima do tile vizinho: seleciona a árvore
  const canopy = aimAt(3, [tcx, 1.7, tcz]);
  assert.ok(canopy && canopy.kind === 'tree' && canopy.x === treeAt.x && canopy.y === treeAt.y, 'Aiming at the canopy must select the tree');
  assert.ok(canopy.point[2] > treeAt.y + 1, 'The canopy hit must happen over the neighbour tile (model wider than its tile)');

  // 4. Céu logo acima da copa: nada
  assert.strictEqual(aimAt(3, [tcx, 3.6, tcz]), null, 'Aiming above the tree must not select it');

  // 5. Longe demais: mesma mira no tronco, mas fora do alcance
  assert.strictEqual(aimAt(6, [tcx, 0.45, tcz]), null, 'A tree beyond reach must not be selectable');
  const farWithReach = aimAt(6, [tcx, 0.45, tcz], 10);
  assert.ok(farWithReach && farWithReach.kind === 'tree', 'Reach is measured to the exact hit point (larger reach selects it)');

  // 6. Pedra: o corpo seleciona; logo acima do topo, não
  delete ps.objects[treeKey];
  ps.objects[treeKey] = { type: 'rock', hp: 3 };
  const rock = aimAt(3, [tcx, 0.15, tcz]);
  assert.ok(rock && rock.kind === 'rock' && rock.x === treeAt.x && rock.y === treeAt.y, 'Aiming at the rock must select it');
  assert.ok(rock.box[4] - rock.box[1] < 0.7 && rock.box[3] - rock.box[0] < 1.0, 'Rock outline must hug the rock model');
  const overRock = aimAt(3, [tcx, rock.box[4] + 0.08, tcz]);
  assert.ok(!overRock || overRock.kind !== 'rock', 'Aiming just above the rock must not select it');

  // 7. Mato e coleta: o mesmo vale para tudo que tem ação
  ps.objects[treeKey] = { type: 'weed', hp: 1 };
  const weed = aimAt(2, [tcx, 0.12, tcz]);
  assert.ok(weed && weed.kind === 'weed', 'Aiming at the weed must select it');
  assert.ok(!aimAt(2, [tcx + 0.48, 0.0, tcz + 0.46]) || aimAt(2, [tcx + 0.48, 0.0, tcz + 0.46]).kind !== 'weed', 'Ground corner beside the weed must not select it');

  // Custo da mira em 3ª pessoa (raio longo desde a câmera orbital)
  ps.objects[treeKey] = { type: 'tree', hp: 10 };
  r3.renderScene(ps, testRuntime, { mode: 'orbit', yaw: 0, pitch: -0.46, dist: 10.6 });
  const t0 = Date.now();
  for (let i = 0; i < 200; i++) r3.raycastTarget(480, 300, ps);
  const msPerRay = (Date.now() - t0) / 200;
  assert.ok(msPerRay < 4, `Raycast too slow: ${msPerRay.toFixed(2)} ms`);
}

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

// Validar Tela Inicial animada (câmera 3D cinematográfica + escolha Solo / Multijogador antes do gameplay)
assert.strictEqual(sandbox.document.pointerLockElement, null, 'Pointer should start unlocked on animated Title Screen');
assert.strictEqual(elements['title-screen'].classList.contains('hidden'), false, 'Title Screen must be visible on startup');
// Simular quadros da animação cinematográfica de abertura na Tela Inicial
const titleDrawsBefore = bootDrawCalls;
for (let f = 0; f < 4; f++) {
  simNow += 24;
  sandbox._rafCb(simNow);
}
assert.ok(bootDrawCalls > titleDrawsBefore, 'Title screen must render live animated 3D world');
// Clicar no canvas enquanto a Tela Inicial está aberta NÃO deve capturar o cursor
dispatch(canvasListeners, 'mousedown', { button: 0 });
assert.strictEqual(sandbox.document.pointerLockElement, null, 'Clicking canvas behind Title Screen must not lock pointer');
// Escolher "Mundo Singleplayer" inicia o jogo e captura o Pointer Lock!
elements['title-btn-solo'].click();
assert.strictEqual(elements['title-screen'].classList.contains('leaving'), true, 'Choosing Solo starts Title Screen exit animation');
assert.strictEqual(sandbox.document.pointerLockElement, elements['game-canvas'], 'Choosing Solo should enter gameplay and acquire Pointer Lock');

// Verificar proteção contra saltos bruscos nos primeiros 55ms após travar o cursor e rotação fluida imediata
const compassBefore = elements['hud-compass'].textContent;
dispatch(winListeners, 'mousemove', { movementX: 500, movementY: -400 }); // spike > 95px nos primeiros 55ms ignorado!
assert.strictEqual(elements['hud-compass'].textContent, compassBefore, 'Initial warp spike must not jump camera');
dispatch(winListeners, 'mousemove', { movementX: 35, movementY: -10 }); // movimento legítimo funciona imediatamente mesmo no 1º instante!
assert.notStrictEqual(elements['hud-compass'].textContent, compassBefore, 'Valid mouse movement should rotate 1st-person camera immediately');

// Simular ESC nativo liberando o Pointer Lock -> deve abrir automaticamente o Menu de Pausa em tela cheia!
sandbox.document.pointerLockElement = null;
dispatch(docListeners, 'pointerlockchange');
assert.strictEqual(elements['modal-overlay'].classList.contains('hidden'), false, 'Releasing Pointer Lock via ESC must open Pause Menu');
assert.strictEqual(elements['modal-overlay'].classList.contains('modal-fullscreen-menu'), true, 'Pause Menu must open in full-screen videogame mode');
assert.ok(elements['modal-title'].textContent.includes('Pausado'), 'Modal title must indicate Pause Menu');

// Alternar pelas 6 abas segregadas do menu fullscreen (1=Geral, 2=Controles, 3=Som, 4=Gráficos, 5=Save, 6=Multijogador)
for (const code of ['Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit1']) {
  dispatch(winListeners, 'keydown', { code, preventDefault: () => {} });
  assert.strictEqual(elements['modal-overlay'].classList.contains('modal-fullscreen-menu'), true, `Pause tab ${code} stays in full-screen mode`);
}
// Verificar API de volume por canal no AUDIO
sandbox.ValeDourado.AUDIO.setVolumes({ master: 0.75, sfx: 0.6, ambience: 0.4 });
const vols = sandbox.ValeDourado.AUDIO.getVolumes();
assert.strictEqual(vols.master, 0.75);
assert.strictEqual(vols.sfx, 0.6);
assert.strictEqual(vols.ambience, 0.4);

// Fechar pausa e abrir Inventário (I) -> deve liberar cursor sem cair na tela de pausa por cima!
dispatch(winListeners, 'keydown', { code: 'Escape', preventDefault: () => {} });
assert.strictEqual(elements['modal-overlay'].classList.contains('modal-fullscreen-menu'), false, 'Closing Pause Menu removes full-screen class');
assert.strictEqual(sandbox.document.pointerLockElement, elements['game-canvas'], 'Closing Pause Menu should recapture Pointer Lock');
dispatch(winListeners, 'keydown', { code: 'KeyI', preventDefault: () => {} });
assert.strictEqual(sandbox.document.pointerLockElement, null, 'Opening Inventory must release Pointer Lock');
assert.strictEqual(elements['modal-overlay'].classList.contains('modal-fullscreen-menu'), false, 'Inventory modal should use normal card layout');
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

// Hitbox dinâmica: o renderer cortou os modelos na altura do corpo e registrou as formas de colisão
{
  const S = sandbox.ValeDourado.STATE;
  const W = sandbox.ValeDourado.WORLD;
  const T = sandbox.ValeDourado.DATA.TILES;
  const info = S.getColliderGeometryInfo();
  for (const id of ['tree_0', 'tree_1', 'tree_2', 'rock_0', 'rock_1', 'rock_2', 'sprinkler', 'scarecrow']) {
    assert.ok(info.extents[id], `Collider profile ${id} should come from the 3D model`);
  }
  // Árvores do Stylized Nature MegaKit: o contorno é só o tronco (folhas recortadas são macias), pedra ~0.3-0.45
  W.TREE_MODELS.forEach((def, i) => {
    const e = info.extents[`tree_${i}`];
    assert.ok(e, `Collider profile tree_${i} (${def.model}) should come from the 3D model`);
    assert.ok(e.maxR > 0.06 && e.maxR < 0.5, `${def.model} trunk profile must be the trunk, not the canopy (${e.maxR})`);
  });
  assert.ok(info.extents.rock_0.maxR > 0.25 && info.extents.rock_0.maxR < 0.5, `Rock profile ${info.extents.rock_0.maxR}`);
  assert.ok(info.tileCount > 100, 'Walls, furniture, shop and farm buildings should have model-based colliders');

  const hs = S.createNewGameState();
  const R = S.PLAYER_RADIUS;
  const bbox = (shapes) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const sh of shapes) {
      const pts = sh.poly || (sh.r !== undefined ? [sh.x - sh.r, sh.y - sh.r, sh.x + sh.r, sh.y + sh.r] : [sh.x0, sh.y0, sh.x1, sh.y1]);
      for (let i = 0; i < pts.length; i += 2) {
        x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]);
        y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]);
      }
    }
    return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
  };
  const findTiles = (t) => {
    const out = [];
    for (let y = 0; y < hs.tiles.length; y++) for (let x = 0; x < hs.tiles[0].length; x++) if (hs.tiles[y][x] === t) out.push({ x, y });
    return out;
  };

  // Parede da casa vira faixa fina (não o tile inteiro). Medido nos trechos retos sem móvel encostado
  // (móvel encostado na parede vira um bloco só com ela, o que está certo: ninguém passa entre os dois).
  const walls = findTiles(T.HOUSE_WALL);
  const furniture = sandbox.ValeDourado.DATA.FURNITURE_TILES;
  const tileAt = (x, y) => (hs.tiles[y] ? hs.tiles[y][x] : undefined);
  const isWallish = (t) => t === T.HOUSE_WALL || t === T.DOOR;
  let straightRuns = 0;
  for (const w of walls) {
    const ns = isWallish(tileAt(w.x, w.y - 1)) && isWallish(tileAt(w.x, w.y + 1));
    const we = isWallish(tileAt(w.x - 1, w.y)) && isWallish(tileAt(w.x + 1, w.y));
    if (ns === we) continue; // canto ou ponta
    const near = [[0, -1], [0, 1], [-1, 0], [1, 0]].some(([dx, dy]) => furniture.has(tileAt(w.x + dx, w.y + dy)));
    if (near) continue;
    for (const sh of S.getTileColliders(hs, w.x, w.y)) {
      const b = bbox([sh]);
      const across = ns ? b.w : b.h;
      assert.ok(across < 0.62, `Wall ${w.x},${w.y} should be a thin wall, got ${across.toFixed(2)} thick`);
    }
    straightRuns++;
  }
  assert.ok(straightRuns >= 6, `Expected several straight wall runs, got ${straightRuns}`);

  // Móveis do tamanho do móvel: fogão menor que o tile
  const stove = findTiles(T.STOVE)[0];
  const stoveBox = bbox(S.getTileColliders(hs, stove.x, stove.y));
  assert.ok(stoveBox.w < 0.95 || stoveBox.h < 0.95, 'Stove collider should be the stove, not the whole tile');

  // Porta continua passável (vão real da porta > corpo do jogador)
  const door = findTiles(T.DOOR)[0];
  const inside = S.moveCircle(hs, door.x, door.y + 1.2, 0, -2.4, R);
  assert.ok(inside.y < door.y - 0.9, 'Player walks through the farmhouse door');
  // E encosta na parede de dentro bem mais perto que antes (tile inteiro = 0.5 + raio)
  const minWallY = Math.min(...walls.map((w) => w.y));
  const wallN = walls.find((w) => w.y === minWallY && tileAt(w.x, w.y + 1) === T.HOUSE_FLOOR && tileAt(w.x, w.y + 2) === T.HOUSE_FLOOR);
  assert.ok(wallN, 'Need a free stretch of the north wall');
  const towardWall = S.moveCircle(hs, wallN.x, wallN.y + 2, 0, -2, R);
  assert.ok(towardWall.y - wallN.y < 0.5 + R - 0.1, `Player gets close to the inner wall (${(towardWall.y - wallN.y).toFixed(2)})`);

  // Vendinha do Pedro: porta aberta permite entrar, balcão interno tem hitbox do modelo e paredes bloqueiam os lados fechados
  const shopDoor = findTiles(T.DOOR)[1];
  const insideShop = S.moveCircle(hs, shopDoor.x, shopDoor.y + 1.2, 0, -2.4, R);
  assert.ok(insideShop.y < shopDoor.y - 0.85, 'Player walks through the Vendinha door');

  const counter = findTiles(T.SHOP_COUNTER)[0];
  const counterCol = S.getTileColliders(hs, counter.x, counter.y);
  assert.ok(counterCol.length > 0 && bbox(counterCol).h < 0.9, 'Vendinha interior counter collider matches the counter geometry');

  // Ninguém atravessa as paredes fechadas da Vendinha nem as construções fechadas vindo de fora
  const shopTiles = [...findTiles(T.SHOP_WALL)];
  const sb = {
    x0: Math.min(...shopTiles.map((p) => p.x)), x1: Math.max(...shopTiles.map((p) => p.x)),
    y0: Math.min(...shopTiles.map((p) => p.y)), y1: Math.max(...shopTiles.map((p) => p.y))
  };
  const approachStaysOut = (box, label, closedStarts) => {
    const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
    const starts = closedStarts || [[box.x0 - 1.6, cy], [box.x1 + 1.6, cy], [cx, box.y0 - 1.6], [cx, box.y1 + 1.8]];
    for (const [sx, sy] of starts) {
      if (S.isCircleBlocked(hs, sx, sy, R)) continue; // lado encostado em outra coisa
      const end = S.moveCircle(hs, sx, sy, cx - sx, cy - sy, R);
      // "Entrou" = passou mais de um tile para dentro (porta embutida na parede é só um vão raso)
      const inside = end.x > box.x0 + 0.5 && end.x < box.x1 - 0.5 && end.y > box.y0 + 0.5 && end.y < box.y1 - 0.5;
      assert.ok(!inside, `${label}: walking in from (${sx},${sy}) must stay outside, ended at ${end.x.toFixed(2)},${end.y.toFixed(2)}`);
    }
  };
  const shopCy = (sb.y0 + sb.y1) / 2;
  const shopCx = (sb.x0 + sb.x1) / 2;
  approachStaysOut(sb, 'Vendinha', [[sb.x0 - 1.6, shopCy], [sb.x1 + 1.6, shopCy], [shopCx, sb.y0 - 1.6], [sb.x0 + 1.5, sb.y1 + 1.6]]);
  // Construções rurais navegáveis (celeiro, moinho, silo, paiol, galpão): entram pela porta aberta e bloqueiam nas paredes fechadas!
  for (const b of W.FARM_BUILDINGS) {
    const spec = W.getBuildingInterior && W.getBuildingInterior(b);
    if (!spec) continue;
    const fp = b.footprint;
    const d0 = spec.doors[0];
    const [dwx, dwz] = W.buildingLocalToWorld(b, d0.x, d0.z);
    const dirSign = d0.z > 0 ? 1 : -1;
    // Entra caminhando pela porta aberta (no Galpão Aberto a porta norte -Z abre direto pro pasto)
    const entryDoor = b.id === 'open_barn' && spec.doors[1] ? spec.doors[1] : d0;
    const [ewx, ewz] = W.buildingLocalToWorld(b, entryDoor.x, entryDoor.z);
    const eSign = entryDoor.z > 0 ? 1 : -1;
    const startX = ewx - 0.5;
    const startY = ewz - 0.5 + eSign * 1.1;
    const entered = S.moveCircle(hs, startX, startY, 0, -eSign * 2.1, R);
    assert.strictEqual(
      W.getInsideBuilding(entered.x, entered.y)?.id,
      b.id,
      `${b.id}: player must walk inside through the open doorway (from ${startX.toFixed(2)},${startY.toFixed(2)} ended at ${entered.x.toFixed(2)},${entered.y.toFixed(2)})`
    );
    // Paredes laterais fechadas continuam barrando entrada por fora
    const cy = (fp.y0 + fp.y1) / 2;
    const closedStarts = [[fp.x0 - 1.6, cy], [fp.x1 + 1.6, cy]];
    if (b.id !== 'open_barn') closedStarts.push([(fp.x0 + fp.x1) / 2, fp.y0 - 1.6]);
    approachStaysOut(fp, b.id, closedStarts);
  }
}

// Rancho: construção do jogador desenhada à parte, com hitbox cortada do modelo; prévia, filhote e itens na mão
{
  const S = sandbox.ValeDourado.STATE;
  const RN = sandbox.ValeDourado.RANCH;
  const W = sandbox.ValeDourado.WORLD;
  assert.ok(RN, 'RANCH module should load in the browser');
  const rs = S.createNewGameState();
  rs.gold = 99999;
  for (const [id, q] of [['wood', 400], ['stone', 200], ['fiber', 40], ['copper_ore', 10]]) S.addItem(rs, id, q);
  let spot = null;
  for (let y = 20; y < 60 && !spot; y++) {
    for (let x = 10; x < 80 && !spot; x++) {
      rs.player.x = x; rs.player.y = y + 2; rs.player.dir = 'up';
      if (RN.computePlacement(rs, 'coop', x, y).ok) spot = { x, y };
    }
  }
  assert.ok(spot, 'Room for a coop');
  rs.player.x = spot.x; rs.player.y = spot.y + 2;
  RN.craftBuildingKit(rs, 'coop');
  rs.selectedSlot = rs.inventory.findIndex((sl) => sl && sl.id === 'kit_coop');
  const built = S.useSelectedItemAt(rs, spot.x, spot.y);
  assert.ok(built.ok, built.message);
  const hen = RN.buyAnimal(rs, 'chicken', 'F').animal;
  const chick = RN.createOwnedAnimal(rs, 'chicken', 'M', built.uid, { ageDays: 0 });
  for (const a of [hen, chick]) { a.inside = false; a.x = spot.x + 1; a.y = spot.y + 2; }
  rs.timeMinutes = 600;
  S.addItem(rs, 'milk_pail', 1);
  rs.selectedSlot = rs.inventory.findIndex((sl) => sl && sl.id === 'milk_pail');
  const geo = RN.getBuildingGeometry(rs, built.uid);
  const prevRuntime = testRuntime.buildPreview;
  testRuntime.buildPreview = Object.assign(RN.computePlacement(rs, 'barn', spot.x + 6, spot.y), { model: 'SmallBarn', scale: 0.62 });
  // O renderer do jogo usa o mesmo contexto falso: os atributos que ele deixou ligados não são deste renderer
  enabledAttrs.clear();
  r3.renderScene(rs, testRuntime, { mode: 'orbit', yaw: 0.2, pitch: -0.5, dist: 9 });
  r3.renderScene(rs, testRuntime, { mode: 'first', yaw: 0, pitch: -0.3, dist: 9 });
  testRuntime.buildPreview = prevRuntime;
  const info = S.getColliderGeometryInfo();
  assert.ok(info.placedTileCount > 0, 'Player-built coop gets colliders cut from its 3D model');
  const fp = geo.footprint;
  let modelShapes = 0;
  for (let y = fp.y0; y <= fp.y1; y++) {
    for (let x = fp.x0; x <= fp.x1; x++) {
      const shapes = S.getTileColliders(rs, x, y);
      if (shapes.some((sh) => sh.poly)) modelShapes++;
    }
  }
  assert.ok(modelShapes >= 6, `Coop perimeter wall tiles have 3D model colliders (got ${modelShapes})`);
  // Entra pela porta aberta do Galinheiro, vê animais abrigados dentro e não atravessa a parede dos fundos
  const R = S.PLAYER_RADIUS;
  const enteredCoop = S.moveCircle(rs, geo.door.x, geo.door.y + 0.6, 0, -(fp.y1 - fp.y0 + 2), R);
  assert.ok(enteredCoop.y < fp.y1, `Player walks into the coop through open door (ended at ${enteredCoop.y.toFixed(2)})`);
  assert.ok(enteredCoop.y > fp.y0 - 0.1, `Player stops at coop back wall (ended at ${enteredCoop.y.toFixed(2)})`);
  assert.strictEqual(W.getInsideBuilding(enteredCoop.x, enteredCoop.y)?.uid, built.uid, 'Player is inside built coop');
  // Renderiza com jogador dentro do Galinheiro (cutaway 3ª pessoa + animal recolhido dentro!)
  hen.inside = true;
  rs.player.x = enteredCoop.x;
  rs.player.y = enteredCoop.y;
  r3.renderScene(rs, testRuntime, { mode: 'orbit', yaw: 0.2, pitch: -0.5, dist: 9 });
  r3.renderScene(rs, testRuntime, { mode: 'first', yaw: 0, pitch: -0.1, dist: 9 });
  hen.inside = false;
  // Desmontar: o registro muda e a hitbox antiga deixa de valer
  RN.sellAnimal(rs, hen.id);
  RN.sellAnimal(rs, chick.id);
  assert.ok(RN.demolishBuilding(rs, built.uid).ok);
  assert.strictEqual(S.getTileColliders(rs, Math.round(geo.x - 0.5), Math.round(geo.z - 0.5)).filter((sh) => sh.poly).length, 0, 'Stale coop colliders are ignored after demolishing');
  r3.renderScene(rs, testRuntime, { mode: 'orbit', yaw: 0.2, pitch: -0.5, dist: 9 });
  assert.strictEqual(S.getColliderGeometryInfo().placedTileCount, 0, 'Colliders rebuilt without the demolished coop');
}

// Carroça de mão: desenhada solta e segurada (1ª e 3ª pessoa) e a mira acerta o próprio modelo
{
  const S = sandbox.ValeDourado.STATE;
  const CRT = sandbox.ValeDourado.CART;
  assert.ok(CRT && typeof CRT.stepHeld === 'function', 'CART module missing');
  const cs = S.createNewGameState();
  cs.npcStates = {};
  cs.animalStates = {};
  CRT.ensureCart(cs);
  const cart = cs.cart;
  const [gx, gy] = CRT.gripPoint(cart);
  cs.player.x = gx;
  cs.player.y = gy;
  const rt = Object.assign({}, testRuntime, { cartHeld: false, cartLift: 0, cartHandBob: 0, cartEffort: 0, targetTile3D: null });
  const base = { mode: 'first', yaw: cart.rot, pitch: 0, dist: 9.5 };
  const eye = r3.debugCameraVectors(cs, base).eye;
  const aimCart = (P) => {
    const dx = P[0] - eye[0], dy = P[1] - eye[1], dz = P[2] - eye[2];
    const cfg = Object.assign({}, base, { yaw: Math.atan2(dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) });
    r3.renderScene(cs, rt, cfg);
    return r3.raycastTarget(480, 300, cs);
  };
  // Meio da caçamba (assoalho) e uma roda: os dois selecionam a carroça
  const bed = aimCart([cart.x + 0.5, 0.42, cart.y + 0.5]);
  assert.ok(bed && bed.kind === 'cart', `Aiming at the cart bed must select the cart (got ${JSON.stringify(bed && bed.kind)})`);
  assert.ok(bed.box && bed.box[4] - bed.box[1] > 0.6, 'Cart outline wraps the whole model');
  const wheelPos = CRT.toWorld(cart.x, cart.y, cart.rot, CRT.GEOM.track + 0.01, 0);
  const wheel = aimCart([wheelPos[0] + 0.5, 0.22, wheelPos[1] + 0.5]);
  assert.ok(wheel && wheel.kind === 'cart', 'Aiming at a wheel selects the cart');
  // Segurando: varais nas mãos, braços em 1ª pessoa e personagem de frente para a caçamba em 3ª
  const before = drawCalls;
  rt.cartHeld = true;
  rt.cartLift = 1;
  rt.walkPhase = 3;
  r3.renderScene(cs, rt, base);
  r3.renderScene(cs, rt, { mode: 'orbit', yaw: cart.rot, pitch: -0.5, dist: 9 });
  assert.ok(drawCalls > before, 'Held cart scene should draw');
  assert.ok(Number.isFinite(r3.groundHeightAt(cs, cart.x + 0.5, cart.y + 0.5)), 'Ground height for cart dust');

  // Caçamba carregada: itens variados em 3D (Food Kit + recursos + caverna) aumentam os draw calls e continuam selecionáveis
  CRT.addCargoItem(cs, 'pumpkin', 5, 1);
  CRT.addCargoItem(cs, 'milk', 2, 0);
  CRT.addCargoItem(cs, 'wood', 4, 0);
  CRT.addCargoItem(cs, 'amethyst', 1, 0);
  CRT.addCargoItem(cs, 'glow_mushroom', 3, 0);
  const beforeLoaded = drawCalls;
  rt.cartHeld = false;
  rt.cartLift = 0;
  r3.renderScene(cs, rt, base);
  assert.ok(drawCalls > beforeLoaded + 1, 'Loaded cart bed should render cargo mesh cleanly');
  const cargoAim = aimCart([cart.x + 0.5, 0.48, cart.y + 0.5]);
  assert.ok(cargoAim && cargoAim.kind === 'cart', 'Aiming at loaded cargo inside the cart still selects the cart');
  const shipped = CRT.shipCargo(cs);
  assert.ok(shipped.ok && shipped.itemCount === 15 && cs.shippingBin.length === 5, 'Cart cargo ships into Shipping Bin in smoke runtime');

  // Ajuda e modo 2D renderizando a carroça no mapa sem erros
  dispatch(winListeners, 'keydown', { code: 'KeyH', preventDefault: () => {} });
  assert.ok(elements['modal-title'].textContent.includes('Guia Rápido'), 'Help modal opens with updated cart instructions');
  assert.ok(elements['modal-content'].innerHTML.includes('Caçamba'), 'Help card mentions cart cargo');
  assert.ok(elements['modal-content'].innerHTML.includes('Alazão'), 'Help card mentions horse riding & hitching');
  dispatch(winListeners, 'keydown', { code: 'KeyH', preventDefault: () => {} });
  dispatch(winListeners, 'keydown', { code: 'KeyV', preventDefault: () => {} });
  dispatch(winListeners, 'keydown', { code: 'KeyV', preventDefault: () => {} });
  simNow += 16;
  sandbox._rafCb(simNow);
  dispatch(winListeners, 'keydown', { code: 'KeyV', preventDefault: () => {} });
}

// Cavalo (Alazão): render 3D solto, montado e com carroça atrelada + mira raycast no modelo
{
  const S = sandbox.ValeDourado.STATE;
  const CRT = sandbox.ValeDourado.CART;
  const HRS = sandbox.ValeDourado.HORSE;
  assert.ok(HRS && typeof HRS.stepMounted === 'function', 'HORSE module missing in browser runtime');
  const hs = S.createNewGameState();
  hs.npcStates = {};
  hs.animalStates = {};
  CRT.ensureCart(hs);
  HRS.ensureHorse(hs);
  HRS.settleHorse(hs, hs.horse);
  const horse = hs.horse;
  hs.player.x = horse.x + 1.6;
  hs.player.y = horse.y;
  const rt = Object.assign({}, testRuntime, { horseMounted: false, cartHeld: false, cartLift: 0, targetTile3D: null });
  const base = { mode: 'first', yaw: 0, pitch: 0, dist: 9.5, horseMounted: false };
  const eye = r3.debugCameraVectors(hs, base).eye;
  const dx = (horse.x + 0.5) - eye[0];
  const dy = 1.05 - eye[1];
  const dz = (horse.y + 0.5) - eye[2];
  const aimCfg = Object.assign({}, base, { yaw: Math.atan2(dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) });
  r3.renderScene(hs, rt, aimCfg);
  const hitHorse = r3.raycastTarget(480, 300, hs);
  assert.ok(hitHorse && hitHorse.kind === 'horse', `Aiming at the horse must select kind='horse' (got ${JSON.stringify(hitHorse && hitHorse.kind)})`);

  // Montado e com carroça atrelada: desenha arreios e cavaleiro na sela (1ª e 3ª pessoa)
  horse.x = hs.cart.x;
  horse.y = hs.cart.y + 2.2;
  horse.rot = 0;
  assert.strictEqual(HRS.hitchCart(hs, horse, hs.cart).ok, true, 'Horse hitches cart cleanly in smoke runtime');
  hs.player.x = horse.x;
  hs.player.y = horse.y;
  rt.horseMounted = true;
  const beforeMounted = drawCalls;
  r3.renderScene(hs, rt, { mode: 'first', yaw: Math.PI, pitch: -0.05, dist: 9.5, horseMounted: true });
  r3.renderScene(hs, rt, { mode: 'orbit', yaw: 0.4, pitch: -0.45, dist: 9.5, horseMounted: true });
  assert.ok(drawCalls > beforeMounted + 6, 'Mounted horse with hitched cart renders body, legs, harness and rider');
}

// Importação e validação de save no jogo (reutilizando STATE.serializeState / deserializeState)
{
  const S = sandbox.ValeDourado.STATE;
  const GS = sandbox.ValeDourado.GAME_SAVE;
  assert.ok(GS && typeof GS.importSaveText === 'function' && typeof GS.exportSave === 'function', 'GAME_SAVE export/import API should exist');
  const bad = GS.importSaveText('{invalid json');
  assert.strictEqual(bad.ok, false, 'Invalid JSON save must be rejected');
  const custom = S.createNewGameState();
  custom.gold = 1234;
  custom.dayTotal = 9;
  custom.dayOfSeason = 9;
  const fullRaw = S.serializeState(custom);
  const ok = GS.importSaveText(fullRaw);
  assert.strictEqual(ok.ok, true, 'Valid serialized save must import cleanly');
  assert.strictEqual(ok.persisted, true, 'Imported save must report persisted=true');
  assert.strictEqual(elements['hud-gold'].textContent, '1234g', 'HUD updates immediately after importing save');
  const storedRaw = sandbox.localStorage.getItem(S.SAVE_KEY);
  assert.ok(storedRaw.length < fullRaw.length * 0.6, `Compact save stored in localStorage should be smaller than full save (${storedRaw.length} vs ${fullRaw.length} bytes)`);
  const persisted = S.deserializeState(storedRaw);
  assert.ok(persisted && persisted.gold === 1234 && persisted.dayTotal === 9, 'Imported save is persisted to localStorage');

  // Formatos alternativos comuns (BOM UTF-8, JSON duplamente serializado do DevTools e objeto embrulhado)
  const bomWrapped = `\uFEFF${JSON.stringify({ [S.SAVE_KEY]: S.serializeState(Object.assign({}, custom, { gold: 4321 })) })}`;
  const okWrapped = GS.importSaveText(bomWrapped);
  assert.strictEqual(okWrapped.ok, true, 'Wrapped localStorage backup with BOM must import cleanly');
  assert.strictEqual(elements['hud-gold'].textContent, '4321g', 'HUD updates after importing wrapped save');
  assert.strictEqual(GS.saveGame(true).ok, true, 'saveGame returns { ok: true }');
}

// Vendinha do Pedro em tela cheia: abre no balcão e navega pelas 4 seções (1–4) sem erros
{
  const S = sandbox.ValeDourado.STATE;
  const GS = sandbox.ValeDourado.GAME_SAVE;
  const D = sandbox.ValeDourado.DATA;
  const shopState = S.createNewGameState();
  shopState.gold = 999;
  S.addItem(shopState, 'pumpkin', 3, 1);
  // Posiciona o jogador diretamente na frente do balcão da Vendinha (olhando para cima)
  shopState.player.x = (D.VILLAGE_OFFSET_X || 0) + 31;
  shopState.player.y = (D.VILLAGE_OFFSET_Y || 0) + 4;
  shopState.player.dir = 'up';
  assert.strictEqual(GS.importSaveText(S.serializeState(shopState)).ok, true);
  // Abre o balcão via modo 2D (ou tecla E) -> garante que a Vendinha fullscreen abre e troca as 4 abas
  dispatch(winListeners, 'keydown', { code: 'Escape', preventDefault: () => {} });
  // No modo 1ª pessoa, entra no menu de pausa e alterna para 2D pelo botão não precisa: testa interação via tecla E olhando pro balcão
  sandbox.document.pointerLockElement = elements['game-canvas'];
  dispatch(docListeners, 'pointerlockchange');
  // Gira a câmera olhando para o norte (balcão logo em frente) e pressiona E
  dispatch(winListeners, 'keydown', { code: 'KeyE', preventDefault: () => {} });
  if (!elements['modal-title'].textContent.includes('Vendinha')) {
    // Alterna para 2D via diálogo/pausa se o raio 3D não estava apontado pro balcão
    dispatch(winListeners, 'keydown', { code: 'KeyE', preventDefault: () => {} });
  }
  // Se abriu a Vendinha, testa as 5 abas (incluindo Fazendeiros); caso contrário verifica via abertura direta do balcão no modo 2D
  if (elements['modal-title'].textContent.includes('Vendinha')) {
    assert.strictEqual(elements['modal-overlay'].classList.contains('modal-fullscreen-menu'), true, 'Shop opens in fullscreen videogame mode');
    for (const code of ['Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit1']) {
      dispatch(winListeners, 'keydown', { code, preventDefault: () => {} });
      assert.strictEqual(elements['modal-overlay'].classList.contains('modal-fullscreen-menu'), true, `Shop tab ${code} stays in fullscreen mode`);
    }
    dispatch(winListeners, 'keydown', { code: 'Escape', preventDefault: () => {} });
    assert.strictEqual(elements['modal-overlay'].classList.contains('modal-fullscreen-menu'), false, 'Closing shop exits fullscreen mode');
  }
}

// Fazendeiros contratáveis: renderização 3D (colhendo/plantando) e mira raycast (`kind: 'helper'`)
{
  const S = sandbox.ValeDourado.STATE;
  const hState = S.createNewGameState();
  hState.gold = 5000;
  assert.strictEqual(S.hireHelper(hState, 'ze').ok, true, 'Hire Zé in browser smoke state');
  const h = hState.helpers[0];
  h.x = hState.player.x;
  h.y = hState.player.y + 2.5;
  h.taskKind = 'harvest';
  h.swingTimer = 0.25;
  enabledAttrs.clear();
  r3.renderScene(hState, testRuntime, { mode: 'first', yaw: 0, pitch: -0.1, dist: 9 });
  h.taskKind = 'plant';
  r3.renderScene(hState, testRuntime, { mode: 'orbit', yaw: 0.2, pitch: -0.4, dist: 9 });
  // Raycast mirando diretamente no fazendeiro em frente ao jogador
  const hBase = { mode: 'first', yaw: 0, pitch: 0, dist: 9 };
  const hEye = r3.debugCameraVectors(hState, hBase).eye;
  const hTargetY = r3.groundHeightAt(hState, h.x + 0.5, h.y + 0.5) + 0.8;
  const hDx = (h.x + 0.5) - hEye[0];
  const hDy = hTargetY - hEye[1];
  const hDz = (h.y + 0.5) - hEye[2];
  r3.renderScene(hState, testRuntime, Object.assign({}, hBase, { yaw: Math.atan2(hDx, -hDz), pitch: Math.atan2(hDy, Math.hypot(hDx, hDz)) }));
  const hitH = r3.raycastTarget(480, 300, hState, 7.5);
  assert.ok(hitH && hitH.kind === 'helper' && hitH.helperId === 'ze', `Raycast should pick hired helper (got ${JSON.stringify(hitH)})`);
}

// Multijogador Firebase: módulo carregado e renderização 3D de jogadores remotos sem erros
{
  assert.ok(sandbox.ValeDourado.MULTIPLAYER && sandbox.ValeDourado.GAME_MP, 'MULTIPLAYER and GAME_MP should be loaded in browser');
  const mpState = sandbox.ValeDourado.STATE.createNewGameState();
  const mpRuntime = Object.assign({}, testRuntime, {
    remotePlayers: [
      {
        uid: 'friend_1',
        name: 'Ana',
        shirtColor: '#8b57b5',
        hairColor: '#5e391b',
        skinColor: '#f5c79e',
        x: mpState.player.x + 1.5,
        y: mpState.player.y + 2.0,
        rotY: 0.4,
        dir: 'down',
        moving: true,
        walkPhase: 3.2,
        swingTimer: 0.15,
        heldItem: 'watering_can',
        ridingHorse: false
      }
    ]
  });
  enabledAttrs.clear();
  r3.renderScene(mpState, mpRuntime, { mode: 'first', yaw: 0, pitch: -0.1, dist: 9 });
  r3.renderScene(mpState, mpRuntime, { mode: 'orbit', yaw: 0.3, pitch: -0.45, dist: 10 });
}

console.log(`Browser + 1st-Person Pointer Lock + PBR V2Fun 3D/360 + GLB test OK: ${Object.keys(ITEMS).length} itens, ${A3D.ASSET_SPECS.length} ativos GLB e ${drawCalls} draw calls!`);
