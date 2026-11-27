(function (root) {
  'use strict';

  // -------------------- RANCHO: construções, animais do jogador, produtos e filhotes --------------------
  // Tudo aqui é lógica pura sobre o `state` (testável no Node). O 3D/UI só lê e chama estas funções.

  const isNode = typeof module !== 'undefined' && module.exports;
  const DATA = isNode ? require('./data') : root.ValeDourado.DATA;
  const WORLD = isNode ? require('./world') : root.ValeDourado.WORLD;
  const STATE = isNode ? require('./state') : root.ValeDourado.STATE;

  const {
    MAP_WIDTH,
    MAP_HEIGHT,
    TILES,
    SOLID_TILES,
    ITEMS,
    ANIMALS,
    ANIMAL_NAMES,
    RANCH_BUILDINGS,
    SILO_CAPACITY
  } = DATA;
  const { tileKey, inBounds } = WORLD;

  // Amizade (0..1000 = 0..10 corações)
  const FRIENDSHIP_MAX = 1000;
  const PET_POINTS = 15;
  const FED_POINTS = 6;
  const HUNGRY_POINTS = -20;
  const LONELY_POINTS = -8;
  const COLLECT_POINTS = 4;
  const HAND_FEED_POINTS = 3;
  // Mínimo para um casal ter filhote (fêmea / macho)
  const BREED_MIN_FEMALE = 300;
  const BREED_MIN_MALE = 200;
  const PRODUCT_TILE_TYPES = new Set([TILES.GRASS, TILES.GRASS_FLOWER, TILES.DIRT]);

  function ensureRanch(state) {
    return STATE.ensureRanchState(state);
  }

  function bumpRanch(state) {
    const r = ensureRanch(state);
    r.rev = (r.rev || 0) + 1;
    WORLD.syncPlacedBuildings(state);
    return r;
  }

  function getBuildingEntry(state, uid) {
    return ensureRanch(state).buildings.find((b) => b.uid === uid) || null;
  }

  // Geometria no mundo (pegada, porta, centro) da construção do jogador
  function getBuildingGeometry(state, uid) {
    WORLD.syncPlacedBuildings(state);
    return WORLD.getPlacedBuildings().find((b) => b.uid === uid) || null;
  }

  function getOwnedAnimals(state) {
    return Object.values(state.animalStates || {}).filter((a) => a && a.owned);
  }

  function getBuildingAnimals(state, uid) {
    return getOwnedAnimals(state).filter((a) => a.buildingId === uid);
  }

  function getBuildingCapacity(type) {
    const def = RANCH_BUILDINGS[type];
    return def ? def.capacity : 0;
  }

  function heartsOf(friendship) {
    return Math.max(0, Math.min(10, Math.floor((friendship || 0) / 100)));
  }

  function setFriendship(ani, value) {
    ani.friendship = Math.max(0, Math.min(FRIENDSHIP_MAX, Math.round(value)));
    ani.hearts = heartsOf(ani.friendship);
  }

  function isAdult(ani) {
    const def = ANIMALS[ani.species];
    return !!def && (ani.ageDays || 0) >= (def.adultDays || 0);
  }

  // Filhote nasce com metade do tamanho e cresce um pouco a cada dia
  function getGrowthScale(ani) {
    if (!ani || !ani.owned) return 1;
    const def = ANIMALS[ani.species];
    if (!def || !def.adultDays) return 1;
    const t = Math.max(0, Math.min(1, (ani.ageDays || 0) / def.adultDays));
    return 0.5 + 0.5 * t;
  }

  function canProduce(ani) {
    const def = ANIMALS[ani.species];
    if (!def || !ani.owned || !isAdult(ani)) return false;
    return !def.producerSex || def.producerSex === ani.sex;
  }

  function sexLabel(ani) {
    const def = ANIMALS[ani.species];
    if (!def) return '';
    if (!isAdult(ani)) return def.babyLabel;
    return ani.sex === 'M' ? def.maleLabel : def.femaleLabel;
  }

  // Horário em que os animais do jogador ficam soltos (o resto do tempo estão dentro do abrigo)
  function isAnimalOutsideTime(state) {
    if (state.weather === 'rainy') return false;
    const t = state.timeMinutes;
    if (STATE.getSeasonName(state) === 'Inverno') return t >= 600 && t < 900; // só tomam sol no meio do dia
    return t >= 420 && t < 1110;
  }

  // -------------------- CONSTRUIR --------------------

  const BUILD_REASONS = {
    ground: 'Só dá para construir em grama ou terra livre.',
    object: 'Tem árvore, pedra ou objeto no caminho.',
    crop: 'Tem plantação no caminho.',
    structure: 'Encostaria em outra construção.',
    edge: 'Muito perto da borda do vale.',
    door: 'A porta ficaria bloqueada.',
    player: 'Você está no caminho! Afaste-se um pouco.',
    npc: 'Tem alguém no caminho.',
    house: 'Não dá para construir dentro de casa.'
  };

  function tileBuildIssue(state, x, y) {
    if (!inBounds(x, y) || x < 2 || y < 2 || x > MAP_WIDTH - 3 || y > MAP_HEIGHT - 3) return 'edge';
    if (WORLD.isInsideHouse(x, y)) return 'house';
    const t = state.tiles[y][x];
    if (!PRODUCT_TILE_TYPES.has(t)) return 'ground';
    if (WORLD.isStructureTile(x, y)) return 'structure';
    const key = tileKey(x, y);
    const plot = state.tilled[key];
    if (plot && plot.crop) return 'crop';
    const obj = state.objects[key];
    if (obj && !(obj.type === 'weed' || (obj.type === 'forage' && !obj.product))) return 'object';
    return null;
  }

  // Porta virada para o jogador: a construção cresce para longe de quem constrói
  function facingFromPlayer(state, tx, ty) {
    const px = Math.round(state.player.x);
    const py = Math.round(state.player.y);
    const dx = tx - px, dy = ty - py;
    if (dx === 0 && dy === 0) {
      return { up: 'S', down: 'N', left: 'E', right: 'W' }[state.player.dir] || 'S';
    }
    if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'W' : 'E';
    return dy > 0 ? 'N' : 'S';
  }

  function computePlacement(state, type, tx, ty, facing = null) {
    WORLD.syncPlacedBuildings(state);
    const def = RANCH_BUILDINGS[type];
    if (!def) return { ok: false, reason: 'Construção desconhecida.' };
    const face = facing || facingFromPlayer(state, tx, ty);
    const geo = WORLD.computeBuildingFootprint(type, tx, ty, face);
    const fp = geo.footprint;
    const tiles = [];
    let firstIssue = null;
    for (let y = fp.y0; y <= fp.y1; y++) {
      for (let x = fp.x0; x <= fp.x1; x++) {
        const issue = tileBuildIssue(state, x, y);
        tiles.push({ x, y, ok: !issue });
        if (issue && !firstIssue) firstIssue = issue;
      }
    }
    const door = geo.door;
    const doorBlocked = !inBounds(door.x, door.y) ||
      state.tiles[door.y][door.x] === TILES.WATER ||
      STATE.isTileBlockedForMovement(state, door.x, door.y);
    if (!firstIssue && doorBlocked) firstIssue = 'door';
    if (!firstIssue) {
      // Jogador (círculo) encostando no retângulo da construção
      const R = STATE.PLAYER_RADIUS;
      const cx = Math.max(fp.x0 - 0.5, Math.min(fp.x1 + 0.5, state.player.x));
      const cy = Math.max(fp.y0 - 0.5, Math.min(fp.y1 + 0.5, state.player.y));
      if (Math.hypot(state.player.x - cx, state.player.y - cy) < R + 0.05) firstIssue = 'player';
    }
    if (!firstIssue) {
      for (const pos of Object.values(state.npcStates || {})) {
        const nx = Math.round(pos.x), ny = Math.round(pos.y);
        if (nx >= fp.x0 && nx <= fp.x1 && ny >= fp.y0 && ny <= fp.y1) { firstIssue = 'npc'; break; }
      }
    }
    return {
      ok: !firstIssue,
      reason: firstIssue ? BUILD_REASONS[firstIssue] : null,
      issue: firstIssue,
      type,
      name: def.name,
      tx,
      ty,
      tiles,
      doorBlocked,
      ...geo
    };
  }

  function canAffordConstruction(state, type) {
    const def = RANCH_BUILDINGS[type];
    if (!def) return { ok: false, message: 'Construção desconhecida.' };
    const missing = [];
    if (state.gold < def.cost.gold) missing.push(`${def.cost.gold - state.gold}g`);
    for (const it of def.cost.items) {
      const have = STATE.getItemCount(state, it.id);
      if (have < it.qty) missing.push(`${it.qty - have}x ${ITEMS[it.id] ? ITEMS[it.id].name : it.id}`);
    }
    return missing.length ? { ok: false, message: `Falta: ${missing.join(', ')}`, missing } : { ok: true };
  }

  // Paga materiais + ouro e entrega o kit para o jogador colocar no mundo
  function craftBuildingKit(state, type) {
    const def = RANCH_BUILDINGS[type];
    if (!def) return { ok: false, message: 'Construção desconhecida.' };
    const check = canAffordConstruction(state, type);
    if (!check.ok) return check;
    if (!STATE.addItem(state, def.kitId, 1, 0)) return { ok: false, message: 'Mochila cheia!' };
    state.gold -= def.cost.gold;
    for (const it of def.cost.items) STATE.removeItemById(state, it.id, it.qty);
    return { ok: true, kitId: def.kitId, name: def.name };
  }

  function nextUid(state, prefix) {
    const r = ensureRanch(state);
    const id = `${prefix}${r.nextId}`;
    r.nextId += 1;
    return id;
  }

  // Usa o kit selecionado no tile mirado (chamado por STATE.useSelectedItemAt)
  function placeBuildingFromSelected(state, tx, ty) {
    const slot = state.inventory[state.selectedSlot];
    const def = slot ? ITEMS[slot.id] : null;
    if (!def || def.placeType !== 'building') return { ok: false };
    const placement = computePlacement(state, def.buildingType, tx, ty);
    if (!placement.ok) return { ok: false, message: placement.reason };
    const r = ensureRanch(state);
    const fp = placement.footprint;
    // Limpa mato/coleta e desfaz canteiros vazios embaixo da obra
    for (let y = fp.y0; y <= fp.y1; y++) {
      for (let x = fp.x0; x <= fp.x1; x++) {
        const k = tileKey(x, y);
        if (state.objects[k]) delete state.objects[k];
        if (state.tilled[k]) delete state.tilled[k];
      }
    }
    const entry = {
      uid: nextUid(state, 'b'),
      type: def.buildingType,
      tx,
      ty,
      facing: placement.facing,
      breeding: true,
      nest: [],
      builtDay: state.dayTotal
    };
    r.buildings.push(entry);
    STATE.removeItemFromSlot(state, state.selectedSlot, 1);
    bumpRanch(state);
    // Bichos que estavam no terreno saem pela porta
    for (const ani of Object.values(state.animalStates || {})) {
      const ax = Math.round(ani.x), ay = Math.round(ani.y);
      if (ax >= fp.x0 && ax <= fp.x1 && ay >= fp.y0 && ay <= fp.y1) {
        ani.x = placement.door.x;
        ani.y = placement.door.y;
      }
    }
    return {
      ok: true,
      action: 'build',
      buildingType: entry.type,
      uid: entry.uid,
      name: placement.name,
      x: Math.round(placement.x - 0.5),
      y: Math.round(placement.z - 0.5),
      footprint: fp
    };
  }

  // Desmonta (só vazia): devolve o kit
  function demolishBuilding(state, uid) {
    const r = ensureRanch(state);
    const entry = getBuildingEntry(state, uid);
    if (!entry) return { ok: false, message: 'Construção não encontrada.' };
    if (getBuildingAnimals(state, uid).length) return { ok: false, message: 'Venda ou mude os animais de lugar antes de desmontar.' };
    if (entry.nest && entry.nest.length) return { ok: false, message: 'Recolha os ovos do ninho primeiro.' };
    const def = RANCH_BUILDINGS[entry.type];
    if (!STATE.addItem(state, def.kitId, 1, 0)) return { ok: false, message: 'Mochila cheia!' };
    r.buildings = r.buildings.filter((b) => b.uid !== uid);
    bumpRanch(state);
    return { ok: true, kitId: def.kitId, name: def.name };
  }

  function setBreeding(state, uid, enabled) {
    const entry = getBuildingEntry(state, uid);
    if (!entry) return false;
    entry.breeding = !!enabled;
    return true;
  }

  // -------------------- ANIMAIS DO JOGADOR --------------------

  function pickAnimalName(state, species, rng = Math.random, sex = 'F') {
    const used = new Set(Object.values(state.animalStates || {}).map((a) => a.name));
    const names = ANIMAL_NAMES && ANIMAL_NAMES[species];
    const pool = (names && (names[sex === 'M' ? 'M' : 'F'] || names.F)) || ['Bichinho'];
    const free = pool.filter((n) => !used.has(n));
    if (free.length) return free[Math.floor(rng() * free.length) % free.length];
    for (let i = 2; i < 999; i++) {
      const n = `${pool[i % pool.length]} ${i}`;
      if (!used.has(n)) return n;
    }
    return pool[0];
  }

  // Ponto de pasto em frente à porta (onde o bicho passeia durante o dia)
  function homePointFor(geo, def) {
    const f = WORLD.DOOR_FACING[geo.facing] || WORLD.DOOR_FACING.S;
    const out = Math.max(1.2, (RANCH_BUILDINGS[geo.ranchType] || {}).roam * 0.55 || 1.5);
    return { x: geo.door.x + f.fx * out, y: geo.door.y + f.fy * out };
  }

  function createOwnedAnimal(state, species, sex, uid, opts = {}) {
    const def = ANIMALS[species];
    const geo = getBuildingGeometry(state, uid);
    if (!def || !geo) return null;
    const bDef = RANCH_BUILDINGS[geo.ranchType];
    const rng = opts.rng || Math.random;
    const id = nextUid(state, 'a');
    const home = homePointFor(geo, def);
    const outside = isAnimalOutsideTime(state);
    const ani = {
      id,
      species,
      name: opts.name || pickAnimalName(state, species, rng, sex),
      sex: sex === 'M' ? 'M' : 'F',
      owned: true,
      buildingId: uid,
      x: geo.door.x,
      y: geo.door.y,
      homeX: home.x,
      homeY: home.y,
      radius: bDef ? bDef.roam : 3,
      rotY: rng() * Math.PI * 2,
      dir: 'down',
      pauseTimer: 0.5 + rng() * 1.5,
      walkPhase: 0,
      inside: !outside,
      ageDays: opts.ageDays !== undefined ? opts.ageDays : def.adultDays,
      friendship: 0,
      hearts: 0,
      pettedToday: false,
      fedToday: false,
      hungry: false,
      pregnantDays: 0,
      mateId: null,
      produceDays: 0,
      produceReady: null,
      produceQuality: 0,
      breedRest: 0,
      bornDay: state.dayTotal
    };
    setFriendship(ani, opts.friendship || 0);
    // Comprado adulto: vaca já chega com leite e ovelha com a lã crescida
    if (opts.ready && def.productMode === 'tool' && canProduce(ani)) ani.produceReady = def.product;
    state.animalStates[id] = ani;
    return ani;
  }

  function findBuildingWithRoom(state, species) {
    const def = ANIMALS[species];
    if (!def) return null;
    let best = null;
    let bestFree = 0;
    for (const b of ensureRanch(state).buildings) {
      const bDef = RANCH_BUILDINGS[b.type];
      if (!bDef || bDef.houses !== def.house) continue;
      const free = bDef.capacity - getBuildingAnimals(state, b.uid).length;
      if (free > bestFree) {
        bestFree = free;
        best = b;
      }
    }
    return best;
  }

  function hasHouseFor(state, species) {
    const def = ANIMALS[species];
    return !!def && ensureRanch(state).buildings.some((b) => (RANCH_BUILDINGS[b.type] || {}).houses === def.house);
  }

  function buyAnimal(state, species, sex, rng = Math.random) {
    const def = ANIMALS[species];
    if (!def || !def.buyPrice) return { ok: false, message: 'Animal indisponível.' };
    if (state.gold < def.buyPrice) return { ok: false, message: 'Ouro insuficiente!' };
    if (!hasHouseFor(state, species)) {
      const need = def.house === 'coop' ? 'um Galinheiro' : 'um Estábulo ou Celeiro Grande';
      return { ok: false, message: `Construa ${need} primeiro (Mesa de Fabricação → Construções).` };
    }
    const b = findBuildingWithRoom(state, species);
    if (!b) return { ok: false, message: 'Os abrigos estão lotados! Construa outro ou venda um animal.' };
    const ani = createOwnedAnimal(state, species, sex, b.uid, { rng, ready: true });
    if (!ani) return { ok: false, message: 'Não deu para levar o animal.' };
    state.gold -= def.buyPrice;
    return { ok: true, animal: ani, buildingUid: b.uid, price: def.buyPrice };
  }

  function getAnimalSellPrice(ani) {
    const def = ANIMALS[ani.species];
    if (!def || !def.buyPrice) return 0;
    if (!isAdult(ani)) return Math.round(def.buyPrice * 0.3);
    return Math.round(def.buyPrice * (0.45 + 0.035 * heartsOf(ani.friendship)));
  }

  function sellAnimal(state, animalId) {
    const ani = state.animalStates && state.animalStates[animalId];
    if (!ani || !ani.owned) return { ok: false, message: 'Esse animal não é seu.' };
    const earned = getAnimalSellPrice(ani);
    delete state.animalStates[animalId];
    // Parceiros de filhote a caminho seguem normalmente (a mãe continua prenha)
    state.gold += earned;
    state.totalGoldEarned += earned;
    return { ok: true, earned, name: ani.name };
  }

  // Carinho do dia: +amizade (chamado por STATE.petAnimal)
  function onPetted(ani) {
    if (ani && ani.owned) setFriendship(ani, (ani.friendship || 0) + PET_POINTS);
  }

  function feedAnimalByHand(state, animalId) {
    const ani = state.animalStates && state.animalStates[animalId];
    if (!ani || !ani.owned) return { ok: false, message: 'Esse animal é da vila: ele já tem quem cuide dele.' };
    if (ani.fedToday) return { ok: false, message: `${ani.name} já está de barriga cheia hoje.` };
    if (!STATE.removeItemById(state, 'hay', 1)) return { ok: false, message: 'Você não tem Feno na mochila.' };
    ani.fedToday = true;
    ani.hungry = false;
    setFriendship(ani, (ani.friendship || 0) + HAND_FEED_POINTS);
    return { ok: true, name: ani.name };
  }

  // Balde na vaca / tesoura na ovelha
  function collectWithTool(state, animalId, toolType) {
    const ani = state.animalStates && state.animalStates[animalId];
    const def = ani ? ANIMALS[ani.species] : null;
    if (!ani || !def) return { ok: false };
    const toolName = toolType === 'milk_pail' ? 'balde' : 'tesoura';
    if (def.tool !== toolType) {
      return { ok: false, message: toolType === 'milk_pail' ? 'O balde é para tirar leite das vacas.' : 'A tesoura é para tosquiar ovelhas.' };
    }
    if (!ani.owned) return { ok: false, message: `${ani.name} é da vila. Compre seus próprios animais no Armazém!` };
    if (!isAdult(ani)) return { ok: false, message: `${ani.name} ainda é filhote. Espere crescer!` };
    if (!canProduce(ani)) return { ok: false, message: `${ani.name} é ${sexLabel(ani).toLowerCase()}: não dá ${ITEMS[def.product].name.toLowerCase()}.` };
    if (ani.produceReady !== def.product) {
      if (def.produceEvery > 1) {
        const left = Math.max(1, def.produceEvery - (ani.produceDays || 0));
        return { ok: false, message: `A lã de ${ani.name} ainda está crescendo (falta${left > 1 ? 'm' : ''} ${left} dia${left > 1 ? 's' : ''}).` };
      }
      return { ok: false, message: ani.hungry ? `${ani.name} passou fome e não deu leite hoje.` : `${ani.name} já foi ordenhada hoje. Volte amanhã!` };
    }
    const quality = ani.produceQuality || 0;
    if (!STATE.addItem(state, def.product, 1, quality)) return { ok: false, message: 'Mochila cheia!' };
    ani.produceReady = null;
    ani.produceQuality = 0;
    setFriendship(ani, (ani.friendship || 0) + COLLECT_POINTS);
    return { ok: true, itemId: def.product, quality, name: ani.name, tool: toolName };
  }

  function collectNest(state, uid) {
    const entry = getBuildingEntry(state, uid);
    if (!entry || !entry.nest || !entry.nest.length) return { ok: false, message: 'O ninho está vazio.' };
    const got = [];
    const left = [];
    for (const it of entry.nest) {
      if (STATE.addItem(state, it.id, it.qty, it.quality || 0)) got.push(it);
      else left.push(it);
    }
    entry.nest = left;
    if (!got.length) return { ok: false, message: 'Mochila cheia!' };
    return { ok: true, items: got, full: left.length > 0 };
  }

  function depositHay(state, qty = Infinity) {
    const r = ensureRanch(state);
    const have = STATE.getItemCount(state, 'hay');
    const room = SILO_CAPACITY - r.hay;
    const n = Math.min(have, room, qty);
    if (n <= 0) return { ok: false, message: room <= 0 ? 'O silo está cheio!' : 'Você não tem Feno na mochila.' };
    STATE.removeItemById(state, 'hay', n);
    r.hay += n;
    return { ok: true, qty: n, hay: r.hay };
  }

  function withdrawHay(state, qty = 10) {
    const r = ensureRanch(state);
    const n = Math.min(qty, r.hay);
    if (n <= 0) return { ok: false, message: 'O silo está vazio.' };
    if (!STATE.addItem(state, 'hay', n, 0)) return { ok: false, message: 'Mochila cheia!' };
    r.hay -= n;
    return { ok: true, qty: n, hay: r.hay };
  }

  // Foice no mato: um pouco de feno vai direto para o silo
  function addHayToSilo(state, qty = 1) {
    const r = ensureRanch(state);
    const n = Math.min(qty, SILO_CAPACITY - r.hay);
    if (n <= 0) return 0;
    r.hay += n;
    return n;
  }

  // Situação do bicho para a interface (lista curta de etiquetas)
  function getAnimalStatus(state, ani) {
    const def = ANIMALS[ani.species];
    const out = [];
    if (!def || !ani.owned) return out;
    if (!isAdult(ani)) {
      const left = Math.max(1, def.adultDays - (ani.ageDays || 0));
      out.push({ kind: 'baby', text: `Filhote: cresce em ${left} dia${left > 1 ? 's' : ''}` });
    }
    if (ani.pregnantDays > 0) {
      const verb = def.productMode === 'lay' ? 'Chocando' : 'Prenha';
      out.push({ kind: 'pregnant', text: `${verb}: nasce em ${ani.pregnantDays} dia${ani.pregnantDays > 1 ? 's' : ''}` });
    }
    if (ani.fedToday) out.push({ kind: 'fed', text: 'Comeu feno hoje' });
    else if (ani.hungry) out.push({ kind: 'hungry', text: 'Passou fome ontem' });
    if (!ani.pettedToday) out.push({ kind: 'lonely', text: 'Quer carinho' });
    if (ani.produceReady) out.push({ kind: 'ready', text: `${ITEMS[ani.produceReady].name} pronto${ani.produceReady === 'wool' ? 'a' : ''}` });
    return out;
  }

  // -------------------- NOITE: comida, crescimento, filhotes e produtos --------------------

  function productQuality(ani, rng) {
    return rng() < Math.min(0.6, heartsOf(ani.friendship) * 0.06) ? 1 : 0;
  }

  // Ovos e trufas vão para o chão perto do abrigo (o jogador recolhe como coleta)
  function placeProductNear(state, geo, itemId, quality, radius, rng) {
    const fp = geo.footprint;
    const cand = [];
    const r = Math.ceil(radius);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = geo.door.x + dx, y = geo.door.y + dy;
        if (Math.hypot(dx, dy) > radius) continue;
        if (!inBounds(x, y) || x < 1 || y < 1 || x > MAP_WIDTH - 2 || y > MAP_HEIGHT - 2) continue;
        if (x >= fp.x0 && x <= fp.x1 && y >= fp.y0 && y <= fp.y1) continue;
        if (x === geo.door.x && y === geo.door.y) continue; // a porta fica livre
        if (!PRODUCT_TILE_TYPES.has(state.tiles[y][x])) continue;
        if (WORLD.isStructureTile(x, y) || SOLID_TILES.has(state.tiles[y][x])) continue;
        const k = tileKey(x, y);
        if (state.objects[k] || state.tilled[k]) continue;
        cand.push(k);
      }
    }
    if (!cand.length) return false;
    const k = cand[Math.floor(rng() * cand.length) % cand.length];
    state.objects[k] = { type: 'forage', itemId, product: true };
    if (quality > 0) state.objects[k].quality = quality;
    return true;
  }

  function addToNest(entry, itemId, quality) {
    if (!Array.isArray(entry.nest)) entry.nest = [];
    const same = entry.nest.find((n) => n.id === itemId && (n.quality || 0) === quality);
    if (same) same.qty += 1;
    else entry.nest.push(quality > 0 ? { id: itemId, qty: 1, quality } : { id: itemId, qty: 1 });
  }

  // ctx: { rng, endedWeather, endedSeason, newSeason, newWeather }
  function processNight(state, ctx = {}) {
    const rng = ctx.rng || Math.random;
    const r = ensureRanch(state);
    const report = { events: [], products: {}, hayUsed: 0, hungry: [], births: [], pregnancies: [], grownUp: [], nested: 0, onGround: 0 };
    const owned = getOwnedAnimals(state);
    if (!owned.length) return report;

    const grazed = ctx.endedSeason !== 'Inverno' && ctx.endedWeather !== 'rainy';
    const goodDayAhead = ctx.newSeason !== 'Inverno' && ctx.newWeather !== 'rainy';

    // 1. Comida: pasto no sol, senão feno do silo (ou o que o jogador deu na mão)
    for (const ani of owned) {
      let fed = !!ani.fedToday || grazed;
      if (!fed && r.hay > 0) {
        r.hay -= 1;
        report.hayUsed += 1;
        fed = true;
      }
      ani.hungry = !fed;
      ani.fedLastNight = fed;
      let delta = fed ? FED_POINTS : HUNGRY_POINTS;
      if (!ani.pettedToday) delta += LONELY_POINTS;
      setFriendship(ani, (ani.friendship || 0) + delta);
      if (!fed) report.hungry.push(ani.name);
    }

    // 2. Crescimento dos filhotes (e descanso das mães)
    for (const ani of owned) {
      if (ani.breedRest > 0) ani.breedRest -= 1;
      const wasAdult = isAdult(ani);
      ani.ageDays = (ani.ageDays || 0) + 1;
      if (!wasAdult && isAdult(ani)) {
        report.grownUp.push(ani.name);
        report.events.push(`🎉 ${ani.name} cresceu! Agora é ${ani.sex === 'M' ? 'um' : 'uma'} ${sexLabel(ani).toLowerCase()} adult${ani.sex === 'M' ? 'o' : 'a'}.`);
      }
    }

    // 3. Nascimentos
    for (const mother of owned) {
      if (!(mother.pregnantDays > 0)) continue;
      const def = ANIMALS[mother.species];
      mother.pregnantDays -= 1;
      if (mother.pregnantDays > 0) continue;
      const geo = getBuildingGeometry(state, mother.buildingId);
      const cap = geo ? getBuildingCapacity(geo.ranchType) : 0;
      if (!geo || getBuildingAnimals(state, mother.buildingId).length >= cap) {
        mother.pregnantDays = 1; // espera vagar espaço
        report.events.push(`🏠 O abrigo de ${mother.name} está lotado: o filhote só nasce quando houver vaga.`);
        continue;
      }
      const baby = createOwnedAnimal(state, mother.species, rng() < 0.5 ? 'M' : 'F', mother.buildingId, {
        rng,
        ageDays: 0,
        friendship: 150
      });
      mother.mateId = null;
      mother.breedRest = 2; // descansa uns dias antes de outro filhote
      if (!baby) continue;
      baby.fedToday = false;
      report.births.push({ id: baby.id, name: baby.name, species: baby.species, mother: mother.name });
      report.events.push(`🐣 ${mother.name} ${def.birthText}! Nasceu ${baby.name} (${def.babyLabel.toLowerCase()} ${baby.sex === 'M' ? '♂' : '♀'}).`);
    }

    // 4. Produtos do dia seguinte (só adultos alimentados)
    for (const ani of owned) {
      const def = ANIMALS[ani.species];
      if (!def || !canProduce(ani) || ani.hungry) continue;
      const geo = getBuildingGeometry(state, ani.buildingId);
      const entry = getBuildingEntry(state, ani.buildingId);
      if (!geo || !entry) continue;
      if (def.productMode === 'lay') {
        ani.produceDays = (ani.produceDays || 0) + 1;
        if (ani.produceDays < def.produceEvery) continue;
        ani.produceDays = 0;
        const q = productQuality(ani, rng);
        const onGround = goodDayAhead && placeProductNear(state, geo, def.product, q, (RANCH_BUILDINGS[geo.ranchType] || {}).roam || 2.5, rng);
        if (onGround) report.onGround += 1;
        else {
          addToNest(entry, def.product, q);
          report.nested += 1;
        }
        report.products[def.product] = (report.products[def.product] || 0) + 1;
      } else if (def.productMode === 'tool') {
        ani.produceDays = Math.min(def.produceEvery, (ani.produceDays || 0) + 1);
        if (ani.produceDays >= def.produceEvery && !ani.produceReady) {
          ani.produceReady = def.product;
          ani.produceQuality = productQuality(ani, rng);
          ani.produceDays = 0;
          report.products[def.product] = (report.products[def.product] || 0) + 1;
        }
      } else if (def.productMode === 'dig') {
        if (!goodDayAhead) continue;
        const chance = Math.min(0.9, 0.5 + heartsOf(ani.friendship) * 0.04);
        if (rng() >= chance) continue;
        if (placeProductNear(state, geo, def.product, productQuality(ani, rng), ((RANCH_BUILDINGS[geo.ranchType] || {}).roam || 3) + 1, rng)) {
          report.products[def.product] = (report.products[def.product] || 0) + 1;
          report.onGround += 1;
        }
      }
    }

    // 5. Namoro: um casal feliz por abrigo pode começar um filhote por noite
    for (const entry of r.buildings) {
      if (entry.breeding === false) continue;
      const cap = getBuildingCapacity(entry.type);
      const animals = getBuildingAnimals(state, entry.uid);
      const pending = animals.filter((a) => a.pregnantDays > 0).length;
      if (animals.length + pending >= cap) continue;
      let bestPair = null;
      for (const species of new Set(animals.map((a) => a.species))) {
        const females = animals.filter((a) => a.species === species && a.sex === 'F' && isAdult(a) && !(a.pregnantDays > 0) && !(a.breedRest > 0) && !a.hungry && a.friendship >= BREED_MIN_FEMALE);
        const males = animals.filter((a) => a.species === species && a.sex === 'M' && isAdult(a) && !a.hungry && a.friendship >= BREED_MIN_MALE);
        if (!females.length || !males.length) continue;
        females.sort((a, b) => b.friendship - a.friendship);
        males.sort((a, b) => b.friendship - a.friendship);
        if (!bestPair || females[0].friendship > bestPair[0].friendship) bestPair = [females[0], males[0]];
      }
      if (!bestPair) continue;
      const [f, m] = bestPair;
      const chance = Math.min(0.55, 0.25 + heartsOf(f.friendship) * 0.03);
      if (rng() >= chance) continue;
      const def = ANIMALS[f.species];
      f.pregnantDays = def.gestationDays;
      f.mateId = m.id;
      report.pregnancies.push({ mother: f.name, father: m.name, days: def.gestationDays });
      const d = def.gestationDays;
      report.events.push(def.productMode === 'lay'
        ? `🥚 ${f.name} está chocando um ovo de ${m.name}! Nasce em ${d} dias.`
        : `💞 ${f.name} e ${m.name} vão ter um filhote! Nasce em ${d} dias.`);
    }

    if (report.hayUsed > 0) report.events.push(`🌾 Os animais comeram ${report.hayUsed} feno do silo (restam ${r.hay}).`);
    if (report.hungry.length) {
      const many = report.hungry.length > 1;
      const why = ctx.endedSeason === 'Inverno' ? 'Inverno sem pasto' : 'Dia de chuva sem pasto';
      report.events.push(`😟 ${why} e silo vazio: ${report.hungry.join(', ')} passa${many ? 'ram' : 'ou'} fome. Guarde feno no Silo & Paiol!`);
    }

    // 6. Amanhece: todo mundo dentro do abrigo, sai quando for hora; flags do dia zeradas
    for (const ani of getOwnedAnimals(state)) {
      const geo = getBuildingGeometry(state, ani.buildingId);
      if (geo) {
        ani.x = geo.door.x;
        ani.y = geo.door.y;
      }
      ani.inside = true;
      ani.moving = false;
      ani.fedToday = false;
    }
    return report;
  }

  const exportsObj = {
    FRIENDSHIP_MAX,
    PET_POINTS,
    BREED_MIN_FEMALE,
    BREED_MIN_MALE,
    BUILD_REASONS,
    heartsOf,
    setFriendship,
    isAdult,
    canProduce,
    sexLabel,
    getGrowthScale,
    isAnimalOutsideTime,
    getBuildingEntry,
    getBuildingGeometry,
    getOwnedAnimals,
    getBuildingAnimals,
    getBuildingCapacity,
    computePlacement,
    canAffordConstruction,
    craftBuildingKit,
    placeBuildingFromSelected,
    demolishBuilding,
    setBreeding,
    pickAnimalName,
    createOwnedAnimal,
    findBuildingWithRoom,
    hasHouseFor,
    buyAnimal,
    getAnimalSellPrice,
    sellAnimal,
    onPetted,
    feedAnimalByHand,
    collectWithTool,
    collectNest,
    depositHay,
    withdrawHay,
    addHayToSilo,
    getAnimalStatus,
    processNight
  };

  if (isNode) {
    module.exports = exportsObj;
  } else {
    root.ValeDourado = root.ValeDourado || {};
    root.ValeDourado.RANCH = exportsObj;
  }
})(typeof window !== 'undefined' ? window : globalThis);
