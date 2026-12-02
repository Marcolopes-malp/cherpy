(function (root) {
  'use strict';

  // -------------------- CARROÇA DE MÃO: física, colisão e save --------------------
  // Lógica pura sobre o `state` (testável no Node). O 3D só desenha a pose e o game.js liga os controles.
  //
  // Coordenadas iguais às do jogador (o centro do tile (tx, ty) fica em (tx, ty)). `cart.x/cart.y` é o meio
  // do eixo das rodas e `cart.rot` o giro: os varais apontam para F = (-sen rot, cos rot) e o lado direito é
  // R = (cos rot, sen rot) — a mesma convenção do giro Y do renderer (frente do modelo = +Z local).
  //
  // Dois jeitos de mexer:
  //  • Segurando os varais: o jogador fica entre as pontas, de frente para a caçamba. Andar para frente
  //    empurra, para trás puxa e o olhar vira a carroça (com peso: ela gira no máximo TURN_RATE rad/s).
  //    Se a carroça trava (árvore, parede, rio), o jogador trava junto.
  //  • Solta: o corpo do jogador empurra no ponto em que encosta. Rolar para frente/trás é fácil, de lado
  //    as rodas arrastam (derrapam) e empurrar a ponta dos varais faz ela girar no eixo. Ela rola com
  //    embalo, perde velocidade aos poucos e quica de leve quando bate.

  const isNode = typeof module !== 'undefined' && module.exports;
  const DATA = isNode ? require('./data') : root.ValeDourado.DATA;
  const STATE = isNode ? require('./state') : root.ValeDourado.STATE;

  const VX = DATA.VILLAGE_OFFSET_X || 0;
  const VY = DATA.VILLAGE_OFFSET_Y || 0;

  // Medidas (em tiles) do modelo: o renderer monta o 3D com estes mesmos números
  const GEOM = {
    wheelR: 0.30,    // raio da roda (o eixo fica nesta altura do chão)
    track: 0.46,     // do centro do eixo até o meio de cada roda
    wheelW: 0.07,
    bedHalfW: 0.37,
    bedZ0: -0.52,    // traseira da caçamba
    bedZ1: 0.44,     // frente da caçamba
    shaftX: 0.21,    // varais (um de cada lado)
    tipZ: 1.28,      // ponta dos varais
    handleZ: 1.16,   // onde as mãos seguram
    holdZ: 1.40      // centro do jogador segurando (atrás das mãos)
  };

  // Círculos que batem no mundo: [x local, z local, raio]. Cobrem caçamba + rodas e os varais.
  const BODY_CIRCLES = [
    [-0.24, -0.26, 0.28], [0.24, -0.26, 0.28],
    [-0.24, 0.18, 0.28], [0.24, 0.18, 0.28],
    [0, 0.72, 0.25], [0, 1.05, 0.23]
  ];
  // Contorno que o jogador não atravessa (quando não está segurando): [x0, z0, x1, z1] locais
  const BLOCK_RECTS = [
    [-0.50, -0.54, 0.50, 0.46], // caçamba + rodas
    [-0.25, 0.46, 0.25, 1.14]   // varais (até as mãos: quem acabou de soltar não fica preso dentro)
  ];

  // Física (massa 1 = carroça vazia)
  const MASS_FWD = 1.0;      // rolar para frente/trás é leve
  const MASS_SIDE = 9.0;     // de lado as rodas arrastam
  const INERTIA = 0.8;       // parada, a ponta dos varais no chão segura o giro
  const ROLL_DRAG = 1.5;     // rolando solta: embalo de ~1 a 2 tiles
  const DRY_FRICTION = 0.32; // atrito seco que faz ela parar de vez
  const SPIN_DRY = 0.8;
  const SIDE_DRAG = 16.0;
  const SPIN_DRAG = 8.0;
  const PUSH_FORCE = 16;     // força do empurrão com o corpo
  const PUSH_EFF = 0.92;     // a carroça anda um tiquinho mais devagar que o corpo: o jogador sente o peso
  const RESTITUTION = 0.22;  // quique ao bater
  const HELD_SPEED_MUL = 0.74;
  const TURN_RATE = 2.6;     // giro máximo segurando (rad/s)
  const TURN_GAIN = 7.5;
  const GRAB_DIST = 1.0;     // distância máxima até o lugar de segurar os varais
  const STEP_LEN = 0.1;      // passo da varredura de colisão
  const PLAYER_BODY_R = 0.2; // o jogador como obstáculo da carroça solta
  const CARGO_SLOTS = 6;     // 6 espaços na caçamba (2 colunas × 3 fileiras)
  const SHIP_RANGE = 2.6;    // alcance da caçamba até a Caixa de Entregas
  const ITEMS = DATA.ITEMS || {};
  const TILES = DATA.TILES || {};

  // Na frente da casa da fazenda, logo abaixo da caixa de entregas, com os varais para o caminho
  const DEFAULT_POSE = { x: VX + 10.6, y: VY + 8.75, rot: Math.PI / 2 };

  const COLLIDE_OPTS = { npc: true, npcs: true }; // água conta como parede e moradores bloqueiam

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function wrapAngle(a) {
    const TAU = Math.PI * 2;
    a = ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
    return a;
  }

  function forward(rot) {
    return [-Math.sin(rot), Math.cos(rot)];
  }

  function rightOf(rot) {
    return [Math.cos(rot), Math.sin(rot)];
  }

  // Ponto local (lx à direita, lz para os varais) -> mundo
  function toWorld(x, y, rot, lx, lz) {
    const c = Math.cos(rot), s = Math.sin(rot);
    return [x + lx * c - lz * s, y + lx * s + lz * c];
  }

  // Mundo -> local
  function toLocal(cart, wx, wy) {
    const dx = wx - cart.x, dy = wy - cart.y;
    const c = Math.cos(cart.rot), s = Math.sin(cart.rot);
    return [dx * c + dy * s, -dx * s + dy * c];
  }

  function createCargoArray() {
    return new Array(CARGO_SLOTS).fill(null);
  }

  function createCart(pose = DEFAULT_POSE) {
    return {
      x: pose.x,
      y: pose.y,
      rot: pose.rot,
      vx: 0,
      vy: 0,
      w: 0,
      spinL: 0,
      spinR: 0,
      odo: 0,
      cargo: createCargoArray()
    };
  }

  // Saves antigos ganham a carroça; números estragados e slots inválidos voltam ao padrão
  function ensureCart(state) {
    let c = state.cart;
    if (!c || typeof c !== 'object' || !Number.isFinite(c.x) || !Number.isFinite(c.y)) {
      c = state.cart = createCart();
    }
    if (!Number.isFinite(c.rot)) c.rot = DEFAULT_POSE.rot;
    for (const k of ['vx', 'vy', 'w', 'spinL', 'spinR', 'odo']) {
      if (!Number.isFinite(c[k])) c[k] = 0;
    }
    const cargo = createCargoArray();
    if (Array.isArray(c.cargo)) {
      for (let i = 0; i < CARGO_SLOTS && i < c.cargo.length; i++) {
        const entry = c.cargo[i];
        if (!entry || typeof entry !== 'object') continue;
        const def = ITEMS[entry.id];
        const qty = Math.floor(entry.qty);
        if (!def || def.category === 'tool' || !Number.isFinite(qty) || qty <= 0) continue;
        cargo[i] = { id: def.id, qty, quality: entry.quality > 0 ? 1 : 0 };
      }
    }
    c.cargo = cargo;
    return c;
  }

  // -------------------- COLISÃO --------------------

  function bodyCircles(x, y, rot) {
    return BODY_CIRCLES.map(([lx, lz, r]) => {
      const [wx, wy] = toWorld(x, y, rot, lx, lz);
      return { x: wx, y: wy, r };
    });
  }

  // Círculo (px, py, pr) encostando nos círculos de colisão da carroça
  function overlapsBody(cart, px, py, pr) {
    for (const [lx, lz, r] of BODY_CIRCLES) {
      const [wx, wy] = toWorld(cart.x, cart.y, cart.rot, lx, lz);
      if (Math.hypot(px - wx, py - wy) < r + pr) return true;
    }
    return false;
  }

  // Maior penetração da carroça (na pose dada) contra o mapa, moradores e formas extras
  function posePenetration(state, x, y, rot, extraShapes = null) {
    const opts = extraShapes ? { npc: true, npcs: true, extraShapes } : COLLIDE_OPTS;
    let best = null;
    for (const [lx, lz, r] of BODY_CIRCLES) {
      const [wx, wy] = toWorld(x, y, rot, lx, lz);
      const p = STATE.deepestPenetration(state, wx, wy, r, opts);
      if (p && (!best || p.depth > best.depth)) best = p;
    }
    return best;
  }

  // Empurra a pose para fora do que ela estiver encostando (só translação)
  function resolvePose(state, x, y, rot, extraShapes) {
    let nx = 0, ny = 0, touched = false;
    for (let i = 0; i < 8; i++) {
      const p = posePenetration(state, x, y, rot, extraShapes);
      if (!p) return { x, y, ok: true, normal: touched ? [nx, ny] : null };
      x += p.nx * (p.depth + 1e-4);
      y += p.ny * (p.depth + 1e-4);
      nx += p.nx;
      ny += p.ny;
      touched = true;
    }
    const ok = !posePenetration(state, x, y, rot, extraShapes);
    return { x, y, ok, normal: touched ? [nx, ny] : null };
  }

  // Leva a carroça até a pose alvo em passos curtos, deslizando em paredes e troncos (nunca atravessa)
  function sweepPose(state, cart, tx, ty, trot, extraShapes = null) {
    const dx = tx - cart.x, dy = ty - cart.y;
    const dr = wrapAngle(trot - cart.rot);
    // 1.3 = maior braço (ponta dos varais): quanto um giro desloca a carroça
    const steps = Math.max(1, Math.ceil(Math.max(Math.hypot(dx, dy), Math.abs(dr) * 1.3) / STEP_LEN));
    const sx = dx / steps, sy = dy / steps, sr = dr / steps;
    let x = cart.x, y = cart.y, rot = cart.rot;
    let normal = null;
    let rotBlocked = false;
    for (let i = 0; i < steps; i++) {
      const full = resolvePose(state, x + sx, y + sy, rot + sr, extraShapes);
      if (full.ok && Math.hypot(full.x - (x + sx), full.y - (y + sy)) < STEP_LEN * 2.5) {
        if (full.normal) normal = full.normal;
        x = full.x;
        y = full.y;
        rot += sr;
        continue;
      }
      // Giro travado numa quina: tenta só andar
      rotBlocked = rotBlocked || Math.abs(sr) > 1e-6;
      const move = resolvePose(state, x + sx, y + sy, rot, extraShapes);
      if (move.ok && Math.hypot(move.x - (x + sx), move.y - (y + sy)) < STEP_LEN * 2.5) {
        normal = move.normal || full.normal || normal;
        x = move.x;
        y = move.y;
        continue;
      }
      normal = full.normal || move.normal || normal || [-sx, -sy];
      break;
    }
    if (normal) {
      const len = Math.hypot(normal[0], normal[1]);
      normal = len > 1e-9 ? [normal[0] / len, normal[1] / len] : null;
    }
    return { x, y, rot: wrapAngle(rot), normal, rotBlocked };
  }

  // Aplica a nova pose girando cada roda pelo quanto ela andou na direção dos varais
  function applyPose(cart, nx, ny, nrot) {
    const mid = cart.rot + wrapAngle(nrot - cart.rot) * 0.5;
    const f = forward(mid), r = rightOf(mid);
    const [l0x, l0y] = toWorld(cart.x, cart.y, cart.rot, -GEOM.track, 0);
    const [l1x, l1y] = toWorld(nx, ny, nrot, -GEOM.track, 0);
    const [r0x, r0y] = toWorld(cart.x, cart.y, cart.rot, GEOM.track, 0);
    const [r1x, r1y] = toWorld(nx, ny, nrot, GEOM.track, 0);
    const rollL = (l1x - l0x) * f[0] + (l1y - l0y) * f[1];
    const rollR = (r1x - r0x) * f[0] + (r1y - r0y) * f[1];
    const TAU = Math.PI * 2;
    cart.spinL = (cart.spinL + rollL / GEOM.wheelR) % TAU;
    cart.spinR = (cart.spinR + rollR / GEOM.wheelR) % TAU;
    const mx = nx - cart.x, my = ny - cart.y;
    const dist = Math.hypot(mx, my);
    cart.odo = (cart.odo + dist) % 1000;
    cart.x = nx;
    cart.y = ny;
    cart.rot = wrapAngle(nrot);
    return { dist, roll: (rollL + rollR) * 0.5, skid: Math.abs(mx * r[0] + my * r[1]) };
  }

  // Quica no obstáculo: tira a velocidade que entra nele (e devolve um pouco)
  function bounce(cart, normal) {
    if (!normal) return 0;
    const vn = cart.vx * normal[0] + cart.vy * normal[1];
    if (vn >= 0) return 0;
    cart.vx -= (1 + RESTITUTION) * vn * normal[0];
    cart.vy -= (1 + RESTITUTION) * vn * normal[1];
    cart.w *= 0.6;
    return -vn;
  }

  // -------------------- SOLTA: embalo, atrito e empurrão com o corpo --------------------

  function isMoving(cart) {
    return Math.abs(cart.vx) + Math.abs(cart.vy) > 1e-4 || Math.abs(cart.w) > 1e-4;
  }

  function speedOf(cart) {
    return Math.hypot(cart.vx, cart.vy);
  }

  // Um passo de física da carroça solta. opts.player = { x, y } faz o jogador ser obstáculo.
  function stepFree(state, cart, dt, opts = {}) {
    if (!(dt > 0)) return { impact: 0, dist: 0, roll: 0, skid: 0 };
    const f = forward(cart.rot), r = rightOf(cart.rot);
    let vf = cart.vx * f[0] + cart.vy * f[1];
    let vl = cart.vx * r[0] + cart.vy * r[1];
    vf *= Math.exp(-ROLL_DRAG * dt);
    vl *= Math.exp(-SIDE_DRAG * dt);
    const dry = DRY_FRICTION * dt;
    vf = Math.abs(vf) <= dry ? 0 : vf - Math.sign(vf) * dry;
    vl = Math.abs(vl) <= dry ? 0 : vl - Math.sign(vl) * dry;
    let w = cart.w * Math.exp(-SPIN_DRAG * dt);
    w = Math.abs(w) <= SPIN_DRY * dt ? 0 : w - Math.sign(w) * SPIN_DRY * dt;
    cart.vx = f[0] * vf + r[0] * vl;
    cart.vy = f[1] * vf + r[1] * vl;
    cart.w = w;
    if (!isMoving(cart)) return { impact: 0, dist: 0, roll: 0, skid: 0 };

    // O jogador bloqueia a carroça solta — menos quando ainda está entre os varais (acabou de soltar)
    const pl = opts.player;
    const extra = pl && !overlapsBody(cart, pl.x, pl.y, PLAYER_BODY_R)
      ? [{ x: pl.x, y: pl.y, r: PLAYER_BODY_R }]
      : null;
    const res = sweepPose(state, cart, cart.x + cart.vx * dt, cart.y + cart.vy * dt, cart.rot + cart.w * dt, extra);
    const mv = applyPose(cart, res.x, res.y, res.rot);
    const impact = bounce(cart, res.normal);
    if (res.rotBlocked) cart.w *= 0.3;
    return { impact, dist: mv.dist, roll: mv.roll, skid: mv.skid };
  }

  // Contorno da carroça no mundo (bloqueia o jogador quando ele não está segurando)
  function getBlockShapes(cart) {
    return BLOCK_RECTS.map(([x0, z0, x1, z1]) => {
      const a = toWorld(cart.x, cart.y, cart.rot, x0, z0);
      const b = toWorld(cart.x, cart.y, cart.rot, x1, z0);
      const c = toWorld(cart.x, cart.y, cart.rot, x1, z1);
      const d = toWorld(cart.x, cart.y, cart.rot, x0, z1);
      return { poly: [a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]] };
    });
  }

  // O corpo (círculo em bx, by de raio br) quer andar (mdx, mdy) neste quadro: se vai encostar na
  // carroça, empurra no ponto de contato. Devolve null se não encostou.
  function pushByBody(state, cart, bx, by, br, mdx, mdy, dt) {
    if (!(dt > 0)) return null;
    const qx = bx + mdx, qy = by + mdy;
    let best = null;
    for (const shape of getBlockShapes(cart)) {
      const p = STATE.shapePenetration(shape, qx, qy, br);
      if (p && (!best || p.depth > best.depth)) best = p;
    }
    if (!best) return null;
    const dirX = -best.nx, dirY = -best.ny; // do corpo para dentro da carroça
    const bodySpeed = (mdx * dirX + mdy * dirY) / dt;
    if (bodySpeed <= 0.05) return null;
    const cx = qx + dirX * br, cy = qy + dirY * br; // ponto de contato
    const rx = cx - cart.x, ry = cy - cart.y;
    const vRel = (cart.vx - cart.w * ry) * dirX + (cart.vy + cart.w * rx) * dirY;
    const target = bodySpeed * PUSH_EFF;
    if (vRel >= target) return null;
    const f = forward(cart.rot), r = rightOf(cart.rot);
    const df = dirX * f[0] + dirY * f[1];
    const dl = dirX * r[0] + dirY * r[1];
    const rCross = rx * dirY - ry * dirX;
    const loadW = cargoWeightFactor(cart);
    const massFwd = MASS_FWD * (1 + loadW * 0.45);
    const inertia = INERTIA * (1 + loadW * 0.35);
    const k = (df * df) / massFwd + (dl * dl) / MASS_SIDE + (rCross * rCross) / inertia;
    const J = Math.min((target - vRel) / k, PUSH_FORCE * dt);
    const dvf = (J * df) / massFwd;
    const dvl = (J * dl) / MASS_SIDE;
    cart.vx += f[0] * dvf + r[0] * dvl;
    cart.vy += f[1] * dvf + r[1] * dvl;
    cart.w += (J * rCross) / inertia;
    return { impulse: J, x: cx, y: cy };
  }

  // -------------------- SEGURANDO OS VARAIS --------------------

  // Onde o jogador fica para segurar
  function gripPoint(cart) {
    return toWorld(cart.x, cart.y, cart.rot, 0, GEOM.holdZ);
  }

  // Eixo da carroça para o jogador em (px, py) segurando com o giro rot
  function axleForHolder(px, py, rot) {
    const f = forward(rot);
    return [px - f[0] * GEOM.holdZ, py - f[1] * GEOM.holdZ];
  }

  // Giro da carroça para quem olha na direção `yaw` da câmera (varais apontando para o jogador)
  function rotForYaw(yaw) {
    return wrapAngle(yaw);
  }

  function canGrab(cart, px, py) {
    const [gx, gy] = gripPoint(cart);
    return Math.hypot(px - gx, py - gy) <= GRAB_DIST;
  }

  // Pega os varais: devolve onde o jogador deve ficar (ou o motivo de não dar)
  function grab(state, cart, px, py) {
    const [gx, gy] = gripPoint(cart);
    if (Math.hypot(px - gx, py - gy) > GRAB_DIST) return { ok: false, reason: 'far' };
    const p = STATE.moveCircle(state, px, py, gx - px, gy - py, STATE.PLAYER_RADIUS, { npcs: true });
    if (Math.hypot(p.x - gx, p.y - gy) > 0.06) return { ok: false, reason: 'blocked' };
    cart.vx = 0;
    cart.vy = 0;
    cart.w = 0;
    return { ok: true, x: gx, y: gy };
  }

  // Um quadro segurando: o jogador já andou até (px, py) e olha para `yaw`.
  // A carroça vai atrás (girando com peso), desliza no que encostar e, se travar, segura o jogador.
  // Devolve a posição final do jogador e a força da batida (0 = nada).
  function stepHeld(state, cart, px, py, yaw, dt) {
    const prev = { x: cart.x, y: cart.y, rot: cart.rot };
    const turnRate = getHeldTurnRate(cart);
    const diff = wrapAngle(rotForYaw(yaw) - cart.rot);
    let dr = clamp(diff * TURN_GAIN, -turnRate, turnRate) * dt;
    if (Math.abs(dr) > Math.abs(diff)) dr = diff;
    const nrot = cart.rot + dr;
    const [tx, ty] = axleForHolder(px, py, nrot);
    const res = sweepPose(state, cart, tx, ty, nrot);

    // O jogador acompanha os varais
    const [gx, gy] = toWorld(res.x, res.y, res.rot, 0, GEOM.holdZ);
    let pose = res;
    let player = STATE.moveCircle(state, px, py, gx - px, gy - py, STATE.PLAYER_RADIUS, { npcs: true });
    if (Math.hypot(player.x - gx, player.y - gy) > 0.04) {
      // O jogador não coube onde os varais ficaram: a carroça se ajusta a ele (sem girar, se preciso)
      const tries = [res.rot, prev.rot];
      pose = null;
      for (const rot of tries) {
        const [ax, ay] = axleForHolder(player.x, player.y, rot);
        if (!posePenetration(state, ax, ay, rot)) {
          pose = { x: ax, y: ay, rot, normal: res.normal };
          break;
        }
      }
      if (!pose) {
        // Nada encaixa: fica tudo como estava no quadro anterior
        pose = { x: prev.x, y: prev.y, rot: prev.rot, normal: res.normal };
        [player.x, player.y] = toWorld(prev.x, prev.y, prev.rot, 0, GEOM.holdZ);
      }
    }

    const mv = applyPose(cart, pose.x, pose.y, pose.rot);
    // Velocidade (suavizada) para o embalo ao soltar, a poeira e o barulho das rodas
    if (dt > 0) {
      const k = Math.min(1, dt * 14);
      cart.vx += ((cart.x - prev.x) / dt - cart.vx) * k;
      cart.vy += ((cart.y - prev.y) / dt - cart.vy) * k;
      cart.w += (wrapAngle(cart.rot - prev.rot) / dt - cart.w) * k;
    }
    // Batida: quanto a carroça queria entrar no obstáculo
    let impact = 0;
    if (res.normal && dt > 0) {
      const wantX = (tx - prev.x) / dt, wantY = (ty - prev.y) / dt;
      impact = Math.max(0, -(wantX * res.normal[0] + wantY * res.normal[1]));
    }
    return { px: player.x, py: player.y, impact, dist: mv.dist, roll: mv.roll, skid: mv.skid };
  }

  // Ao soltar, os varais vão ao chão: a carroça perde quase todo o embalo de lado e de giro.
  // O que vinha na direção do jogador (puxando) ele segura com o corpo; empurrando, ela segue rolando.
  function release(cart) {
    const f = forward(cart.rot);
    const vf = Math.min(0, cart.vx * f[0] + cart.vy * f[1]);
    cart.vx = f[0] * vf * 0.8;
    cart.vy = f[1] * vf * 0.8;
    cart.w *= 0.3;
  }

  // -------------------- ENCAIXE NO MUNDO --------------------

  // Primeiro lugar livre em espiral a partir de (x, y), testando alguns giros
  function findFreeSpot(state, x, y, rot, maxRadius = 8) {
    const rots = [rot, rot + Math.PI / 2, rot + Math.PI, rot - Math.PI / 2];
    for (let rad = 0; rad <= maxRadius; rad += 0.5) {
      const n = rad === 0 ? 1 : Math.ceil(rad * 8);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const cx = x + Math.cos(a) * rad, cy = y + Math.sin(a) * rad;
        for (const r of rots) {
          if (!posePenetration(state, cx, cy, r)) return { x: cx, y: cy, rot: wrapAngle(r) };
        }
      }
    }
    return null;
  }

  // Carroça encostada/dentro de algo (save antigo, construção nova em cima dela): sai para o lado ou
  // muda de lugar. Devolve true se mexeu.
  function settleCart(state, cart) {
    if (!posePenetration(state, cart.x, cart.y, cart.rot)) return false;
    const r = resolvePose(state, cart.x, cart.y, cart.rot);
    if (r.ok && Math.hypot(r.x - cart.x, r.y - cart.y) < 1.2) {
      cart.x = r.x;
      cart.y = r.y;
    } else {
      const spot = findFreeSpot(state, cart.x, cart.y, cart.rot) ||
        findFreeSpot(state, DEFAULT_POSE.x, DEFAULT_POSE.y, DEFAULT_POSE.rot, 12);
      if (!spot) return false;
      cart.x = spot.x;
      cart.y = spot.y;
      cart.rot = spot.rot;
    }
    cart.vx = 0;
    cart.vy = 0;
    cart.w = 0;
    return true;
  }

  // Ponto dentro (ou a `pad` de distância) do contorno da carroça: bichos e moradores desviam
  function isPointInCart(cart, x, y, pad = 0) {
    if (!cart) return false;
    const [lx, lz] = toLocal(cart, x, y);
    for (const [x0, z0, x1, z1] of BLOCK_RECTS) {
      if (lx >= x0 - pad && lx <= x1 + pad && lz >= z0 - pad && lz <= z1 + pad) return true;
    }
    return false;
  }

  // -------------------- CARGA NA CAÇAMBA & ENTREGA --------------------

  function cargoWeightFactor(cart) {
    const cargo = cart && Array.isArray(cart.cargo) ? cart.cargo : null;
    if (!cargo) return 0;
    let slotsUsed = 0;
    let totalQty = 0;
    for (const slot of cargo) {
      if (slot && slot.qty > 0) {
        slotsUsed++;
        totalQty += slot.qty;
      }
    }
    if (!slotsUsed) return 0;
    return clamp((slotsUsed / CARGO_SLOTS) * 0.7 + Math.min(1, totalQty / 24) * 0.3, 0, 1);
  }

  function getHeldSpeedMul(cart) {
    return HELD_SPEED_MUL * (1 - cargoWeightFactor(cart) * 0.11);
  }

  function getHeldTurnRate(cart) {
    return TURN_RATE * (1 - cargoWeightFactor(cart) * 0.14);
  }

  function canCarryItem(itemId) {
    const def = ITEMS[itemId];
    return !!(def && def.category !== 'tool');
  }

  function getCargoStats(state, cart = state && state.cart) {
    const cargo = cart && Array.isArray(cart.cargo) ? cart.cargo : [];
    let slotsUsed = 0;
    let totalQty = 0;
    let shippableSlots = 0;
    let shippableQty = 0;
    let totalGold = 0;
    for (const slot of cargo) {
      if (!slot || slot.qty <= 0 || !ITEMS[slot.id]) continue;
      slotsUsed++;
      totalQty += slot.qty;
      if (STATE.isShippableItem(slot.id)) {
        shippableSlots++;
        shippableQty += slot.qty;
        if (state) {
          totalGold += STATE.getEffectiveSellPrice(state, slot.id, slot.quality || 0) * slot.qty;
        }
      }
    }
    return { slotsUsed, capacity: CARGO_SLOTS, totalQty, shippableSlots, shippableQty, totalGold };
  }

  function addCargoItem(state, itemId, qty = 1, quality = 0) {
    const cart = ensureCart(state);
    if (!canCarryItem(itemId) || !Number.isFinite(qty) || qty <= 0) {
      return { ok: false, reason: 'invalid', message: 'Este item não pode ir na caçamba.' };
    }
    const q = quality > 0 ? 1 : 0;
    const n = Math.floor(qty);
    let target = cart.cargo.findIndex((s) => s && s.id === itemId && (s.quality || 0) === q);
    if (target < 0) target = cart.cargo.findIndex((s) => !s);
    if (target < 0) {
      return { ok: false, reason: 'full', message: 'A caçamba da carroça está cheia!' };
    }
    if (cart.cargo[target]) cart.cargo[target].qty += n;
    else cart.cargo[target] = { id: itemId, qty: n, quality: q };
    return { ok: true, slotIndex: target, itemId, qty: n, quality: q };
  }

  function loadFromInventorySlot(state, invIndex, qty = null) {
    const slot = state && Array.isArray(state.inventory) ? state.inventory[invIndex] : null;
    if (!slot || slot.qty <= 0) return { ok: false, reason: 'empty', message: 'Nada selecionado para carregar.' };
    if (!canCarryItem(slot.id)) {
      return { ok: false, reason: 'tool', message: 'Ferramentas ficam com você!' };
    }
    const takeQty = qty === null ? slot.qty : Math.min(slot.qty, Math.max(1, Math.floor(qty)));
    const quality = slot.quality || 0;
    const added = addCargoItem(state, slot.id, takeQty, quality);
    if (!added.ok) return added;
    STATE.removeItemFromSlot(state, invIndex, takeQty);
    return { ok: true, itemId: slot.id, qty: takeQty, quality, slotIndex: added.slotIndex };
  }

  function unloadToInventorySlot(state, cargoIndex, qty = null) {
    const cart = ensureCart(state);
    const slot = cart.cargo[cargoIndex];
    if (!slot || slot.qty <= 0) return { ok: false, reason: 'empty' };
    const takeQty = qty === null ? slot.qty : Math.min(slot.qty, Math.max(1, Math.floor(qty)));
    const quality = slot.quality || 0;
    if (!STATE.addItem(state, slot.id, takeQty, quality)) {
      return { ok: false, reason: 'inventory_full', message: 'Mochila cheia!' };
    }
    slot.qty -= takeQty;
    if (slot.qty <= 0) cart.cargo[cargoIndex] = null;
    return { ok: true, itemId: slot.id, qty: takeQty, quality };
  }

  function unloadAllCargo(state) {
    const cart = ensureCart(state);
    let movedSlots = 0;
    let movedItems = 0;
    let blocked = false;
    for (let i = 0; i < cart.cargo.length; i++) {
      const slot = cart.cargo[i];
      if (!slot) continue;
      const res = unloadToInventorySlot(state, i);
      if (res.ok) {
        movedSlots++;
        movedItems += res.qty;
      } else if (res.reason === 'inventory_full') {
        blocked = true;
      }
    }
    if (!movedSlots) {
      return {
        ok: false,
        reason: blocked ? 'inventory_full' : 'empty',
        message: blocked ? 'Mochila cheia!' : 'A caçamba está vazia.'
      };
    }
    return { ok: true, movedSlots, movedItems, partial: blocked };
  }

  function isCartNearShippingBin(state, cart = state && state.cart, maxDist = SHIP_RANGE) {
    if (!state || !state.tiles || !cart) return null;
    const bedMid = toWorld(cart.x, cart.y, cart.rot, 0, (GEOM.bedZ0 + GEOM.bedZ1) * 0.5);
    const bedRear = toWorld(cart.x, cart.y, cart.rot, 0, GEOM.bedZ0);
    const cx = Math.round(cart.x), cy = Math.round(cart.y);
    const r = Math.ceil(maxDist) + 2;
    let best = null;
    for (let ty = Math.max(0, cy - r); ty <= Math.min(state.tiles.length - 1, cy + r); ty++) {
      const row = state.tiles[ty];
      for (let tx = Math.max(0, cx - r); tx <= Math.min(row.length - 1, cx + r); tx++) {
        if (row[tx] !== TILES.SHIPPING_BIN) continue;
        const d = Math.min(
          Math.hypot(cart.x - tx, cart.y - ty),
          Math.hypot(bedMid[0] - tx, bedMid[1] - ty),
          Math.hypot(bedRear[0] - tx, bedRear[1] - ty)
        );
        if (d <= maxDist && (!best || d < best.dist)) best = { tx, ty, dist: d };
      }
    }
    return best;
  }

  function shipCargo(state, opts = {}) {
    const cart = ensureCart(state);
    const nearBin = opts.skipRangeCheck ? isCartNearShippingBin(state, cart, 999) : isCartNearShippingBin(state, cart, opts.maxDist || SHIP_RANGE);
    if (!opts.skipRangeCheck && !nearBin) {
      return {
        ok: false,
        reason: 'far',
        message: 'Leve a carroça para perto da Caixa de Entregas para descarregar.'
      };
    }
    let slotsShipped = 0;
    let itemCount = 0;
    let totalGold = 0;
    let nonEmpty = 0;
    let keptCount = 0;
    const shipped = [];
    for (let i = 0; i < cart.cargo.length; i++) {
      const entry = cart.cargo[i];
      if (!entry || entry.qty <= 0) continue;
      nonEmpty++;
      const res = STATE.shipItemEntry(state, entry);
      if (res.ok) {
        slotsShipped++;
        itemCount += res.qty;
        totalGold += res.total;
        shipped.push(res);
        cart.cargo[i] = null;
      } else {
        keptCount++;
      }
    }
    if (!slotsShipped) {
      return {
        ok: false,
        reason: nonEmpty ? 'non_shippable' : 'empty',
        message: nonEmpty
          ? 'Os itens na caçamba não podem ser vendidos na Caixa de Entregas.'
          : 'A caçamba da carroça está vazia.'
      };
    }
    return { ok: true, slotsShipped, itemCount, totalGold, bin: nearBin, keptCount, shipped };
  }

  const exportsObj = {
    GEOM,
    BODY_CIRCLES,
    BLOCK_RECTS,
    DEFAULT_POSE,
    HELD_SPEED_MUL,
    TURN_RATE,
    GRAB_DIST,
    CARGO_SLOTS,
    SHIP_RANGE,
    wrapAngle,
    forward,
    rightOf,
    toWorld,
    toLocal,
    createCart,
    ensureCart,
    bodyCircles,
    posePenetration,
    sweepPose,
    stepFree,
    speedOf,
    isMoving,
    getBlockShapes,
    pushByBody,
    gripPoint,
    rotForYaw,
    canGrab,
    grab,
    stepHeld,
    release,
    findFreeSpot,
    settleCart,
    isPointInCart,
    cargoWeightFactor,
    getHeldSpeedMul,
    getHeldTurnRate,
    canCarryItem,
    getCargoStats,
    addCargoItem,
    loadFromInventorySlot,
    unloadToInventorySlot,
    unloadAllCargo,
    isCartNearShippingBin,
    shipCargo
  };

  if (isNode) {
    module.exports = exportsObj;
  } else {
    root.ValeDourado = root.ValeDourado || {};
    root.ValeDourado.CART = exportsObj;
  }
})(typeof window !== 'undefined' ? window : globalThis);
