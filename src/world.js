(function (root) {
  'use strict';

  const DATA = typeof module !== 'undefined' && module.exports
    ? require('./data')
    : root.ValeDourado.DATA;

  const {
    MAP_WIDTH,
    MAP_HEIGHT,
    LEGACY_MAP_WIDTH,
    LEGACY_MAP_HEIGHT,
    VILLAGE_OFFSET_X: VX,
    VILLAGE_OFFSET_Y: VY,
    TILES,
    SOLID_TILES
  } = DATA;

  // Casa da fazenda (coordenadas locais do vale original) e seus móveis
  const HOUSE = { x0: 2, x1: 9, y0: 0, y1: 7, doorX: 7, doorY: 7 };
  const HOUSE_FURNITURE = [
    [3, 1, TILES.BED], [4, 1, TILES.BED],
    [6, 1, TILES.BOOKSHELF], [7, 1, TILES.FIREPLACE], [8, 1, TILES.WARDROBE],
    [3, 3, TILES.DESK], [8, 3, TILES.STORAGE],
    [5, 4, TILES.TABLE],
    [3, 5, TILES.STOVE], [3, 6, TILES.KITCHEN]
  ];

  function isInsideHouse(x, y) {
    const lx = Math.round(x) - VX;
    const ly = Math.round(y) - VY;
    return lx > HOUSE.x0 && lx < HOUSE.x1 && ly > HOUSE.y0 && ly < HOUSE.y1;
  }

  // Construções rurais do pacote Farm Buildings (Quaternius) integradas ao vale
  const FARM_BUILDINGS = [
    {
      id: 'silo_house',
      model: 'Silo_House',
      name: 'Silo & Paiol',
      kind: 'silo',
      x: 18.0,
      z: 27.0,
      scale: 0.58,
      rotY: 0,
      footprint: { x0: 16, y0: 26, x1: 19, y1: 27 },
      wallTop: 5.1,
      ridge: 5.3,
      halfDepth: 1.1,
      interactY: 2.2,
      desc: 'Armazena grãos, milho e forragem colhidos no vale.'
    },
    {
      id: 'pasture_well',
      model: 'Well',
      name: 'Poço do Pasto',
      kind: 'well',
      x: 26.5,
      z: 32.5,
      scale: 0.86,
      rotY: 0,
      footprint: { x0: 26, y0: 32, x1: 26, y1: 32 },
      wallTop: 1.3,
      ridge: 1.9,
      halfDepth: 0.7,
      interactY: 1.4,
      desc: 'Água fresca no pasto para encher seu regador.'
    },
    {
      id: 'open_barn',
      model: 'OpenBarn',
      name: 'Galpão Aberto',
      kind: 'open_barn',
      x: 22.0,
      z: 40.0,
      scale: 0.66,
      rotY: 0,
      footprint: { x0: 20, y0: 38, x1: 23, y1: 41 },
      wallTop: 2.1,
      ridge: 3.1,
      halfDepth: 1.9,
      interactY: 2.0,
      desc: 'Cobertura ventilada para ferramentas, carroças e descanso do gado.'
    },
    {
      id: 'water_tower',
      model: 'WaterTower',
      name: "Caixa d'Água Rural",
      kind: 'water_tower',
      x: 27.0,
      z: 39.0,
      scale: 0.68,
      rotY: 0,
      footprint: { x0: 26, y0: 38, x1: 27, y1: 39 },
      wallTop: 5.5,
      ridge: 5.8,
      halfDepth: 0.9,
      interactY: 2.0,
      desc: 'Reservatório elevado que abastece os pastos da fazenda.'
    },
    {
      id: 'farm_windmill',
      model: 'Windmill',
      name: 'Catavento da Fazenda',
      kind: 'windmill',
      x: 27.0,
      z: 42.5,
      scale: 0.62,
      rotY: 0,
      spinSpeed: 1.65,
      footprint: { x0: 26, y0: 42, x1: 27, y1: 42 },
      wallTop: 6.0,
      ridge: 6.2,
      halfDepth: 0.8,
      interactY: 2.2,
      desc: 'Catavento movido pela brisa para bombear água da fazenda.'
    },
    {
      id: 'tower_windmill',
      model: 'TowerWindmill',
      name: 'Moinho de Vento da Vila',
      kind: 'windmill',
      x: 65.0,
      z: 26.5,
      scale: 0.64,
      rotY: 0,
      spinSpeed: 0.72,
      footprint: { x0: 63, y0: 25, x1: 66, y1: 27 },
      wallTop: 5.5,
      ridge: 5.7,
      halfDepth: 1.6,
      interactY: 2.4,
      desc: 'Moinho de pedra da vila que gira ao vento e mói grãos do vale.'
    },
    {
      id: 'village_silo',
      model: 'Silo',
      name: 'Silo da Vila',
      kind: 'silo',
      x: 68.0,
      z: 26.0,
      scale: 0.56,
      rotY: 0,
      footprint: { x0: 67, y0: 25, x1: 68, y1: 26 },
      wallTop: 5.0,
      ridge: 5.2,
      halfDepth: 1.0,
      interactY: 2.2,
      desc: 'Silo comunitário ao lado do moinho para estocar farinha e sementes.'
    },
    {
      id: 'small_barn',
      model: 'SmallBarn',
      name: 'Estábulo da Vila',
      kind: 'barn',
      x: 66.0,
      z: 38.0,
      scale: 0.68,
      rotY: 0,
      footprint: { x0: 64, y0: 36, x1: 67, y1: 39 },
      wallTop: 2.1,
      ridge: 3.4,
      halfDepth: 2.0,
      interactY: 2.0,
      desc: 'Pequeno celeiro de apoio ao armazém e viajantes do vale.'
    }
  ];

  const FARM_FENCES = [
    { id: 'pf_w1', model: 'Fence',  x: 16.5, z: 30.5, scale: 0.508, rotY: Math.PI / 2, footprint: { x0: 16, y0: 29, x1: 16, y1: 31 } },
    { id: 'pf_w2', model: 'Fence2', x: 16.5, z: 39.5, scale: 0.508, rotY: Math.PI / 2, footprint: { x0: 16, y0: 38, x1: 16, y1: 40 } },
    { id: 'pf_n1', model: 'Fence',  x: 18.5, z: 22.5, scale: 0.508, rotY: 0, footprint: { x0: 17, y0: 22, x1: 19, y1: 22 } },
    { id: 'pf_n2', model: 'Fence2', x: 21.5, z: 22.5, scale: 0.508, rotY: 0, footprint: { x0: 20, y0: 22, x1: 22, y1: 22 } },
    { id: 'pf_n3', model: 'Fence',  x: 24.5, z: 22.5, scale: 0.508, rotY: 0, footprint: { x0: 23, y0: 22, x1: 25, y1: 22 } },
    { id: 'pf_s1', model: 'Fence',  x: 18.5, z: 42.5, scale: 0.508, rotY: 0, footprint: { x0: 17, y0: 42, x1: 19, y1: 42 } },
    { id: 'pf_s2', model: 'Fence2', x: 21.5, z: 42.5, scale: 0.508, rotY: 0, footprint: { x0: 20, y0: 42, x1: 22, y1: 42 } },
    { id: 'pf_c1', model: 'Fence',  x: 40.5, z: 23.5, scale: 0.508, rotY: 0, footprint: { x0: 39, y0: 23, x1: 41, y1: 23 } },
    { id: 'pf_c2', model: 'Fence2', x: 42.5, z: 25.5, scale: 0.508, rotY: Math.PI / 2, footprint: { x0: 42, y0: 24, x1: 42, y1: 26 } }
  ];

  let structureTileMap = null;
  function getStructureTileMap() {
    if (structureTileMap) return structureTileMap;
    structureTileMap = new Map();
    for (const b of FARM_BUILDINGS) {
      const fp = b.footprint;
      for (let y = fp.y0; y <= fp.y1; y++) {
        for (let x = fp.x0; x <= fp.x1; x++) {
          structureTileMap.set(tileKey(x, y), { kind: 'building', building: b });
        }
      }
    }
    for (const f of FARM_FENCES) {
      const fp = f.footprint;
      for (let y = fp.y0; y <= fp.y1; y++) {
        for (let x = fp.x0; x <= fp.x1; x++) {
          const k = tileKey(x, y);
          if (!structureTileMap.has(k)) structureTileMap.set(k, { kind: 'fence', fence: f });
        }
      }
    }
    return structureTileMap;
  }

  // -------------------- CONSTRUÇÕES DO JOGADOR (Galinheiro, Estábulo, Celeiro Grande) --------------------
  // Ficam em state.ranch.buildings; aqui vira um registro global no mesmo formato de FARM_BUILDINGS, para
  // desenho, colisão, mira e 2D tratarem tudo igual. syncPlacedBuildings é barato (só refaz quando muda).
  const RANCH_BUILDINGS = DATA.RANCH_BUILDINGS || {};
  let placedBuildings = [];
  let placedTileMap = new Map();
  let placedVersion = 0;
  let placedSyncArr = null;
  let placedSyncRev = -1;

  // Porta para o sul = 0; oeste = PI/2; norte = PI; leste = 3PI/2 (mesmo giro do appendFarmModelPart)
  const DOOR_FACING = {
    S: { rotY: 0, fx: 0, fy: 1 },
    W: { rotY: Math.PI / 2, fx: -1, fy: 0 },
    N: { rotY: Math.PI, fx: 0, fy: -1 },
    E: { rotY: Math.PI * 1.5, fx: 1, fy: 0 }
  };

  // Retângulo de tiles a partir do tile mirado: a fileira da porta fica no tile mirado e a construção
  // cresce para longe de quem está construindo (porta virada para o jogador)
  function computeBuildingFootprint(type, tx, ty, facing) {
    const def = RANCH_BUILDINGS[type];
    const f = DOOR_FACING[facing];
    if (!def || !f) return null;
    const [W, D] = def.size;
    const half = Math.floor((W - 1) / 2);
    let x0, y0, x1, y1;
    if (facing === 'S') { y1 = ty; y0 = ty - (D - 1); x0 = tx - half; x1 = x0 + W - 1; }
    else if (facing === 'N') { y0 = ty; y1 = ty + D - 1; x0 = tx - half; x1 = x0 + W - 1; }
    else if (facing === 'E') { x1 = tx; x0 = tx - (D - 1); y0 = ty - half; y1 = y0 + W - 1; }
    else { x0 = tx; x1 = tx + D - 1; y0 = ty - half; y1 = y0 + W - 1; }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; // centro em coordenadas do jogador
    const depthHalf = (f.fx !== 0 ? (x1 - x0 + 1) : (y1 - y0 + 1)) / 2;
    // Tile logo à frente da porta (por onde os animais entram e saem)
    const doorX = Math.round(cx + f.fx * (depthHalf + 0.5));
    const doorY = Math.round(cy + f.fy * (depthHalf + 0.5));
    return {
      footprint: { x0, y0, x1, y1 },
      x: cx + 0.5,
      z: cy + 0.5,
      rotY: f.rotY,
      facing,
      door: { x: doorX, y: doorY }
    };
  }

  function makePlacedBuilding(entry) {
    const def = RANCH_BUILDINGS[entry.type];
    if (!def) return null;
    const geo = computeBuildingFootprint(entry.type, entry.tx, entry.ty, entry.facing);
    if (!geo) return null;
    return {
      id: entry.uid,
      uid: entry.uid,
      placed: true,
      ranchType: def.id,
      model: def.model,
      name: def.name,
      kind: def.kind,
      x: geo.x,
      z: geo.z,
      scale: def.scale,
      rotY: geo.rotY,
      facing: geo.facing,
      footprint: geo.footprint,
      door: geo.door,
      wallTop: def.wallTop,
      ridge: def.ridge,
      halfDepth: def.halfDepth,
      interactY: def.interactY,
      desc: def.desc
    };
  }

  function syncPlacedBuildings(state) {
    const ranch = state && state.ranch;
    const arr = ranch && Array.isArray(ranch.buildings) ? ranch.buildings : null;
    const rev = ranch ? (ranch.rev || 0) : 0;
    if (arr === placedSyncArr && rev === placedSyncRev) return false;
    placedSyncArr = arr;
    placedSyncRev = rev;
    placedBuildings = [];
    placedTileMap = new Map();
    for (const entry of arr || []) {
      const b = makePlacedBuilding(entry);
      if (!b) continue;
      placedBuildings.push(b);
      const fp = b.footprint;
      for (let y = fp.y0; y <= fp.y1; y++) {
        for (let x = fp.x0; x <= fp.x1; x++) placedTileMap.set(tileKey(x, y), b);
      }
    }
    placedVersion++;
    return true;
  }

  function getPlacedBuildings() {
    return placedBuildings;
  }

  function getPlacedVersion() {
    return placedVersion;
  }

  // Construções fixas do vale + as do jogador
  function getFarmBuildings() {
    return placedBuildings.length ? FARM_BUILDINGS.concat(placedBuildings) : FARM_BUILDINGS;
  }

  function getBuildingAtTile(tx, ty) {
    const k = tileKey(tx, ty);
    const placed = placedTileMap.get(k);
    if (placed) return placed;
    const entry = getStructureTileMap().get(k);
    return entry && entry.kind === 'building' ? entry.building : null;
  }

  function isStructureTile(tx, ty) {
    const k = tileKey(tx, ty);
    return placedTileMap.has(k) || getStructureTileMap().has(k);
  }

  // Só as estruturas fixas do mapa (geração do mundo nunca depende do save)
  function isStaticStructureTile(tx, ty) {
    return getStructureTileMap().has(tileKey(tx, ty));
  }

  // Clareiras do rancho: onde ficavam o Celeiro Grande e o Galinheiro antigos. Mundo novo nasce com
  // elas limpas (sem árvore/pedra/mato) para o jogador construir os seus abrigos no pasto cercado.
  const FARM_CLEARINGS = [
    { id: 'pasture_clearing', name: 'Clareira do Pasto', x0: 20, y0: 23, x1: 25, y1: 28 },
    { id: 'coop_clearing', name: 'Clareira do Galinheiro', x0: 39, y0: 24, x1: 41, y1: 26 }
  ];

  function isFarmClearing(tx, ty) {
    return FARM_CLEARINGS.some((c) => tx >= c.x0 && tx <= c.x1 && ty >= c.y0 && ty <= c.y1);
  }

  // Tiles que a geração do mundo deixa vazios
  function isGenerationReserved(tx, ty) {
    return isStaticStructureTile(tx, ty) || isFarmClearing(tx, ty);
  }

  function isStructureWellTile(tx, ty) {
    const b = getBuildingAtTile(tx, ty);
    return !!(b && b.kind === 'well');
  }

  // Trecho reto do Rio Cristalino dentro da vila clássica (ponte e píer originais continuam no lugar)
  const RIVER_X0 = VX + 21;
  const RIVER_X1 = VX + 23;

  // Regiões do mundo aberto (coordenadas absolutas)
  const REGIONS = {
    northForestMaxY: 20,
    southForestMinY: 51,
    quarryMinX: 71,
    meadowMaxX: 25,
    lake: { cx: 10, cy: 33, rx: 4.6, ry: 3.8 }
  };

  // -------------------- RIO CRISTALINO: nasce numa cachoeira e serpenteia pelo vale --------------------
  // Cachoeira no paredão de pedra do norte: a água cai da borda (lipZ) até o poço (baseZ)
  const WATERFALL = {
    x0: 19.0, x1: 21.6,          // largura da queda d'água
    lipZ: 2.9, baseZ: 3.75,      // borda do paredão (frente da 3ª linha de pedra) -> superfície do poço
    height: 4.4,                 // altura do topo do paredão
    pool: { cx: 20.3, cy: 5.6, rx: 3.3, ry: 2.4 }
  };
  // Profundidade do paredão (linhas de pedra a partir da borda norte) por coluna
  function cliffDepthAt(x) {
    if (x >= 16 && x <= 25) return 2;
    if (x >= 13 && x <= 28) return 1;
    return -1;
  }
  // Centro do leito (pontos de controle de uma curva suave). Norte: do poço até a entrada da vila.
  const RIVER_NORTH = [
    [20.5, 6.6], [22.6, 9.9], [27.2, 12.3], [32.6, 11.0], [37.6, 8.3],
    [42.6, 9.2], [46.7, 13.2], [49.1, 17.6], [49.5, 22.0]
  ];
  // Sul: da saída da vila até a borda sul do vale (um grande "S" pelo Bosque Sul)
  const RIVER_SOUTH = [
    [49.5, 50.0], [49.1, 53.0], [45.6, 56.1], [40.6, 58.9], [39.8, 62.7],
    [43.9, 66.1], [50.1, 68.1], [55.1, 70.2], [56.6, 72.8]
  ];

  function catmullRom(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
  }

  function sampleSpline(points, perSeg = 14) {
    const out = [];
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[Math.max(0, i - 1)];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[Math.min(points.length - 1, i + 2)];
      for (let k = 0; k < perSeg; k++) out.push(catmullRom(p0, p1, p2, p3, k / perSeg));
    }
    out.push(points[points.length - 1]);
    return out;
  }

  // Rasteriza o rio inteiro (tiles de água + direção da correnteza), uma vez só
  let riverCache = null;
  const riverHalfWidth = (sAlong, phase) => 1.38 + 0.28 * Math.sin(sAlong * 0.37 + phase) + 0.12 * Math.sin(sAlong * 1.13 + phase * 2.0);
  function getRiver() {
    if (riverCache) return riverCache;
    const water = new Set();
    const flow = new Map();
    const curves = [];
    const addCurve = (points, phase) => {
      const pts = sampleSpline(points);
      const segs = [];
      let sAcc = 0;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 1e-6) continue;
        segs.push({ a, b, len, s0: sAcc });
        sAcc += len;
        minX = Math.min(minX, a[0], b[0]); maxX = Math.max(maxX, a[0], b[0]);
        minY = Math.min(minY, a[1], b[1]); maxY = Math.max(maxY, a[1], b[1]);
      }
      curves.push({ segs, phase, minX: minX - 3, maxX: maxX + 3, minY: minY - 3, maxY: maxY + 3 });
      for (let y = Math.floor(minY - 3); y <= Math.ceil(maxY + 3); y++) {
        for (let x = Math.floor(minX - 3); x <= Math.ceil(maxX + 3); x++) {
          if (!inBounds(x, y) || isInLegacyValley(x, y)) continue; // dentro da vila vale o trecho reto clássico
          const cx = x + 0.5;
          const cz = y + 0.5;
          let best = Infinity;
          let bestSeg = null;
          let bestT = 0;
          for (const sg of segs) {
            const dx = sg.b[0] - sg.a[0];
            const dz = sg.b[1] - sg.a[1];
            let t = ((cx - sg.a[0]) * dx + (cz - sg.a[1]) * dz) / (sg.len * sg.len);
            t = Math.max(0, Math.min(1, t));
            const d = Math.hypot(cx - (sg.a[0] + dx * t), cz - (sg.a[1] + dz * t));
            if (d < best) { best = d; bestSeg = sg; bestT = t; }
          }
          if (!bestSeg) continue;
          // Largura do leito varia suavemente ao longo do curso (margens orgânicas)
          const sAlong = bestSeg.s0 + bestSeg.len * bestT;
          const halfW = riverHalfWidth(sAlong, phase);
          if (best <= halfW) {
            const k = tileKey(x, y);
            water.add(k);
            flow.set(k, [((bestSeg.b[0] - bestSeg.a[0]) / bestSeg.len) * 0.55, ((bestSeg.b[1] - bestSeg.a[1]) / bestSeg.len) * 0.55]);
          }
        }
      }
    };
    addCurve(RIVER_NORTH, 1.3);
    addCurve(RIVER_SOUTH, 4.1);
    // Trecho reto da vila (layout clássico)
    for (let y = VY; y < VY + LEGACY_MAP_HEIGHT; y++) {
      for (let x = RIVER_X0; x <= RIVER_X1; x++) {
        water.add(tileKey(x, y));
        flow.set(tileKey(x, y), [0, 0.55]);
      }
    }
    // Poço da cachoeira: a água se espalha a partir do ponto onde a queda bate
    const pool = WATERFALL.pool;
    const hitX = (WATERFALL.x0 + WATERFALL.x1) / 2;
    for (let y = 0; y < MAP_HEIGHT; y++) {
      for (let x = 0; x < MAP_WIDTH; x++) {
        if (!isInEllipse(x, y, pool)) continue;
        const k = tileKey(x, y);
        water.add(k);
        if (!flow.has(k)) {
          const dx = x + 0.5 - hitX;
          const dz = y + 0.5 - WATERFALL.baseZ;
          const l = Math.hypot(dx, dz) || 1;
          flow.set(k, [(dx / l) * 0.22, (dz / l) * 0.22]);
        }
      }
    }
    // Máscara dos tiles perto de água "analítica" (rio, poço, lago): só ali vale calcular a distância contínua
    const nearMask = new Uint8Array(MAP_WIDTH * MAP_HEIGHT);
    const lake = REGIONS.lake;
    for (let y = 0; y < MAP_HEIGHT; y++) {
      for (let x = 0; x < MAP_WIDTH; x++) {
        if (!water.has(tileKey(x, y)) && !isInEllipse(x, y, lake)) continue;
        for (let dy = -3; dy <= 3; dy++) {
          for (let dx = -3; dx <= 3; dx++) {
            const nx = x + dx, ny = y + dy;
            if (inBounds(nx, ny)) nearMask[ny * MAP_WIDTH + nx] = 1;
          }
        }
      }
    }
    riverCache = { water, flow, curves, nearMask };
    return riverCache;
  }

  // Distância com sinal até a margem (negativa dentro d'água) do rio, poço e lago — curvas suaves, sem "escadinha" de blocos.
  // É estática: pré-calculada uma vez numa grade de 1/4 de bloco (só perto dessas águas) e consultada por interpolação.
  // Retorna null longe dessas águas (aí vale o relevo por bloco, ex.: lagoa da fazenda).
  const SDF_RES = 4;
  const SDF_W = MAP_WIDTH * SDF_RES + 1;
  const SDF_H = MAP_HEIGHT * SDF_RES + 1;
  const POOL_ELLIPSE = WATERFALL.pool;
  function ellipseSdf(x, z, e) {
    const k = Math.hypot((x - e.cx) / e.rx, (z - e.cy) / e.ry);
    return (k - 1) * Math.min(e.rx, e.ry);
  }
  // Distância exata (usada só para montar a grade)
  function exactWaterSdf(x, z, curves) {
    let d = Infinity;
    for (const c of curves) {
      if (x < c.minX || x > c.maxX || z < c.minY || z > c.maxY) continue;
      let best = Infinity;
      let bestS = 0;
      for (const sg of c.segs) {
        const dx = sg.b[0] - sg.a[0];
        const dz = sg.b[1] - sg.a[1];
        let t = ((x - sg.a[0]) * dx + (z - sg.a[1]) * dz) / (sg.len * sg.len);
        t = Math.max(0, Math.min(1, t));
        const dist = Math.hypot(x - (sg.a[0] + dx * t), z - (sg.a[1] + dz * t));
        if (dist < best) { best = dist; bestS = sg.s0 + sg.len * t; }
      }
      d = Math.min(d, best - riverHalfWidth(bestS, c.phase));
    }
    // Trecho reto da vila (tiles RIVER_X0..RIVER_X1 = faixa [RIVER_X0, RIVER_X1 + 1])
    if (z >= VY && z <= VY + LEGACY_MAP_HEIGHT) d = Math.min(d, Math.max(RIVER_X0 - x, x - (RIVER_X1 + 1)));
    d = Math.min(d, ellipseSdf(x, z, POOL_ELLIPSE));
    d = Math.min(d, ellipseSdf(x, z, REGIONS.lake));
    return d;
  }
  let sdfGrid = null;
  function getSdfGrid() {
    if (sdfGrid) return sdfGrid;
    const R = getRiver();
    sdfGrid = new Float32Array(SDF_W * SDF_H).fill(NaN);
    for (let ty = 0; ty < MAP_HEIGHT; ty++) {
      for (let tx = 0; tx < MAP_WIDTH; tx++) {
        if (!R.nearMask[ty * MAP_WIDTH + tx]) continue;
        for (let j = 0; j <= SDF_RES; j++) {
          for (let i = 0; i <= SDF_RES; i++) {
            const gi = tx * SDF_RES + i;
            const gj = ty * SDF_RES + j;
            const idx = gj * SDF_W + gi;
            if (!Number.isNaN(sdfGrid[idx])) continue;
            sdfGrid[idx] = exactWaterSdf(gi / SDF_RES, gj / SDF_RES, R.curves);
          }
        }
      }
    }
    return sdfGrid;
  }
  function getWaterSdf(x, z) {
    const R = getRiver();
    const tx = Math.floor(x), tz = Math.floor(z);
    if (tx < 0 || tz < 0 || tx >= MAP_WIDTH || tz >= MAP_HEIGHT || !R.nearMask[tz * MAP_WIDTH + tx]) return null;
    const g = getSdfGrid();
    const fx = x * SDF_RES, fz = z * SDF_RES;
    const i0 = Math.min(SDF_W - 2, Math.max(0, Math.floor(fx)));
    const j0 = Math.min(SDF_H - 2, Math.max(0, Math.floor(fz)));
    const u = fx - i0, v = fz - j0;
    const a = g[j0 * SDF_W + i0], b = g[j0 * SDF_W + i0 + 1];
    const c = g[(j0 + 1) * SDF_W + i0], d = g[(j0 + 1) * SDF_W + i0 + 1];
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  function isRiverTile(x, y) {
    return getRiver().water.has(tileKey(x, y));
  }

  // Direção/velocidade da correnteza (para a animação da água); null fora do rio
  function getRiverFlowAt(x, y) {
    return getRiver().flow.get(tileKey(x, y)) || null;
  }

  function isNearRiver(x, y, radius) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (isRiverTile(x + dx, y + dy)) return true;
      }
    }
    return false;
  }

  function isNearWaterfall(x, y) {
    const p = WATERFALL.pool;
    const dx = (x + 0.5 - p.cx) / (p.rx + 3.5);
    const dz = (y + 0.5 - (p.cy - 1.5)) / (p.ry + 3.5);
    return dx * dx + dz * dz <= 1;
  }

  function makeRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function tileKey(x, y) {
    return `${x},${y}`;
  }

  function inBounds(x, y) {
    return x >= 0 && y >= 0 && x < MAP_WIDTH && y < MAP_HEIGHT;
  }

  // Coordenadas locais do vale original (42x28) -> absolutas no mundo novo
  function toLocal(x, y) {
    return { lx: x - VX, ly: y - VY };
  }

  function isInLegacyValley(x, y) {
    const lx = x - VX;
    const ly = y - VY;
    return lx >= 0 && ly >= 0 && lx < LEGACY_MAP_WIDTH && ly < LEGACY_MAP_HEIGHT;
  }

  // Fazenda original + extensão a oeste (prado dos girassóis) para mais espaço de plantio
  function isFarmArea(x, y) {
    return x >= 16 && x <= VX + 19 && y >= VY + 2 && y <= VY + 26;
  }

  function isInEllipse(x, y, e) {
    const dx = (x + 0.5 - e.cx) / e.rx;
    const dy = (y + 0.5 - e.cy) / e.ry;
    return dx * dx + dy * dy <= 1;
  }

  function getLocationName(x, y) {
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    if (isNearWaterfall(fx, fy)) return 'Cachoeira do Vale';
    if (isNearRiver(fx, fy, 1)) return isInLegacyValley(fx, fy) ? 'Rio Cristalino & Ponte' : 'Rio Cristalino';
    if (fy <= REGIONS.northForestMaxY) return 'Floresta do Norte';
    if (fy >= REGIONS.southForestMinY) return 'Bosque Sul';
    if (fx >= REGIONS.quarryMinX) return 'Pedreira da Montanha';
    if (fx < 16) {
      return fy >= 26 && fy <= 40 ? 'Lago Espelhado' : 'Prado dos Girassóis';
    }
    if (fx <= VX + 19) return 'Fazenda Sol Nascente';
    if (fy <= VY + 17) return 'Vila do Vale & Armazém';
    return 'Bosque Sul';
  }

  function createBaseMap() {
    const rng = makeRng(20261126);
    const tiles = [];

    for (let y = 0; y < MAP_HEIGHT; y++) {
      const row = [];
      for (let x = 0; x < MAP_WIDTH; x++) {
        if (isRiverTile(x, y)) {
          // (a sequência aleatória só "pula" as colunas do rio antigo, para o resto do mapa ficar idêntico)
          if (x < RIVER_X0 || x > RIVER_X1) rng();
          row.push(TILES.WATER);
        } else if (x >= RIVER_X0 && x <= RIVER_X1) {
          row.push(TILES.GRASS); // onde corria o rio reto antigo, agora é campo
        } else if (cliffDepthAt(x) >= y) {
          rng();
          row.push(TILES.CLIFF);
        } else if (x <= REGIONS.meadowMaxX && y > REGIONS.northForestMaxY && y < REGIONS.southForestMinY) {
          // Prado dos Girassóis: bem mais florido
          row.push(rng() < 0.32 ? TILES.GRASS_FLOWER : TILES.GRASS);
        } else if (x >= REGIONS.quarryMinX && y > 12 && y < 60) {
          // Pedreira: chão de terra batida com tufos de grama
          row.push(rng() < 0.55 ? TILES.DIRT : TILES.GRASS);
        } else {
          row.push(rng() < 0.14 ? TILES.GRASS_FLOWER : TILES.GRASS);
        }
      }
      tiles.push(row);
    }

    const set = (x, y, t) => {
      if (inBounds(x, y)) tiles[y][x] = t;
    };
    // Helper em coordenadas do vale original (mantém o layout clássico intacto)
    const V = (lx, ly, t) => set(lx + VX, ly + VY, t);

    // ---------------- VALE ORIGINAL (centro do mapa) ----------------
    for (let ly = 9; ly <= 23; ly++) {
      for (let lx = 3; lx <= 18; lx++) V(lx, ly, TILES.DIRT);
    }

    // Lagoa da fazenda
    for (let ly = 18; ly <= 20; ly++) {
      for (let lx = 4; lx <= 7; lx++) V(lx, ly, TILES.WATER);
    }

    // Casa da Fazenda ampliada com interior (x: 2..9, y: 0..7; porta no mesmo lugar)
    for (let ly = HOUSE.y0; ly <= HOUSE.y1; ly++) {
      for (let lx = HOUSE.x0; lx <= HOUSE.x1; lx++) {
        const edge = lx === HOUSE.x0 || lx === HOUSE.x1 || ly === HOUSE.y0 || ly === HOUSE.y1;
        V(lx, ly, edge ? TILES.HOUSE_WALL : TILES.HOUSE_FLOOR);
      }
    }
    V(7, 7, TILES.DOOR);
    for (const [lx, ly, t] of HOUSE_FURNITURE) V(lx, ly, t);
    V(10, 7, TILES.SHIPPING_BIN);
    V(12, 7, TILES.WELL);
    V(14, 7, TILES.LAMP);

    // Caminho da fazenda até a ponte
    for (let ly = 8; ly <= 12; ly++) V(7, ly, TILES.PATH);
    for (let lx = 7; lx <= 20; lx++) {
      V(lx, 12, TILES.PATH);
      V(lx, 13, TILES.PATH);
    }

    // Ponte de madeira principal
    for (let ly = 12; ly <= 13; ly++) {
      for (let lx = 20; lx <= 24; lx++) V(lx, ly, TILES.BRIDGE);
    }

    // Píer de pesca do rio
    for (let lx = 19; lx <= 22; lx++) V(lx, 17, TILES.PIER);
    V(19, 16, TILES.PATH);
    V(19, 15, TILES.PATH);
    V(19, 14, TILES.PATH);

    // Caminho principal da Vila
    for (let lx = 25; lx <= 36; lx++) {
      V(lx, 12, TILES.PATH);
      V(lx, 13, TILES.PATH);
    }
    // Praça central
    for (let ly = 10; ly <= 15; ly++) {
      for (let lx = 29; lx <= 34; lx++) V(lx, ly, TILES.PATH);
    }

    // Armazém do Pedro
    for (let ly = 4; ly <= 5; ly++) {
      for (let lx = 28; lx <= 33; lx++) V(lx, ly, TILES.SHOP_ROOF);
    }
    for (let ly = 6; ly <= 7; ly++) {
      for (let lx = 28; lx <= 33; lx++) V(lx, ly, TILES.SHOP_WALL);
    }
    V(30, 7, TILES.SHOP_COUNTER);
    V(31, 7, TILES.SHOP_COUNTER);
    V(30, 8, TILES.PATH);
    V(31, 8, TILES.PATH);
    V(30, 9, TILES.PATH);
    V(31, 9, TILES.PATH);

    // Canteiros de flores e lampiões na vila
    V(28, 10, TILES.FLOWER_BED);
    V(35, 10, TILES.FLOWER_BED);
    V(28, 15, TILES.FLOWER_BED);
    V(35, 15, TILES.FLOWER_BED);
    V(28, 11, TILES.LAMP);
    V(35, 11, TILES.LAMP);
    V(28, 14, TILES.LAMP);
    V(35, 14, TILES.LAMP);

    // Caminho para o Bosque Sul
    for (let ly = 16; ly <= 22; ly++) V(31, ly, TILES.PATH);

    // ---------------- REGIÕES NOVAS DO MUNDO ABERTO ----------------
    // Natureza pura: sem estradas de pedra fora da vila (rio e lagos podem ser atravessados nadando)

    // Lago Espelhado (oeste) com píer
    for (let y = 0; y < MAP_HEIGHT; y++) {
      for (let x = 0; x < MAP_WIDTH; x++) {
        if (isInEllipse(x, y, REGIONS.lake)) {
          tiles[y][x] = TILES.WATER;
        }
      }
    }
    for (let x = 12; x <= 15; x++) set(x, 33, TILES.PIER);
    set(16, 32, TILES.LAMP);

    // Cerca da borda do mundo (o rio sai pelo sul livremente; no norte o paredão da cachoeira fecha a borda)
    const fenceIfOpen = (x, y) => {
      if (tiles[y][x] !== TILES.WATER && tiles[y][x] !== TILES.CLIFF) tiles[y][x] = TILES.FENCE;
    };
    for (let x = 0; x < MAP_WIDTH; x++) {
      fenceIfOpen(x, 0);
      fenceIfOpen(x, MAP_HEIGHT - 1);
    }
    for (let y = 0; y < MAP_HEIGHT; y++) {
      fenceIfOpen(0, y);
      fenceIfOpen(MAP_WIDTH - 1, y);
    }

    return tiles;
  }

  function isOpenGround(t) {
    return t === TILES.GRASS || t === TILES.GRASS_FLOWER || t === TILES.DIRT;
  }

  function isNearTile(tiles, x, y, radius, pred) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (inBounds(nx, ny) && pred(tiles[ny][nx])) return true;
      }
    }
    return false;
  }

  // Objetos do vale original (mesma distribuição clássica em coordenadas locais)
  function legacyObjectAt(tiles, x, y, rng) {
    const { lx, ly } = toLocal(x, y);
    if (lx < 2 || ly < 2 || lx >= LEGACY_MAP_WIDTH - 2 || ly >= LEGACY_MAP_HEIGHT - 2) return null;
    const t = tiles[y][x];
    if ((lx === 7 && ly === 8) || (lx === 30 && ly === 9) || (lx === 20 && ly === 16) || (lx === 33 && ly === 14)) {
      return null;
    }
    const isLegacyFarm = lx >= 2 && lx <= 19 && ly >= 4 && ly <= 24;
    if (isLegacyFarm) {
      const isStarterClear = lx >= 4 && lx <= 12 && ly >= 8 && ly <= 14;
      if (isStarterClear) return null;
      if (t === TILES.DIRT) {
        const roll = rng();
        if (roll < 0.08) return { type: 'tree', hp: 4 };
        if (roll < 0.17) return { type: 'rock', hp: 2 };
        if (roll < 0.30) return { type: 'weed', hp: 1 };
      } else if (rng() < 0.22) {
        return { type: 'tree', hp: 4 };
      }
    } else if (lx >= 25 && ly >= 17 && ly <= 25) {
      const roll = rng();
      if (roll < 0.14 && lx !== 31) return { type: 'tree', hp: 4 };
      if (roll < 0.19 && lx !== 31) return { type: 'rock', hp: 2 };
    } else if (lx >= 25 && ly <= 3) {
      if (rng() < 0.25) return { type: 'tree', hp: 4 };
    }
    return null;
  }

  // Objetos das regiões novas do mundo aberto
  function wildObjectAt(tiles, x, y, rng) {
    const t = tiles[y][x];
    const edgeDist = Math.min(x, y, MAP_WIDTH - 1 - x, MAP_HEIGHT - 1 - y);
    // Clareira em volta da cachoeira e margens livres ao longo do rio (dá para ver a água)
    if (isNearWaterfall(x, y) || isNearRiver(x, y, 1)) {
      rng();
      return null;
    }
    // Nada colado em caminhos, pontes, píeres e lampiões (mantém trilhas abertas)
    if (isNearTile(tiles, x, y, 1, (n) => n === TILES.PATH || n === TILES.BRIDGE || n === TILES.PIER || n === TILES.LAMP || n === TILES.FLOWER_BED)) {
      return null;
    }
    const roll = rng();

    // Mata densa nas bordas do mundo (fronteira natural)
    if (edgeDist <= 3) {
      return roll < 0.62 - edgeDist * 0.1 ? { type: 'tree', hp: 4 } : null;
    }

    if (x >= REGIONS.quarryMinX && y > 12 && y < 60) {
      if (roll < 0.20) return { type: 'rock', hp: 3, rich: true };
      if (roll < 0.27) return { type: 'rock', hp: 2 };
      if (roll < 0.33) return { type: 'tree', hp: 4 };
      if (roll < 0.36) return { type: 'weed', hp: 1 };
      return null;
    }
    if (y <= REGIONS.northForestMaxY) {
      if (roll < 0.27) return { type: 'tree', hp: 4 };
      if (roll < 0.31) return { type: 'rock', hp: 2 };
      if (roll < 0.36 && t !== TILES.DIRT) return { type: 'weed', hp: 1 };
      return null;
    }
    if (y >= REGIONS.southForestMinY) {
      if (roll < 0.22) return { type: 'tree', hp: 4 };
      if (roll < 0.26) return { type: 'rock', hp: 2 };
      if (roll < 0.30) return { type: 'weed', hp: 1 };
      return null;
    }
    if (x <= REGIONS.meadowMaxX) {
      if (isFarmArea(x, y)) {
        if (roll < 0.05) return { type: 'tree', hp: 4 };
        if (roll < 0.09) return { type: 'rock', hp: 2 };
        if (roll < 0.20) return { type: 'weed', hp: 1 };
        return null;
      }
      if (roll < 0.06) return { type: 'tree', hp: 4 };
      if (roll < 0.10) return { type: 'weed', hp: 1 };
      return null;
    }
    // Faixas intermediárias (entre a vila e a pedreira)
    if (roll < 0.12) return { type: 'tree', hp: 4 };
    if (roll < 0.15) return { type: 'rock', hp: 2 };
    return null;
  }

  function generateInitialObjects(tiles, seed = 98765) {
    const rngLegacy = makeRng(seed);
    const rngWild = makeRng(seed ^ 0x5bd1e995);
    const objects = {};

    for (let y = 1; y < MAP_HEIGHT - 1; y++) {
      for (let x = 1; x < MAP_WIDTH - 1; x++) {
        const t = tiles[y][x];
        if (SOLID_TILES.has(t) || !isOpenGround(t) || isGenerationReserved(x, y)) continue;
        const obj = isInLegacyValley(x, y)
          ? legacyObjectAt(tiles, x, y, rngLegacy)
          : wildObjectAt(tiles, x, y, rngWild);
        if (obj) objects[tileKey(x, y)] = obj;
      }
    }

    // Frutas iniciais no bosque sul e na floresta norte
    const starters = [
      [VX + 29, VY + 20, 'wild_berry'],
      [VX + 34, VY + 21, 'golden_flower'],
      [VX + 27, VY + 23, 'mushroom'],
      [VX + 30, 14, 'mushroom'],
      [VX + 40, 16, 'wild_berry'],
      [20, 26, 'golden_flower'],
      [12, 42, 'golden_flower']
    ];
    for (const [fx, fy, itemId] of starters) {
      if (inBounds(fx, fy) && isOpenGround(tiles[fy][fx]) && !isGenerationReserved(fx, fy)) {
        objects[tileKey(fx, fy)] = { type: 'forage', itemId };
      }
    }

    return objects;
  }

  // Pontos de coleta silvestre que renascem a cada amanhecer (determinísticos)
  let cachedForageSpots = null;
  function getForageSpots() {
    if (cachedForageSpots) return cachedForageSpots;
    const tiles = createBaseMap();
    const rng = makeRng(424242);
    const spots = [
      [VX + 28, VY + 19], [VX + 34, VY + 20], [VX + 26, VY + 22], [VX + 36, VY + 23],
      [VX + 32, VY + 24], [VX + 29, VY + 24], [VX + 37, VY + 19]
    ];
    const zones = [
      { x0: 4, x1: 92, y0: 4, y1: REGIONS.northForestMaxY, n: 16, pool: ['mushroom', 'wild_berry', 'mushroom'] },
      { x0: 4, x1: 92, y0: REGIONS.southForestMinY, y1: MAP_HEIGHT - 5, n: 14, pool: ['wild_berry', 'mushroom', 'golden_flower'] },
      { x0: 4, x1: REGIONS.meadowMaxX, y0: 22, y1: 50, n: 10, pool: ['golden_flower', 'wild_berry'] }
    ];
    const pools = {};
    for (const z of zones) {
      let tries = 0;
      let placed = 0;
      while (placed < z.n && tries < 400) {
        tries++;
        const x = z.x0 + Math.floor(rng() * (z.x1 - z.x0 + 1));
        const y = z.y0 + Math.floor(rng() * (z.y1 - z.y0 + 1));
        if (!inBounds(x, y)) continue;
        const t = tiles[y][x];
        if (t !== TILES.GRASS && t !== TILES.GRASS_FLOWER) continue;
        if (isFarmArea(x, y) || isGenerationReserved(x, y)) continue;
        spots.push([x, y]);
        pools[tileKey(x, y)] = z.pool;
        placed++;
      }
    }
    cachedForageSpots = spots.map(([x, y]) => ({
      x,
      y,
      pool: pools[tileKey(x, y)] || ['wild_berry', 'golden_flower', 'mushroom']
    }));
    return cachedForageSpots;
  }

  function isAdjacentToWater(tiles, x, y) {
    const dirs = [
      [0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]
    ];
    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(nx, ny)) continue;
      if (tiles[ny][nx] === TILES.WATER || tiles[ny][nx] === TILES.WELL || isStructureWellTile(nx, ny)) {
        return true;
      }
    }
    return false;
  }

  // Cercas estilo Minecraft: conectam com qualquer cerca vizinha (cerca de borda ou cerca colocada)
  function isFenceAt(tiles, objects, x, y) {
    if (!inBounds(x, y)) return false;
    if (tiles[y][x] === TILES.FENCE) return true;
    const obj = objects && objects[tileKey(x, y)];
    return !!(obj && obj.type === 'wood_fence');
  }

  // Variação visual determinística dos objetos do mapa (espécie/escala/giro). Fonte única para o
  // renderer 3D e para as colisões, que precisam do tamanho real de cada árvore e pedra.
  function getObjectVariant(x, y) {
    const hash = ((x * 31) + (y * 17)) >>> 0;
    return {
      hash,
      rot: (hash % 8) * 0.785,
      treeSpecies: hash % 3,            // 0 carvalho, 1 pinheiro, 2 bétula
      treeScale: 0.92 + (hash % 5) * 0.06,
      rockShape: hash % 3
    };
  }

  // Cercas da borda: ~42% ganham um arbusto junto ao poste
  function fenceHasShrub(x, y) {
    return (((x * 73856093) ^ (y * 19349663)) >>> 0) % 100 < 42;
  }

  function getFenceConnections(tiles, objects, x, y) {
    return {
      n: isFenceAt(tiles, objects, x, y - 1),
      s: isFenceAt(tiles, objects, x, y + 1),
      w: isFenceAt(tiles, objects, x - 1, y),
      e: isFenceAt(tiles, objects, x + 1, y)
    };
  }

  const exportsObj = {
    makeRng,
    tileKey,
    inBounds,
    isFarmArea,
    isInLegacyValley,
    getLocationName,
    createBaseMap,
    generateInitialObjects,
    getForageSpots,
    isAdjacentToWater,
    isFenceAt,
    getFenceConnections,
    getObjectVariant,
    fenceHasShrub,
    getRiver,
    getWaterSdf,
    cliffDepthAt,
    isRiverTile,
    isNearRiver,
    getRiverFlowAt,
    isNearWaterfall,
    WATERFALL,
    RIVER_NORTH,
    RIVER_SOUTH,
    isInsideHouse,
    FARM_BUILDINGS,
    FARM_FENCES,
    DOOR_FACING,
    getBuildingAtTile,
    isStructureTile,
    isStaticStructureTile,
    FARM_CLEARINGS,
    isFarmClearing,
    computeBuildingFootprint,
    syncPlacedBuildings,
    getPlacedBuildings,
    getPlacedVersion,
    getFarmBuildings,
    isStructureWellTile,
    HOUSE,
    HOUSE_FURNITURE,
    REGIONS,
    RIVER_X0,
    RIVER_X1
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  } else {
    root.ValeDourado = root.ValeDourado || {};
    root.ValeDourado.WORLD = exportsObj;
  }
})(typeof window !== 'undefined' ? window : globalThis);
