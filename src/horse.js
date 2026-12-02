(function (root) {
  'use strict';

  // -------------------- CAVALO MONTÁVEL + ATRELAGEM DA CARROÇA --------------------
  // Lógica pura sobre `state.horse` (testável no Node). O renderer3d.js desenha o modelo 3D
  // inspirado em Pacotes/multiview_0..3_*.jpeg e o game.js liga montaria, galope e atrelagem.
  //
  // Convenção de coordenadas igual à carroça e ao renderer:
  //   F = forward(rot) = (-sen rot, cos rot)  (+Z local = frente / cabeça do cavalo)
  //   R = rightOf(rot) = (cos rot, sen rot)   (+X local = direita do cavalo)

  const isNode = typeof module !== 'undefined' && module.exports;
  const DATA = isNode ? require('./data') : root.ValeDourado.DATA;
  const STATE = isNode ? require('./state') : root.ValeDourado.STATE;
  const CART = isNode ? require('./cart') : root.ValeDourado.CART;

  const VX = DATA.VILLAGE_OFFSET_X || 0;
  const VY = DATA.VILLAGE_OFFSET_Y || 0;

  const GEOM = {
    bodyLen: 1.48,
    bodyHalfW: 0.34,
    saddleY: 1.04,
    riderSeatY: 0.78,
    riderEyeY: 1.82,
    hitchZ: -0.78,      // ponto de engate na traseira do cavalo (onde os varais se ligam)
    mountDist: 2.35,    // distância máxima para montar
    hitchDist: 3.35     // distância máxima entre cavalo e carroça para atrelar
  };

  // Cápsula de colisão (frente/peito e garupa): passa por pontes, trilhas e porteiras sem enroscar
  const BODY_CIRCLES = [
    [0, -0.32, 0.32],
    [0, 0.30, 0.32]
  ];
  const BLOCK_RECTS = [
    [-0.36, -0.68, 0.36, 0.64]
  ];

  // Velocidades (tiles/s) e curvas
  const WALK_SPEED = 6.8;
  const GALLOP_SPEED = 10.2;
  const REVERSE_SPEED = 3.2;
  const TURN_RATE = 4.6;
  const STEP_LEN = 0.12;
  const HITCH_ARM = CART && CART.GEOM ? CART.GEOM.handleZ + 0.16 : 1.32;

  // Ao lado do caminho em frente à casa, perto da carroça
  const DEFAULT_POSE = { x: VX + 8.5, y: VY + 9.2, rot: 0 };
  const COLLIDE_OPTS = { npc: true, npcs: true };

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function wrapAngle(a) {
    const TAU = Math.PI * 2;
    return (((a + Math.PI) % TAU) + TAU) % TAU - Math.PI;
  }

  function forward(rot) {
    return [-Math.sin(rot), Math.cos(rot)];
  }

  function rightOf(rot) {
    return [Math.cos(rot), Math.sin(rot)];
  }

  function toWorld(x, y, rot, lx, lz) {
    const c = Math.cos(rot), s = Math.sin(rot);
    return [x + lx * c - lz * s, y + lx * s + lz * c];
  }

  function toLocal(horse, wx, wy) {
    const dx = wx - horse.x, dy = wy - horse.y;
    const c = Math.cos(horse.rot), s = Math.sin(horse.rot);
    return [dx * c + dy * s, -dx * s + dy * c];
  }

  function createHorse(pose = DEFAULT_POSE) {
    return {
      name: 'Alazão',
      x: pose.x,
      y: pose.y,
      rot: pose.rot,
      vx: 0,
      vy: 0,
      speed: 0,
      gaitPhase: 0,
      hitched: false
    };
  }

  function ensureHorse(state) {
    let h = state.horse;
    if (!h || typeof h !== 'object' || !Number.isFinite(h.x) || !Number.isFinite(h.y)) {
      h = state.horse = createHorse();
    }
    if (!h.name || typeof h.name !== 'string') h.name = 'Alazão';
    if (!Number.isFinite(h.rot)) h.rot = DEFAULT_POSE.rot;
    for (const k of ['vx', 'vy', 'speed', 'gaitPhase']) {
      if (!Number.isFinite(h[k])) h[k] = 0;
    }
    h.hitched = !!h.hitched;
    return h;
  }

  function hitchPoint(horse) {
    return toWorld(horse.x, horse.y, horse.rot, 0, GEOM.hitchZ);
  }

  function getBlockShapes(horse) {
    return BLOCK_RECTS.map(([x0, z0, x1, z1]) => {
      const a = toWorld(horse.x, horse.y, horse.rot, x0, z0);
      const b = toWorld(horse.x, horse.y, horse.rot, x1, z0);
      const c = toWorld(horse.x, horse.y, horse.rot, x1, z1);
      const d = toWorld(horse.x, horse.y, horse.rot, x0, z1);
      return { poly: [a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]] };
    });
  }

  function isPointInHorse(horse, x, y, pad = 0) {
    if (!horse) return false;
    const [lx, lz] = toLocal(horse, x, y);
    for (const [x0, z0, x1, z1] of BLOCK_RECTS) {
      if (lx >= x0 - pad && lx <= x1 + pad && lz >= z0 - pad && lz <= z1 + pad) return true;
    }
    return false;
  }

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

  function resolvePose(state, x, y, rot, extraShapes = null) {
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

  function sweepPose(state, horse, tx, ty, trot, extraShapes = null) {
    const dx = tx - horse.x, dy = ty - horse.y;
    const dr = wrapAngle(trot - horse.rot);
    const steps = Math.max(1, Math.ceil(Math.max(Math.hypot(dx, dy), Math.abs(dr) * 0.7) / STEP_LEN));
    const sx = dx / steps, sy = dy / steps, sr = dr / steps;
    let x = horse.x, y = horse.y, rot = horse.rot;
    let blocked = false;
    for (let i = 0; i < steps; i++) {
      const full = resolvePose(state, x + sx, y + sy, rot + sr, extraShapes);
      if (full.ok && Math.hypot(full.x - (x + sx), full.y - (y + sy)) < STEP_LEN * 2.6) {
        x = full.x;
        y = full.y;
        rot += sr;
        continue;
      }
      const moveOnly = resolvePose(state, x + sx, y + sy, rot, extraShapes);
      if (moveOnly.ok && Math.hypot(moveOnly.x - (x + sx), moveOnly.y - (y + sy)) < STEP_LEN * 2.6) {
        x = moveOnly.x;
        y = moveOnly.y;
        blocked = true;
        continue;
      }
      blocked = true;
      break;
    }
    return { x, y, rot: wrapAngle(rot), blocked };
  }

  function findFreeSpot(state, x, y, rot, maxRadius = 8, extraShapes = null) {
    const rots = [rot, rot + Math.PI / 2, rot + Math.PI, rot - Math.PI / 2];
    for (let rad = 0; rad <= maxRadius; rad += 0.5) {
      const n = rad === 0 ? 1 : Math.ceil(rad * 8);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const cx = x + Math.cos(a) * rad, cy = y + Math.sin(a) * rad;
        for (const r of rots) {
          if (!posePenetration(state, cx, cy, r, extraShapes)) {
            return { x: cx, y: cy, rot: wrapAngle(r) };
          }
        }
      }
    }
    return null;
  }

  function settleHorse(state, horse = state && state.horse) {
    if (!horse) return false;
    const extra = state.cart && !horse.hitched && CART ? CART.getBlockShapes(state.cart) : null;
    if (!posePenetration(state, horse.x, horse.y, horse.rot, extra)) return false;
    const r = resolvePose(state, horse.x, horse.y, horse.rot, extra);
    if (r.ok && Math.hypot(r.x - horse.x, r.y - horse.y) < 1.3) {
      horse.x = r.x;
      horse.y = r.y;
    } else {
      const spot = findFreeSpot(state, horse.x, horse.y, horse.rot, 8, extra) ||
        findFreeSpot(state, DEFAULT_POSE.x, DEFAULT_POSE.y, DEFAULT_POSE.rot, 12, extra);
      if (!spot) return false;
      horse.x = spot.x;
      horse.y = spot.y;
      horse.rot = spot.rot;
    }
    horse.vx = 0;
    horse.vy = 0;
    horse.speed = 0;
    return true;
  }

  function canMount(horse, px, py) {
    if (!horse) return false;
    return Math.hypot(px - horse.x, py - horse.y) <= GEOM.mountDist;
  }

  function findDismountSpot(state, horse) {
    const extra = state.cart && CART ? CART.getBlockShapes(state.cart) : null;
    const offsets = [
      [-0.95, 0.05], [0.95, 0.05],
      [-1.25, 0.15], [1.25, 0.15],
      [0, 1.08], [0, -1.08],
      [-0.85, 0.75], [0.85, 0.75]
    ];
    for (const [lx, lz] of offsets) {
      const [wx, wy] = toWorld(horse.x, horse.y, horse.rot, lx, lz);
      if (!STATE.isCircleBlocked(state, wx, wy, STATE.PLAYER_RADIUS, { npcs: true, extraShapes: extra })) {
        return { x: wx, y: wy };
      }
    }
    return { x: horse.x, y: horse.y };
  }

  function getRideSpeed(cart, hitched, galloping) {
    const base = galloping ? GALLOP_SPEED : WALK_SPEED;
    if (!hitched || !cart || !CART) return base;
    const loadW = CART.cargoWeightFactor(cart);
    // Mesmo com a caçamba lotada, o cavalo puxa bem mais rápido que o jogador a pé!
    return base * (0.93 - loadW * 0.12);
  }

  // -------------------- ATRELAGEM DA CARROÇA NO CAVALO --------------------

  function canHitchCart(horse, cart) {
    if (!horse || !cart || !CART) return false;
    if (horse.hitched) return true;
    const [hx, hy] = hitchPoint(horse);
    const [gx, gy] = CART.gripPoint(cart);
    const dTip = Math.hypot(hx - gx, hy - gy);
    const dCenter = Math.hypot(horse.x - cart.x, horse.y - cart.y);
    return Math.min(dTip, dCenter) <= GEOM.hitchDist;
  }

  function hitchCart(state, horse = state && state.horse, cart = state && state.cart) {
    if (!horse || !cart || !CART) return { ok: false, reason: 'missing' };
    if (horse.hitched) return { ok: true, already: true };
    if (!canHitchCart(horse, cart)) {
      return { ok: false, reason: 'far', message: 'Aproxime o cavalo da carroça para atrelar.' };
    }
    const [hx, hy] = hitchPoint(horse);
    // Tenta alinhar a carroça atrás do engate (se o ângulo atual já couber, preserva o ângulo suave)
    const dx = hx - cart.x, dy = hy - cart.y;
    const naturalRot = Math.hypot(dx, dy) > 0.15 ? Math.atan2(-dx, dy) : horse.rot;
    const tries = [horse.rot, naturalRot, wrapAngle(horse.rot + 0.35), wrapAngle(horse.rot - 0.35)];
    for (const rot of tries) {
      const f = forward(rot);
      const ax = hx - f[0] * HITCH_ARM;
      const ay = hy - f[1] * HITCH_ARM;
      if (!CART.posePenetration(state, ax, ay, rot)) {
        cart.x = ax;
        cart.y = ay;
        cart.rot = wrapAngle(rot);
        cart.vx = 0;
        cart.vy = 0;
        cart.w = 0;
        horse.hitched = true;
        return { ok: true };
      }
    }
    return { ok: false, reason: 'blocked', message: 'Sem espaço atrás do cavalo para atrelar a carroça.' };
  }

  function unhitchCart(horse, cart) {
    if (!horse || !horse.hitched) return false;
    horse.hitched = false;
    if (cart) {
      cart.vx *= 0.25;
      cart.vy *= 0.25;
      cart.w = 0;
    }
    return true;
  }

  // Atualiza a carroça atrelada com cinemática de reboque articulado (os varais seguem o engate do cavalo)
  function stepHitchedCart(state, horse, cart, dt) {
    if (!horse || !horse.hitched || !cart || !CART) {
      return { impact: 0, dist: 0, roll: 0, skid: 0, hitched: false };
    }
    const prev = { x: cart.x, y: cart.y, rot: cart.rot };
    const [hx, hy] = hitchPoint(horse);
    const toHitchX = hx - cart.x;
    const toHitchY = hy - cart.y;
    const distH = Math.hypot(toHitchX, toHitchY);
    let targetRot = distH > 0.05 ? Math.atan2(-toHitchX, toHitchY) : horse.rot;
    // Limita o ângulo de articulação em ~72° para os varais nunca atravessarem o corpo do cavalo
    const rel = wrapAngle(targetRot - horse.rot);
    const clampedRel = clamp(rel, -1.25, 1.25);
    targetRot = wrapAngle(horse.rot + clampedRel);

    const f = forward(targetRot);
    const tx = hx - f[0] * HITCH_ARM;
    const ty = hy - f[1] * HITCH_ARM;

    const res = CART.sweepPose(state, cart, tx, ty, targetRot);
    // Calcula giro das rodas e aplica pose
    const mid = cart.rot + wrapAngle(res.rot - cart.rot) * 0.5;
    const mf = forward(mid), mr = rightOf(mid);
    const [l0x, l0y] = CART.toWorld(cart.x, cart.y, cart.rot, -CART.GEOM.track, 0);
    const [l1x, l1y] = CART.toWorld(res.x, res.y, res.rot, -CART.GEOM.track, 0);
    const [r0x, r0y] = CART.toWorld(cart.x, cart.y, cart.rot, CART.GEOM.track, 0);
    const [r1x, r1y] = CART.toWorld(res.x, res.y, res.rot, CART.GEOM.track, 0);
    const rollL = (l1x - l0x) * mf[0] + (l1y - l0y) * mf[1];
    const rollR = (r1x - r0x) * mf[0] + (r1y - r0y) * mf[1];
    const TAU = Math.PI * 2;
    cart.spinL = (cart.spinL + rollL / CART.GEOM.wheelR) % TAU;
    cart.spinR = (cart.spinR + rollR / CART.GEOM.wheelR) % TAU;
    const mx = res.x - cart.x, my = res.y - cart.y;
    const dist = Math.hypot(mx, my);
    cart.odo = (cart.odo + dist) % 1000;
    cart.x = res.x;
    cart.y = res.y;
    cart.rot = wrapAngle(res.rot);

    if (dt > 0) {
      const k = Math.min(1, dt * 14);
      cart.vx += ((cart.x - prev.x) / dt - cart.vx) * k;
      cart.vy += ((cart.y - prev.y) / dt - cart.vy) * k;
      cart.w += (wrapAngle(cart.rot - prev.rot) / dt - cart.w) * k;
    }

    // Se a carroça ficou presa muito longe do engate, puxa o cavalo de volta para não esticar o engate
    const [tipX, tipY] = CART.toWorld(cart.x, cart.y, cart.rot, 0, HITCH_ARM);
    const stretch = Math.hypot(hx - tipX, hy - tipY);
    let impact = 0;
    if (res.normal && dt > 0) {
      const wantX = (tx - prev.x) / dt, wantY = (ty - prev.y) / dt;
      impact = Math.max(0, -(wantX * res.normal[0] + wantY * res.normal[1]));
    }
    return {
      impact,
      dist,
      roll: (rollL + rollR) * 0.5,
      skid: Math.abs(mx * mr[0] + my * mr[1]),
      stretch,
      hitched: true
    };
  }

  // Um passo de cavalgada: recebe direção desejada no mundo (wx, wy), se está galopando e dt
  function stepMounted(state, horse, input, dt) {
    if (!horse || !(dt > 0)) return { dist: 0, speed: 0, blocked: false, cartRes: null };
    const cart = state.cart;
    const prevX = horse.x, prevY = horse.y, prevRot = horse.rot;
    const wx = input.wx || 0;
    const wy = input.wy || 0;
    const moveMag = Math.hypot(wx, wy);
    const galloping = !!input.gallop && moveMag > 0.1;
    const reverse = !!input.reverse && moveMag > 0.1;

    let targetRot = horse.rot;
    if (moveMag > 0.05) {
      const dirX = reverse ? -wx : wx;
      const dirY = reverse ? -wy : wy;
      targetRot = Math.atan2(-dirX, dirY);
    } else if (Number.isFinite(input.aimYaw)) {
      targetRot = wrapAngle(input.aimYaw + Math.PI);
    }

    const diff = wrapAngle(targetRot - horse.rot);
    const maxTurn = TURN_RATE * (galloping ? 0.85 : 1.0) * dt;
    const dr = clamp(diff * 8.0 * dt, -maxTurn, maxTurn);
    const nextRot = wrapAngle(horse.rot + (Math.abs(dr) > Math.abs(diff) ? diff : dr));

    const maxSpd = reverse
      ? REVERSE_SPEED
      : getRideSpeed(cart, horse.hitched, galloping);
    const targetVx = moveMag > 0.05 ? (wx / moveMag) * maxSpd : 0;
    const targetVy = moveMag > 0.05 ? (wy / moveMag) * maxSpd : 0;
    const accel = moveMag > 0.05 ? 9.5 : 12.0;
    const k = Math.min(1, dt * accel);
    horse.vx += (targetVx - horse.vx) * k;
    horse.vy += (targetVy - horse.vy) * k;
    if (Math.hypot(horse.vx, horse.vy) < 0.04 && moveMag <= 0.05) {
      horse.vx = 0;
      horse.vy = 0;
    }

    const extra = cart && !horse.hitched && CART ? CART.getBlockShapes(cart) : null;
    const res = sweepPose(state, horse, horse.x + horse.vx * dt, horse.y + horse.vy * dt, nextRot, extra);
    horse.x = res.x;
    horse.y = res.y;
    horse.rot = res.rot;

    let cartRes = null;
    if (horse.hitched && cart && CART) {
      cartRes = stepHitchedCart(state, horse, cart, dt);
      // Carroça trancou num obstáculo rígido: impede o cavalo de ir longe demais do engate
      if (cartRes.stretch > 0.42) {
        horse.x = prevX;
        horse.y = prevY;
        horse.rot = prevRot;
        horse.vx *= 0.2;
        horse.vy *= 0.2;
        res.blocked = true;
      }
    }

    const dist = Math.hypot(horse.x - prevX, horse.y - prevY);
    horse.speed = dt > 0 ? dist / dt : 0;
    if (horse.speed > 0.15) {
      horse.gaitPhase = (horse.gaitPhase + dist * (galloping ? 3.2 : 2.6)) % (Math.PI * 200);
    }
    return { dist, speed: horse.speed, galloping: galloping && horse.speed > 5.5, blocked: res.blocked, cartRes };
  }

  function stepIdle(horse, dt) {
    if (!horse || !(dt > 0)) return;
    horse.vx *= Math.exp(-10 * dt);
    horse.vy *= Math.exp(-10 * dt);
    horse.speed = Math.hypot(horse.vx, horse.vy);
    if (horse.speed < 0.03) {
      horse.vx = 0;
      horse.vy = 0;
      horse.speed = 0;
    }
  }

  const exportsObj = {
    GEOM,
    BODY_CIRCLES,
    BLOCK_RECTS,
    DEFAULT_POSE,
    WALK_SPEED,
    GALLOP_SPEED,
    HITCH_ARM,
    wrapAngle,
    forward,
    rightOf,
    toWorld,
    toLocal,
    createHorse,
    ensureHorse,
    hitchPoint,
    getBlockShapes,
    isPointInHorse,
    posePenetration,
    sweepPose,
    findFreeSpot,
    settleHorse,
    canMount,
    findDismountSpot,
    getRideSpeed,
    canHitchCart,
    hitchCart,
    unhitchCart,
    stepHitchedCart,
    stepMounted,
    stepIdle
  };

  if (isNode) {
    module.exports = exportsObj;
  } else {
    root.ValeDourado = root.ValeDourado || {};
    root.ValeDourado.HORSE = exportsObj;
  }
})(typeof window !== 'undefined' ? window : globalThis);

