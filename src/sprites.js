(function (root) {
  'use strict';

  const { TILE_SIZE, TILES, CROPS, ITEMS } = root.ValeDourado.DATA;
  const DATA_FURNITURE = root.ValeDourado.DATA.FURNITURE_TILES;
  const S = TILE_SIZE; // 48px nativo por tile

  const SEASON_PALETTES = {
    Primavera: {
      grassBase: '#5da642',
      grassLight: '#73bd51',
      grassDark: '#478731',
      dirtBase: '#b58450',
      dirtLight: '#c99862',
      dirtDark: '#8f6336',
      treeDeep: '#1d5422',
      treeMid: '#2f7a32',
      treeTop: '#4da343',
      treeBlossom: '#f7b2cd',
      waterShallow: '#3989ba',
      waterDeep: '#225f8f',
      foam: 'rgba(225, 246, 255, 0.52)'
    },
    Verão: {
      grassBase: '#4c9437',
      grassLight: '#63ad47',
      grassDark: '#387526',
      dirtBase: '#ba874f',
      dirtLight: '#cf9d63',
      dirtDark: '#916434',
      treeDeep: '#17471d',
      treeMid: '#266929',
      treeTop: '#40943b',
      treeBlossom: '#77c75b',
      waterShallow: '#2f7fb3',
      waterDeep: '#1c5382',
      foam: 'rgba(220, 245, 255, 0.48)'
    },
    Outono: {
      grassBase: '#a8843c',
      grassLight: '#bf9b4d',
      grassDark: '#856529',
      dirtBase: '#a3774a',
      dirtLight: '#b88b5b',
      dirtDark: '#7d5732',
      treeDeep: '#873316',
      treeMid: '#ba4f1f',
      treeTop: '#e0862b',
      treeBlossom: '#f2ba3d',
      waterShallow: '#386f99',
      waterDeep: '#244e70',
      foam: 'rgba(225, 240, 250, 0.45)'
    },
    Inverno: {
      grassBase: '#cfe0eb',
      grassLight: '#e8f2f7',
      grassDark: '#abc2d4',
      dirtBase: '#9e8f82',
      dirtLight: '#b3a497',
      dirtDark: '#7a6c60',
      treeDeep: '#456b80',
      treeMid: '#648fa6',
      treeTop: '#92bacf',
      treeBlossom: '#f2f8fc',
      waterShallow: '#487da3',
      waterDeep: '#2e597a',
      foam: 'rgba(240, 250, 255, 0.6)'
    }
  };

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function makeRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function fillRoundRect(ctx, x, y, w, h, r, fill, stroke = null, lw = 1.5) {
    roundRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
  }

  function fillCircle(ctx, cx, cy, r, fill, stroke = null, lw = 1.5) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
  }

  function fillEllipse(ctx, cx, cy, rx, ry, fill, stroke = null, lw = 1.5) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
  }

  // -------------------- CACHE DE TEXTURAS NATURAIS --------------------

  const tileCache = new Map();
  const propCache = new Map();
  const iconCache = new Map();

  function getCachedTile(key, builder) {
    if (tileCache.has(key)) return tileCache.get(key);
    const c = makeCanvas(S, S);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    builder(ctx);
    tileCache.set(key, c);
    return c;
  }

  function buildGrassTexture(ctx, pal, variant, withFlowers, season) {
    const rng = makeRng(10007 + variant * 7919 + season.length * 131);
    ctx.fillStyle = pal.grassBase;
    ctx.fillRect(0, 0, S, S);

    // Manchas orgânicas sutis (mottling natural do solo/gramado)
    for (let i = 0; i < 14; i++) {
      const mx = rng() * S;
      const my = rng() * S;
      const mr = 5 + rng() * 11;
      const grad = ctx.createRadialGradient(mx, my, 1, mx, my, mr);
      const col = rng() < 0.5 ? pal.grassLight : pal.grassDark;
      grad.addColorStop(0, col);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Folhinhas de grama e trevos com leve sombra
    for (let i = 0; i < 11; i++) {
      const bx = 4 + rng() * (S - 8);
      const by = 8 + rng() * (S - 12);
      const h = 4 + rng() * 4;
      ctx.strokeStyle = pal.grassDark;
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(bx - 1.5, by - h * 0.6, bx - 2.5, by - h);
      ctx.moveTo(bx + 1.5, by);
      ctx.quadraticCurveTo(bx + 2.5, by - h * 0.6, bx + 3.5, by - h * 0.9);
      ctx.stroke();

      ctx.strokeStyle = pal.grassLight;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(bx + 0.5, by - 0.5);
      ctx.lineTo(bx - 1.5, by - h * 0.85);
      ctx.stroke();
    }

    if (withFlowers) {
      const count = 2 + (variant % 2);
      for (let f = 0; f < count; f++) {
        const fx = 10 + rng() * (S - 20);
        const fy = 10 + rng() * (S - 20);
        fillEllipse(ctx, fx, fy + 2.2, 4.5, 2, 'rgba(0,0,0,0.12)');
        const petalColor = season === 'Inverno'
          ? '#d6f0ff'
          : (f % 2 === 0 ? '#ffe566' : '#ff99bd');
        for (let p = 0; p < 5; p++) {
          const a = (p * Math.PI * 2) / 5;
          fillCircle(ctx, fx + Math.cos(a) * 2.6, fy + Math.sin(a) * 2.6, 1.8, petalColor);
        }
        fillCircle(ctx, fx, fy, 1.5, '#c77218');
      }
    }
  }

  function buildDirtTexture(ctx, pal, variant) {
    const rng = makeRng(44111 + variant * 3571);
    ctx.fillStyle = pal.dirtBase;
    ctx.fillRect(0, 0, S, S);

    for (let i = 0; i < 16; i++) {
      const mx = rng() * S;
      const my = rng() * S;
      const mr = 4 + rng() * 10;
      const grad = ctx.createRadialGradient(mx, my, 1, mx, my, mr);
      grad.addColorStop(0, rng() < 0.5 ? pal.dirtLight : pal.dirtDark);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Pedrinhas e grânulos naturais de terra
    for (let i = 0; i < 14; i++) {
      const px = 3 + rng() * (S - 6);
      const py = 3 + rng() * (S - 6);
      const r = 0.8 + rng() * 1.4;
      fillCircle(ctx, px, py, r, rng() < 0.5 ? pal.dirtDark : pal.dirtLight);
    }
  }

  function buildPathTexture(ctx, variant) {
    const rng = makeRng(77123 + variant * 911);
    ctx.fillStyle = '#8b775a';
    ctx.fillRect(0, 0, S, S);

    const stones = [
      [3, 3, 20, 19],
      [25, 3, 20, 17],
      [3, 24, 18, 21],
      [23, 22, 22, 23]
    ];
    const stoneColors = ['#cbb894', '#bfa882', '#d4c19d', '#b89f79'];

    for (let i = 0; i < stones.length; i++) {
      const [sx, sy, sw, sh] = stones[i];
      const base = stoneColors[(i + variant) % stoneColors.length];
      // Sombra na argamassa
      fillRoundRect(ctx, sx + 1, sy + 1.5, sw, sh, 6, 'rgba(35, 22, 10, 0.35)');
      const grad = ctx.createLinearGradient(sx, sy, sx, sy + sh);
      grad.addColorStop(0, '#e3d2b0');
      grad.addColorStop(0.35, base);
      grad.addColorStop(1, '#947c58');
      fillRoundRect(ctx, sx, sy, sw, sh, 6, grad, '#634f35', 1.2);
      // Micro textura na pedra
      for (let d = 0; d < 4; d++) {
        fillCircle(ctx, sx + 4 + rng() * (sw - 8), sy + 4 + rng() * (sh - 8), 1, 'rgba(80,60,35,0.2)');
      }
    }
    // Musgo discreto nas frestas
    if (variant % 2 === 0) {
      fillCircle(ctx, 22, 21, 2.5, 'rgba(86, 133, 55, 0.55)');
      fillCircle(ctx, 24, 22, 1.8, 'rgba(104, 153, 66, 0.55)');
    }
  }

  function buildBridgeOrPier(ctx, isPier) {
    const grad = ctx.createLinearGradient(0, 0, 0, S);
    grad.addColorStop(0, '#367da8');
    grad.addColorStop(1, '#255c82');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, S, S);

    // Sombra da ponte sobre a água
    ctx.fillStyle = 'rgba(10, 25, 45, 0.32)';
    ctx.fillRect(0, 6, S, S - 6);

    // Tábuas com veio de madeira e pregos
    for (let px = 0; px < S; px += 12) {
      const plankGrad = ctx.createLinearGradient(px, 4, px, S - 4);
      plankGrad.addColorStop(0, '#ba7c45');
      plankGrad.addColorStop(0.5, '#9e6330');
      plankGrad.addColorStop(1, '#75441b');
      fillRoundRect(ctx, px + 0.5, 4, 11, S - 8, 2, plankGrad, '#4a290e', 1.1);
      // Veio e pregos
      ctx.strokeStyle = 'rgba(65, 34, 10, 0.32)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px + 4, 10); ctx.lineTo(px + 4, S - 10);
      ctx.stroke();
      fillCircle(ctx, px + 3, 8, 1, '#3d2c1e');
      fillCircle(ctx, px + 8, S - 8, 1, '#3d2c1e');
    }

    // Corrimão lateral
    fillRoundRect(ctx, 0, 2, S, 5, 2, '#7d4b22', '#40210a', 1.2);
    if (!isPier) {
      fillRoundRect(ctx, 0, S - 7, S, 5, 2, '#7d4b22', '#40210a', 1.2);
    }
  }

  // Interior da casa visto de cima (Mapa 2D): assoalho de tábuas + móveis
  function buildHouseInteriorTile(ctx, tile, gx, gy) {
    const out = '#3b1f09';
    // Assoalho
    ctx.fillStyle = '#b98252';
    ctx.fillRect(0, 0, S, S);
    for (let row = 0; row < 4; row++) {
      ctx.fillStyle = row % 2 ? '#a9744a' : '#c08a58';
      ctx.fillRect(0, row * 12 + 1, S, 10);
      ctx.fillStyle = 'rgba(59,31,9,0.35)';
      ctx.fillRect(((row * 17 + gx * 7) % 40) + 4, row * 12 + 1, 2, 10);
    }
    if (tile === TILES.HOUSE_FLOOR) return;
    if (tile === TILES.BED) {
      fillRoundRect(ctx, 2, 4, S - 4, S - 8, 6, '#8a5428', out, 2);
      fillRoundRect(ctx, 5, 7, S - 10, S - 14, 5, '#f4efe2', out, 1.4);
      if ((gx % 2) === 0) fillRoundRect(ctx, 8, 12, 14, 24, 4, '#ffffff', out, 1.2);
      else fillRoundRect(ctx, 4, 7, S - 12, S - 14, 4, '#bd3d32', out, 1.4);
      return;
    }
    if (tile === TILES.DESK) {
      fillRoundRect(ctx, 6, 6, S - 12, S - 12, 4, '#8f5a2c', out, 2);
      fillRoundRect(ctx, 14, 14, 16, 12, 2, '#f6f1e4', out, 1);
      fillCircle(ctx, 34, 32, 4, '#ffd76a', out, 1);
      return;
    }
    if (tile === TILES.STORAGE) {
      fillRoundRect(ctx, 6, 9, S - 12, S - 18, 5, '#8b5426', out, 2);
      ctx.fillStyle = '#c9963f';
      ctx.fillRect(12, 9, 4, S - 18);
      ctx.fillRect(S - 16, 9, 4, S - 18);
      fillRoundRect(ctx, S / 2 - 4, S / 2 - 4, 8, 8, 2, '#f2c94c', out, 1.2);
      return;
    }
    if (tile === TILES.STOVE) {
      fillRoundRect(ctx, 5, 5, S - 10, S - 10, 5, '#2c2c30', '#111', 2);
      fillCircle(ctx, 17, 18, 6, '#4a4a50', '#111', 1.5);
      fillCircle(ctx, 31, 30, 7, '#c27a3a', out, 1.5);
      return;
    }
    if (tile === TILES.KITCHEN) {
      fillRoundRect(ctx, 5, 5, S - 10, S - 10, 4, '#9a6a3c', out, 2);
      fillRoundRect(ctx, 10, 10, 16, 12, 2, '#d8b37c', out, 1);
      fillCircle(ctx, 32, 30, 4, '#e8503a', out, 1);
      fillCircle(ctx, 25, 34, 4, '#f2c94c', out, 1);
      return;
    }
    if (tile === TILES.FIREPLACE) {
      fillRoundRect(ctx, 3, 3, S - 6, S - 10, 4, '#8d8a84', '#3f3d3a', 2);
      fillRoundRect(ctx, 12, 14, S - 24, 18, 4, '#2a1a10', '#111', 1.5);
      fillCircle(ctx, S / 2, 24, 6, '#ff9a2e');
      fillCircle(ctx, S / 2, 22, 3, '#ffe27a');
      return;
    }
    if (tile === TILES.BOOKSHELF) {
      fillRoundRect(ctx, 4, 4, S - 8, 22, 3, '#6b3f1d', out, 2);
      const cols = ['#9e2e26', '#2f5d94', '#3f7a35', '#c7952f', '#7a3b72'];
      for (let k = 0; k < 6; k++) {
        ctx.fillStyle = cols[k % cols.length];
        ctx.fillRect(7 + k * 6, 7, 5, 16);
      }
      return;
    }
    if (tile === TILES.WARDROBE) {
      fillRoundRect(ctx, 4, 4, S - 8, 26, 4, '#7b4a22', out, 2);
      ctx.fillStyle = out;
      ctx.fillRect(S / 2 - 1, 6, 2, 22);
      fillCircle(ctx, S / 2 - 5, 17, 2, '#f2c94c');
      fillCircle(ctx, S / 2 + 5, 17, 2, '#f2c94c');
      return;
    }
    if (tile === TILES.TABLE) {
      fillCircle(ctx, S / 2, S / 2, 17, '#9a6233', out, 2);
      fillCircle(ctx, S / 2 + 5, S / 2 - 3, 5, '#ff8fb1', out, 1);
      fillEllipse(ctx, S / 2 - 6, S / 2 + 4, 6, 4, '#d9a35b', out, 1);
    }
  }

  function buildBuildingTile(ctx, tile, gx, gy, season, pal) {
    if (tile === TILES.CLIFF) {
      // Paredão de pedra visto de cima: blocos arredondados com musgo
      ctx.fillStyle = '#6f6c66';
      ctx.fillRect(0, 0, S, S);
      const h = ((gx * 73856093) ^ (gy * 19349663)) >>> 0;
      fillRoundRect(ctx, 2 + (h % 5), 3, 26, 22, 8, '#8a867e', '#4a4741', 1.6);
      fillRoundRect(ctx, 20, 18 + (h % 4), 26, 26, 9, '#7b7770', '#4a4741', 1.6);
      fillRoundRect(ctx, 4, 26, 18, 18, 7, '#938f86', '#4a4741', 1.4);
      fillEllipse(ctx, 14 + (h % 7), 9, 9, 4, season === 'Inverno' ? '#eef4fb' : '#5d9a44');
      fillEllipse(ctx, 34, 24 + (h % 5), 8, 3.5, season === 'Inverno' ? '#eef4fb' : '#4f8a3a');
      return;
    }
    if (tile === TILES.HOUSE_FLOOR || (DATA_FURNITURE && DATA_FURNITURE.has(tile))) {
      buildHouseInteriorTile(ctx, tile, gx, gy);
      return;
    }
    if (tile === TILES.HOUSE_ROOF) {
      const grad = ctx.createLinearGradient(0, 0, 0, S);
      grad.addColorStop(0, '#c74c3b');
      grad.addColorStop(1, '#8c2c1f');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, S, S);
      // Telhas curvas sombreadas
      for (let row = 0; row < 3; row++) {
        const ty = row * 16;
        for (let col = 0; col < 3; col++) {
          const tx = col * 16 + (row % 2 ? 4 : 0) - 4;
          fillRoundRect(ctx, tx, ty + 1, 15, 14, 4, row === 0 ? '#bd4636' : '#a83829', '#6e2015', 1.2);
        }
      }
      if (season === 'Inverno') {
        const snow = ctx.createLinearGradient(0, 0, 0, 14);
        snow.addColorStop(0, '#ffffff');
        snow.addColorStop(1, '#d9ebf7');
        ctx.fillStyle = snow;
        ctx.fillRect(0, 0, S, 11);
      }
      return;
    }

    if (tile === TILES.HOUSE_WALL) {
      const wallGrad = ctx.createLinearGradient(0, 0, 0, S);
      wallGrad.addColorStop(0, '#e3c794');
      wallGrad.addColorStop(1, '#f2dcaf');
      ctx.fillStyle = wallGrad;
      ctx.fillRect(0, 0, S, S);
      // Vigas de madeira e base de pedra
      ctx.fillStyle = '#5c3314';
      ctx.fillRect(0, 0, S, 5);
      if (gy === 7) {
        fillRoundRect(ctx, 0, S - 10, S, 10, 0, '#858a91', '#494e54', 1);
      }
      // Janela com vidro reflexivo e floreira
      fillRoundRect(ctx, 11, 12, 26, 22, 4, '#593114', '#381d0a', 1.5);
      const glassGrad = ctx.createLinearGradient(13, 14, 35, 32);
      glassGrad.addColorStop(0, '#9fe0fa');
      glassGrad.addColorStop(0.5, '#68b2d9');
      glassGrad.addColorStop(1, '#4180ab');
      fillRoundRect(ctx, 13, 14, 22, 18, 2, glassGrad);
      // Reflexo diagonal no vidro
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(16, 28); ctx.lineTo(25, 16);
      ctx.stroke();
      ctx.fillStyle = '#593114';
      ctx.fillRect(23, 14, 2, 18);
      ctx.fillRect(13, 22, 22, 2);
      return;
    }

    if (tile === TILES.DOOR) {
      ctx.fillStyle = '#edd5a6';
      ctx.fillRect(0, 0, S, S);
      fillRoundRect(ctx, 0, S - 9, S, 9, 0, '#858a91', '#494e54', 1);
      // Batente e porta de carvalho
      fillRoundRect(ctx, 8, 5, 32, 43, 5, '#47250d');
      const doorGrad = ctx.createLinearGradient(10, 7, 38, 46);
      doorGrad.addColorStop(0, '#965627');
      doorGrad.addColorStop(1, '#6b3814');
      fillRoundRect(ctx, 10, 7, 28, 39, 4, doorGrad, '#381b07', 1.5);
      fillRoundRect(ctx, 14, 12, 20, 13, 2, '#7d441b', '#4d270d', 1);
      fillRoundRect(ctx, 14, 28, 20, 13, 2, '#7d441b', '#4d270d', 1);
      fillCircle(ctx, 33, 27, 2.8, '#ffcf40', '#6b4706', 1);
      return;
    }

    if (tile === TILES.SHOP_ROOF) {
      const stripe = gx % 2 === 0;
      const grad = ctx.createLinearGradient(0, 0, 0, S);
      grad.addColorStop(0, stripe ? '#2c7d4e' : '#f5ebd1');
      grad.addColorStop(1, stripe ? '#1d5936' : '#d9caa5');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, S, S);
      // Borda ondulada do toldo
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(0, S - 7, S, 7);
      if (season === 'Inverno') {
        ctx.fillStyle = '#f0f7fc';
        ctx.fillRect(0, 0, S, 8);
      }
      return;
    }

    if (tile === TILES.SHOP_WALL) {
      ctx.fillStyle = '#e0bc84';
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = '#5e3515';
      ctx.fillRect(0, S - 5, S, 5);
      fillRoundRect(ctx, 10, 11, 28, 23, 4, '#593114', '#381d0a', 1.5);
      const glassGrad = ctx.createLinearGradient(12, 13, 36, 32);
      glassGrad.addColorStop(0, '#b5e8ff');
      glassGrad.addColorStop(1, '#5ca2cc');
      fillRoundRect(ctx, 12, 13, 24, 19, 2, glassGrad);
      return;
    }

    if (tile === TILES.SHOP_COUNTER) {
      buildPathTexture(ctx, 0);
      fillRoundRect(ctx, 2, 10, S - 4, S - 12, 6, '#7a451e', '#3d200a', 2);
      fillRoundRect(ctx, 4, 11, S - 8, 12, 4, '#bf7d43', '#5c3111', 1.2);
      // Caixas de frutas frescas no balcão
      fillCircle(ctx, 15, 16, 4.2, '#e64539', '#6b1812', 1);
      fillCircle(ctx, 24, 15, 4.2, '#ffd038', '#78560b', 1);
      fillCircle(ctx, 33, 16, 4.2, '#5cb848', '#25591b', 1);
      return;
    }

    if (tile === TILES.SHIPPING_BIN) {
      buildGrassTexture(ctx, pal, 0, false, season);
      fillEllipse(ctx, 24, 42, 19, 5, 'rgba(0,0,0,0.28)');
      fillRoundRect(ctx, 6, 12, S - 12, S - 15, 5, '#7a431b', '#381d08', 2);
      // Tábuas e tampa chanfrada
      ctx.strokeStyle = '#4f290e';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(18, 22); ctx.lineTo(18, 44);
      ctx.moveTo(30, 22); ctx.lineTo(30, 44);
      ctx.stroke();
      fillRoundRect(ctx, 4, 8, S - 8, 12, 4, '#a6602b', '#381d08', 2);
      fillRoundRect(ctx, 20, 16, 8, 9, 2, '#ffd242', '#5c3a04', 1.5);
      return;
    }

    if (tile === TILES.WELL) {
      buildGrassTexture(ctx, pal, 1, false, season);
      fillEllipse(ctx, 24, 37, 20, 10, 'rgba(0,0,0,0.25)');
      fillEllipse(ctx, 24, 32, 18, 12, '#7d858f', '#383e45', 2);
      fillEllipse(ctx, 24, 29, 13, 8, '#296da8', '#4a525c', 1.8);
      fillEllipse(ctx, 22, 28, 5, 2.5, 'rgba(170, 230, 255, 0.45)');
      fillRoundRect(ctx, 9, 10, 5, 22, 2, '#693a17', '#361c09', 1.5);
      fillRoundRect(ctx, 34, 10, 5, 22, 2, '#693a17', '#361c09', 1.5);
      fillRoundRect(ctx, 4, 4, 40, 10, 4, '#a84031', '#4a1912', 2);
      return;
    }

    if (tile === TILES.LAMP) {
      buildGrassTexture(ctx, pal, 2, false, season);
      fillEllipse(ctx, 24, 41, 10, 4.5, 'rgba(0,0,0,0.28)');
      fillRoundRect(ctx, 21, 18, 6, 23, 2, '#353c45', '#1d2229', 1.5);
      fillRoundRect(ctx, 18, 37, 12, 6, 2, '#434b56', '#1d2229', 1.5);
      fillRoundRect(ctx, 15, 6, 18, 14, 5, '#ffe885', '#232830', 2);
      fillRoundRect(ctx, 13, 4, 22, 4, 2, '#353c45', '#1d2229', 1.2);
      return;
    }

    if (tile === TILES.FENCE) {
      buildGrassTexture(ctx, pal, 0, false, season);
      fillEllipse(ctx, 11, 43, 6, 3, 'rgba(0,0,0,0.22)');
      fillEllipse(ctx, 37, 43, 6, 3, 'rgba(0,0,0,0.22)');
      fillRoundRect(ctx, 6, 10, 9, 34, 3, '#7d4b21', '#3b1f09', 1.8);
      fillRoundRect(ctx, 33, 10, 9, 34, 3, '#7d4b21', '#3b1f09', 1.8);
      fillRoundRect(ctx, 0, 18, S, 6, 2, '#9e6231', '#3b1f09', 1.4);
      fillRoundRect(ctx, 0, 31, S, 6, 2, '#9e6231', '#3b1f09', 1.4);
      return;
    }

    if (tile === TILES.FLOWER_BED) {
      buildGrassTexture(ctx, pal, 0, false, season);
      fillRoundRect(ctx, 2, 2, S - 4, S - 4, 8, '#559638', '#6b401b', 4);
      for (const [fx, fy, c] of [[14, 15, '#ff709f'], [33, 16, '#ffe047'], [16, 33, '#6ec6ff'], [33, 33, '#ff709f']]) {
        fillCircle(ctx, fx, fy + 2, 5.5, 'rgba(0,0,0,0.16)');
        for (let a = 0; a < 5; a++) {
          const rad = (a * Math.PI * 2) / 5;
          fillCircle(ctx, fx + Math.cos(rad) * 3.2, fy + Math.sin(rad) * 3.2, 2.5, c);
        }
        fillCircle(ctx, fx, fy, 2, '#c77218');
      }
    }
  }

  // -------------------- ÍCONES DE ITENS (64x64 DETALHADOS) --------------------

  function getItemIconCanvas(itemId) {
    if (iconCache.has(itemId)) return iconCache.get(itemId);
    const c = makeCanvas(64, 64);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    drawItemIcon(ctx, itemId);
    iconCache.set(itemId, c);
    return c;
  }

  // Pratos do fogão da casa: tigela, prato com peixe, pão ou torta
  function drawDishIcon(ctx, def) {
    const out = '#382010';
    const col = def.color || '#e3a33d';
    const id = def.id;
    if (id === 'veggie_soup' || id === 'mushroom_stew') {
      fillEllipse(ctx, 32, 40, 22, 12, '#f2e6cf', out, 2.2);
      fillEllipse(ctx, 32, 34, 20, 8, col, out, 2);
      if (id === 'mushroom_stew') {
        fillEllipse(ctx, 25, 33, 5, 3, '#c9a27a', out, 1.2);
        fillEllipse(ctx, 37, 32, 5, 3, '#c9a27a', out, 1.2);
      } else {
        fillCircle(ctx, 26, 33, 3, '#f08a2e', out, 1);
        fillCircle(ctx, 37, 33, 3, '#7cc24a', out, 1);
        fillCircle(ctx, 32, 36, 2.5, '#f5e07a', out, 1);
      }
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      for (const sx of [24, 32, 40]) {
        ctx.beginPath();
        ctx.moveTo(sx, 24);
        ctx.quadraticCurveTo(sx - 4, 18, sx, 12);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }
    if (id === 'roasted_fish') {
      fillEllipse(ctx, 32, 40, 24, 11, '#f2e6cf', out, 2.2);
      fillEllipse(ctx, 30, 36, 16, 7, col, out, 2);
      ctx.save();
      ctx.fillStyle = col;
      ctx.strokeStyle = out;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(45, 36); ctx.lineTo(54, 29); ctx.lineTo(54, 43); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
      fillCircle(ctx, 20, 34, 1.8, '#1d1206');
      fillEllipse(ctx, 36, 45, 5, 2, '#5aa83c', out, 1);
      return;
    }
    if (id === 'corn_bread') {
      fillRoundRect(ctx, 12, 26, 40, 22, 9, col, out, 2.2);
      for (const sx of [22, 32, 42]) fillEllipse(ctx, sx, 30, 4, 2, '#fff2b8');
      return;
    }
    // Pratos do rancho
    if (id === 'fried_egg' || id === 'omelette' || id === 'truffle_omelette') {
      fillEllipse(ctx, 32, 40, 24, 11, '#f2e6cf', out, 2.2);
      if (id === 'fried_egg') {
        fillEllipse(ctx, 32, 36, 15, 8, '#fffaf0', out, 1.6);
        fillCircle(ctx, 32, 35, 5.5, '#f6c32e', out, 1.4);
      } else {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(14, 38); ctx.quadraticCurveTo(32, 20, 50, 38); ctx.closePath();
        ctx.fillStyle = col; ctx.fill();
        ctx.strokeStyle = out; ctx.lineWidth = 2; ctx.stroke();
        ctx.restore();
        if (id === 'truffle_omelette') {
          for (const [sx, sy] of [[25, 33], [33, 30], [40, 34]]) fillCircle(ctx, sx, sy, 2.3, '#3b2414');
        } else {
          fillEllipse(ctx, 27, 32, 4, 1.6, '#fff3b0');
          fillCircle(ctx, 38, 33, 1.8, '#5aa83c');
        }
      }
      return;
    }
    if (id === 'cheese') {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(10, 44); ctx.lineTo(54, 44); ctx.lineTo(54, 30); ctx.lineTo(10, 22); ctx.closePath();
      ctx.fillStyle = col; ctx.fill();
      ctx.strokeStyle = out; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.restore();
      fillEllipse(ctx, 32, 26, 22, 4, '#fffbe6');
      for (const [hx, hy, hr] of [[22, 36, 3], [36, 38, 2.4], [45, 34, 2]]) fillCircle(ctx, hx, hy, hr, '#e2cf8c');
      return;
    }
    if (id === 'pancakes') {
      fillEllipse(ctx, 32, 46, 24, 8, '#f2e6cf', out, 2);
      for (let k = 0; k < 4; k++) fillEllipse(ctx, 32, 41 - k * 5, 18, 5, k % 2 ? '#d99a4a' : col, out, 1.6);
      fillRoundRect(ctx, 27, 19, 10, 6, 2, '#fff3b0', out, 1.4);
      fillEllipse(ctx, 32, 24, 12, 3, 'rgba(176, 92, 24, 0.85)');
      return;
    }
    if (id === 'pudding') {
      fillEllipse(ctx, 32, 47, 24, 7, '#f2e6cf', out, 2);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(14, 45); ctx.lineTo(19, 22); ctx.lineTo(45, 22); ctx.lineTo(50, 45); ctx.closePath();
      ctx.fillStyle = '#f2c96a'; ctx.fill();
      ctx.strokeStyle = out; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.restore();
      fillEllipse(ctx, 32, 22, 13, 4, '#9a4c16', out, 1.6);
      fillRoundRect(ctx, 20, 24, 3, 10, 1.5, '#a8561a');
      fillRoundRect(ctx, 40, 24, 3, 8, 1.5, '#a8561a');
      fillCircle(ctx, 32, 32, 3, '#fff6d6');
      return;
    }
    if (id === 'doce_de_abobora') {
      fillEllipse(ctx, 32, 47, 23, 7, '#f2e6cf', out, 2);
      fillRoundRect(ctx, 16, 24, 32, 22, 8, '#f4f1ea', out, 2.2);
      fillEllipse(ctx, 32, 26, 15, 5, col, out, 1.6);
      for (const [cx, cy] of [[26, 26], [34, 25], [39, 27]]) fillRoundRect(ctx, cx - 3, cy - 2, 6, 4, 1.5, '#c9611c');
      fillEllipse(ctx, 26, 33, 3, 6, 'rgba(255,255,255,0.45)');
      return;
    }
    if (id === 'moqueca') {
      fillEllipse(ctx, 32, 44, 25, 10, '#5a3a24', out, 2.2);
      fillEllipse(ctx, 32, 38, 22, 9, col, out, 1.8);
      ctx.beginPath();
      ctx.moveTo(22, 37); ctx.quadraticCurveTo(30, 30, 38, 37); ctx.quadraticCurveTo(30, 42, 22, 37);
      ctx.fillStyle = '#d9d9cf'; ctx.fill(); ctx.strokeStyle = out; ctx.lineWidth = 1.4; ctx.stroke();
      fillCircle(ctx, 43, 36, 3, '#f2d24b');
      fillCircle(ctx, 25, 41, 2.4, '#5aa83c');
      return;
    }
    if (id === 'cha_luminoso') {
      fillCircle(ctx, 32, 34, 20, 'rgba(80, 230, 255, 0.22)');
      fillRoundRect(ctx, 18, 24, 26, 26, 7, '#f2f6f8', out, 2.2);
      ctx.beginPath(); ctx.arc(46, 36, 6, -Math.PI / 2, Math.PI / 2); ctx.lineWidth = 3; ctx.strokeStyle = out; ctx.stroke();
      fillEllipse(ctx, 31, 27, 11, 3.5, col, out, 1.4);
      fillCircle(ctx, 27, 19, 2.2, '#bdfcff');
      fillCircle(ctx, 35, 15, 1.8, '#bdfcff');
      return;
    }
    if (id === 'pao_de_queijo') {
      fillEllipse(ctx, 32, 44, 24, 9, '#c98a4b', out, 2);
      for (const [bx, by] of [[22, 36], [42, 36], [32, 30], [32, 41]]) {
        fillCircle(ctx, bx, by, 8.5, col, out, 1.8);
        fillEllipse(ctx, bx - 2, by - 3, 3, 1.6, '#fff4c4');
      }
      return;
    }
    if (id === 'corn_cake') {
      fillEllipse(ctx, 32, 46, 24, 7, '#f2e6cf', out, 2);
      fillRoundRect(ctx, 12, 24, 40, 20, 6, col, out, 2.2);
      fillEllipse(ctx, 32, 25, 20, 5, '#f7da74', out, 1.6);
      fillCircle(ctx, 32, 25, 4, '#fffbea', out, 1.2);
      ctx.save();
      ctx.strokeStyle = '#c48a1e'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(16, 34); ctx.lineTo(48, 34); ctx.stroke();
      ctx.restore();
      return;
    }
    // Tortas
    fillEllipse(ctx, 32, 40, 24, 11, '#c98a4b', out, 2.2);
    fillEllipse(ctx, 32, 36, 21, 8, col, out, 2);
    for (let k = 0; k < 4; k++) {
      ctx.save();
      ctx.strokeStyle = '#f3d29a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(14 + k * 10, 31);
      ctx.lineTo(20 + k * 10, 41);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawItemIcon(ctx, itemId) {
    const out = '#382010';
    const dishDef = ITEMS[itemId];
    if (dishDef && dishDef.dish) {
      drawDishIcon(ctx, dishDef);
      return;
    }
    if (itemId === 'hoe') {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = out; ctx.lineWidth = 10;
      ctx.beginPath(); ctx.moveTo(14, 50); ctx.lineTo(44, 20); ctx.stroke();
      ctx.strokeStyle = '#9b5e2e'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(14, 50); ctx.lineTo(44, 20); ctx.stroke();
      fillRoundRect(ctx, 36, 12, 18, 9, 3, '#b8c4d0', out, 2.2);
      fillRoundRect(ctx, 47, 16, 8, 16, 3, '#8897a6', out, 2.2);
      ctx.restore();
      return;
    }
    if (itemId === 'watering_can') {
      ctx.save();
      ctx.strokeStyle = out; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(33, 25, 11, Math.PI, 0); ctx.stroke();
      ctx.strokeStyle = '#3870a6'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(33, 25, 11, Math.PI, 0); ctx.stroke();
      ctx.lineCap = 'round';
      ctx.strokeStyle = out; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(22, 36); ctx.lineTo(10, 26); ctx.stroke();
      ctx.strokeStyle = '#5da4de'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(22, 36); ctx.lineTo(10, 26); ctx.stroke();
      fillCircle(ctx, 9, 25, 4.5, '#9ed5ff', out, 2);
      const grad = ctx.createLinearGradient(20, 24, 46, 50);
      grad.addColorStop(0, '#6cb2eb');
      grad.addColorStop(1, '#3675ad');
      fillRoundRect(ctx, 20, 24, 26, 26, 6, grad, out, 2.2);
      ctx.strokeStyle = out; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(47, 36, 7, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      ctx.strokeStyle = '#3870a6'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(47, 36, 7, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      ctx.restore();
      return;
    }
    if (itemId === 'scythe') {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = out; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(15, 51); ctx.lineTo(42, 18); ctx.stroke();
      ctx.strokeStyle = '#995c2c'; ctx.lineWidth = 5.5;
      ctx.beginPath(); ctx.moveTo(15, 51); ctx.lineTo(42, 18); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(43, 17);
      ctx.quadraticCurveTo(22, 8, 11, 24);
      ctx.quadraticCurveTo(24, 18, 39, 24);
      ctx.closePath();
      ctx.fillStyle = '#d3dee8';
      ctx.fill();
      ctx.strokeStyle = out;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (itemId === 'axe') {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = out; ctx.lineWidth = 10;
      ctx.beginPath(); ctx.moveTo(14, 50); ctx.lineTo(42, 22); ctx.stroke();
      ctx.strokeStyle = '#9b5e2e'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(14, 50); ctx.lineTo(42, 22); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(32, 16);
      ctx.lineTo(48, 11);
      ctx.quadraticCurveTo(56, 22, 48, 34);
      ctx.lineTo(35, 24);
      ctx.closePath();
      ctx.fillStyle = '#b8c4d0';
      ctx.fill();
      ctx.strokeStyle = out;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (itemId === 'pickaxe') {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = out; ctx.lineWidth = 10;
      ctx.beginPath(); ctx.moveTo(14, 50); ctx.lineTo(42, 22); ctx.stroke();
      ctx.strokeStyle = '#9b5e2e'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(14, 50); ctx.lineTo(42, 22); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(22, 13);
      ctx.quadraticCurveTo(42, 10, 52, 34);
      ctx.quadraticCurveTo(40, 22, 22, 13);
      ctx.closePath();
      ctx.fillStyle = '#b4c2cf';
      ctx.fill();
      ctx.strokeStyle = out;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (itemId === 'fishing_rod') {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = out; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(12, 52); ctx.lineTo(46, 12); ctx.stroke();
      ctx.strokeStyle = '#9c5f2e'; ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.moveTo(12, 52); ctx.lineTo(46, 12); ctx.stroke();
      ctx.strokeStyle = '#e5f2ff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(46, 12); ctx.lineTo(48, 44); ctx.stroke();
      fillCircle(ctx, 48, 46, 5.5, '#e8483c', out, 2);
      fillCircle(ctx, 48, 48, 3, '#fff');
      ctx.restore();
      return;
    }

    const item = ITEMS[itemId];
    if (!item) return;

    if (item.category === 'seed') {
      const cropColor = item.cropId === 'mixed'
        ? '#7ed649'
        : (CROPS[item.cropId] ? CROPS[item.cropId].color : '#d9c282');
      fillRoundRect(ctx, 14, 11, 36, 44, 7, '#e8ce99', out, 2.2);
      fillRoundRect(ctx, 17, 13, 30, 7, 3, '#c7a262');
      fillCircle(ctx, 32, 36, 11, '#fff8e6', '#b58d4e', 1.5);
      fillCircle(ctx, 32, 36, 7.5, cropColor, out, 1.5);
      fillEllipse(ctx, 32, 27, 4, 2.5, '#4da83e');
      return;
    }

    if (itemId === 'parsnip') {
      fillEllipse(ctx, 27, 16, 6, 8, '#4ba83c', out, 2);
      fillEllipse(ctx, 37, 16, 6, 8, '#62c44f', out, 2);
      ctx.beginPath();
      ctx.moveTo(22, 22); ctx.quadraticCurveTo(32, 18, 42, 22);
      ctx.quadraticCurveTo(40, 44, 32, 55); ctx.quadraticCurveTo(24, 44, 22, 22);
      ctx.fillStyle = '#f5e2a3'; ctx.fill();
      ctx.strokeStyle = out; ctx.lineWidth = 2.2; ctx.stroke();
      return;
    }
    if (itemId === 'potato') {
      fillEllipse(ctx, 32, 33, 18, 13, '#cc9552', out, 2.2);
      fillEllipse(ctx, 28, 29, 8, 4, '#e3b274');
      fillCircle(ctx, 25, 36, 1.8, '#875724');
      fillCircle(ctx, 38, 34, 1.8, '#875724');
      return;
    }
    if (itemId === 'strawberry') {
      ctx.beginPath();
      ctx.moveTo(16, 24); ctx.quadraticCurveTo(32, 16, 48, 24);
      ctx.quadraticCurveTo(48, 46, 32, 54); ctx.quadraticCurveTo(16, 46, 16, 24);
      ctx.fillStyle = '#e63939'; ctx.fill();
      ctx.strokeStyle = out; ctx.lineWidth = 2.2; ctx.stroke();
      fillEllipse(ctx, 32, 18, 12, 5, '#48a63c', out, 1.8);
      for (const [sx, sy] of [[25, 30], [32, 33], [39, 30], [28, 41], [36, 41]]) {
        fillCircle(ctx, sx, sy, 1.5, '#ffe58f');
      }
      return;
    }
    if (itemId === 'melon') {
      const grad = ctx.createRadialGradient(26, 26, 3, 32, 34, 20);
      grad.addColorStop(0, '#ffc2cb');
      grad.addColorStop(1, '#e66e7f');
      fillCircle(ctx, 32, 34, 18, grad, out, 2.2);
      fillRoundRect(ctx, 29, 11, 6, 8, 2, '#4ba33c', out, 2);
      return;
    }
    if (itemId === 'blueberry') {
      fillCircle(ctx, 23, 36, 10, '#3e62db', out, 2);
      fillCircle(ctx, 41, 35, 10, '#4f76f5', out, 2);
      fillCircle(ctx, 32, 43, 10, '#2f4eb8', out, 2);
      fillEllipse(ctx, 32, 22, 9, 4, '#4ca63e', out, 1.6);
      return;
    }
    if (itemId === 'corn') {
      fillEllipse(ctx, 32, 31, 9, 17, '#f7d53b', out, 2.2);
      fillEllipse(ctx, 22, 38, 6, 12, '#48a33c', out, 2);
      fillEllipse(ctx, 42, 38, 6, 12, '#48a33c', out, 2);
      return;
    }
    if (itemId === 'pumpkin') {
      fillRoundRect(ctx, 29, 10, 6, 10, 2, '#4d8f36', out, 2);
      fillEllipse(ctx, 22, 35, 12, 16, '#db6a18', out, 2);
      fillEllipse(ctx, 42, 35, 12, 16, '#db6a18', out, 2);
      fillEllipse(ctx, 32, 36, 11, 17, '#f5882a', out, 2);
      return;
    }
    if (itemId === 'cranberry') {
      fillCircle(ctx, 23, 33, 8, '#c7223e', out, 2);
      fillCircle(ctx, 40, 35, 8, '#df3450', out, 2);
      fillCircle(ctx, 31, 44, 8, '#a61730', out, 2);
      fillEllipse(ctx, 31, 21, 8, 3.5, '#4ba33c', out, 1.6);
      return;
    }
    if (itemId === 'winter_root') {
      fillEllipse(ctx, 32, 17, 9, 5, '#6cb2cc', out, 2);
      fillEllipse(ctx, 32, 36, 13, 16, '#b88f64', out, 2.2);
      return;
    }
    if (itemId === 'frost_bloom') {
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        fillCircle(ctx, 32 + Math.cos(a) * 11, 31 + Math.sin(a) * 11, 7, '#75dcff', out, 1.8);
      }
      fillCircle(ctx, 32, 31, 7, '#fff6a8', out, 1.8);
      return;
    }

    if (itemId === 'wood') {
      fillRoundRect(ctx, 11, 24, 42, 18, 8, '#8f5528', out, 2.2);
      fillCircle(ctx, 47, 33, 8, '#e3ba86', out, 2);
      fillCircle(ctx, 47, 33, 3.5, '#b57f4a');
      return;
    }
    if (itemId === 'stone') {
      ctx.beginPath();
      ctx.moveTo(13, 44); ctx.lineTo(18, 22); ctx.lineTo(36, 16); ctx.lineTo(50, 28); ctx.lineTo(48, 46);
      ctx.closePath();
      ctx.fillStyle = '#8d96a1'; ctx.fill();
      ctx.strokeStyle = out; ctx.lineWidth = 2.2; ctx.stroke();
      fillEllipse(ctx, 28, 26, 7, 3.5, '#b8c1cc');
      return;
    }
    if (itemId === 'fiber') {
      for (const [dx, rot] of [[-8, -0.25], [0, 0], [8, 0.25]]) {
        ctx.save();
        ctx.translate(32 + dx, 42);
        ctx.rotate(rot);
        fillEllipse(ctx, 0, -14, 5, 16, '#6cb846', out, 1.8);
        ctx.restore();
      }
      return;
    }
    if (itemId === 'copper_ore') {
      fillCircle(ctx, 32, 34, 17, '#757a80', out, 2.2);
      fillCircle(ctx, 26, 30, 5.5, '#e07b38', out, 1.5);
      fillCircle(ctx, 39, 37, 5, '#f29b50', out, 1.5);
      fillCircle(ctx, 34, 24, 3.5, '#f29b50', out, 1.5);
      return;
    }
    if (itemId === 'quartz') {
      ctx.beginPath();
      ctx.moveTo(32, 10); ctx.lineTo(46, 26); ctx.lineTo(40, 50); ctx.lineTo(24, 50); ctx.lineTo(18, 26);
      ctx.closePath();
      ctx.fillStyle = '#dcf4ff'; ctx.fill();
      ctx.strokeStyle = out; ctx.lineWidth = 2.2; ctx.stroke();
      fillEllipse(ctx, 29, 25, 4, 9, '#ffffff');
      return;
    }
    if (itemId === 'amethyst') {
      for (const [cx, cy, w, h, col] of [[24, 34, 12, 24, '#8a3be0'], [39, 36, 11, 22, '#7126c4'], [32, 29, 14, 30, '#a85cff']]) {
        ctx.beginPath();
        ctx.moveTo(cx, cy - h / 2);
        ctx.lineTo(cx + w / 2, cy - h / 6);
        ctx.lineTo(cx + w / 3, cy + h / 2);
        ctx.lineTo(cx - w / 3, cy + h / 2);
        ctx.lineTo(cx - w / 2, cy - h / 6);
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.fill();
        ctx.strokeStyle = out;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      fillEllipse(ctx, 30, 24, 3, 7, '#e9d4ff');
      return;
    }
    if (itemId === 'glow_mushroom') {
      fillEllipse(ctx, 32, 34, 22, 18, 'rgba(72, 225, 255, 0.25)');
      fillRoundRect(ctx, 25, 31, 14, 20, 5, '#d6f5ff', out, 2);
      ctx.beginPath();
      ctx.arc(32, 33, 19, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = '#1fb8e8'; ctx.fill();
      ctx.strokeStyle = out; ctx.lineWidth = 2.2; ctx.stroke();
      fillCircle(ctx, 24, 25, 3.8, '#b4ffff');
      fillCircle(ctx, 37, 23, 4.2, '#b4ffff');
      fillCircle(ctx, 31, 19, 2.8, '#ffffff');
      return;
    }

    if (itemId === 'wild_berry') {
      fillCircle(ctx, 26, 36, 11, '#6f32a3', out, 2);
      fillCircle(ctx, 39, 36, 10, '#8d48c7', out, 2);
      fillCircle(ctx, 32, 42, 10, '#5a2687', out, 2);
      fillEllipse(ctx, 32, 22, 10, 4.5, '#4ba33c', out, 1.8);
      return;
    }
    if (itemId === 'golden_flower') {
      fillRoundRect(ctx, 30, 34, 4, 18, 2, '#4ba33c', out, 1.8);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        fillCircle(ctx, 32 + Math.cos(a) * 10, 26 + Math.sin(a) * 10, 6.5, '#ffd43b', out, 1.8);
      }
      fillCircle(ctx, 32, 26, 6.5, '#c46a18', out, 1.8);
      return;
    }
    if (itemId === 'mushroom') {
      fillRoundRect(ctx, 25, 31, 14, 20, 5, '#f2e0c2', out, 2);
      ctx.beginPath();
      ctx.arc(32, 33, 19, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = '#d94336'; ctx.fill();
      ctx.strokeStyle = out; ctx.lineWidth = 2.2; ctx.stroke();
      fillCircle(ctx, 25, 25, 3.5, '#fff5e0');
      fillCircle(ctx, 37, 23, 4, '#fff5e0');
      return;
    }

    if (item.category === 'fish') {
      if (itemId === 'old_boot') {
        fillRoundRect(ctx, 20, 14, 15, 28, 4, '#6e4d36', out, 2.2);
        fillRoundRect(ctx, 20, 36, 26, 13, 5, '#543927', out, 2.2);
        return;
      }
      const colors = { sardine: '#6fa4d4', trout: '#d67449', catfish: '#5c788a', golden_carp: '#f7c134', ghost_fish: '#9bf7ff' };
      const c = colors[itemId] || '#5599cc';
      ctx.beginPath();
      ctx.moveTo(45, 32); ctx.lineTo(55, 21); ctx.lineTo(55, 43);
      ctx.closePath();
      ctx.fillStyle = c; ctx.fill();
      ctx.strokeStyle = out; ctx.lineWidth = 2; ctx.stroke();
      fillEllipse(ctx, 29, 32, 17, 10, c, out, 2.2);
      fillCircle(ctx, 19, 30, 3, '#fff');
      fillCircle(ctx, 18.5, 30, 1.5, '#111');
      return;
    }

    if (itemId === 'coffee') {
      ctx.strokeStyle = out; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(44, 36, 7, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      ctx.strokeStyle = '#e8dfd1'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(44, 36, 7, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      fillRoundRect(ctx, 16, 24, 27, 26, 6, '#f7f2e9', out, 2.2);
      fillEllipse(ctx, 29.5, 26, 11, 4, '#5e3418');
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(25, 18); ctx.quadraticCurveTo(22, 13, 27, 9); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(34, 18); ctx.quadraticCurveTo(31, 13, 36, 9); ctx.stroke();
      return;
    }
    if (itemId === 'berry_pie') {
      fillEllipse(ctx, 32, 36, 21, 13, '#e0ac63', out, 2.2);
      fillEllipse(ctx, 32, 34, 16, 9, '#852e8f');
      fillRoundRect(ctx, 19, 32, 26, 3, 1.5, '#f2c785');
      return;
    }
    if (itemId === 'sprinkler') {
      fillRoundRect(ctx, 26, 14, 12, 38, 4, '#8d9ba8', out, 2.2);
      fillRoundRect(ctx, 14, 26, 36, 12, 4, '#db7d37', out, 2.2);
      fillCircle(ctx, 32, 32, 5, '#59c7ff', out, 2);
      return;
    }
    if (itemId === 'scarecrow') {
      fillRoundRect(ctx, 29, 22, 6, 32, 2, '#7d4c22', out, 2);
      fillRoundRect(ctx, 14, 27, 36, 7, 3, '#d45a3b', out, 2);
      fillCircle(ctx, 32, 20, 8, '#f0d599', out, 2);
      fillEllipse(ctx, 32, 14, 14, 4, '#bd8435', out, 2);
      fillRoundRect(ctx, 24, 7, 16, 7, 3, '#bd8435', out, 2);
      return;
    }
    // -------------------- RANCHO --------------------
    if (itemId === 'egg' || itemId === 'duck_egg') {
      const duck = itemId === 'duck_egg';
      fillEllipse(ctx, 32, 48, 18, 5, 'rgba(0,0,0,0.12)');
      fillEllipse(ctx, 32, 31, 14, 18, duck ? '#dceef0' : '#f3dcb8', out, 2.2);
      fillEllipse(ctx, 26, 24, 4, 7, '#ffffff');
      if (duck) for (const [sx, sy] of [[36, 30], [30, 38], [39, 40]]) fillCircle(ctx, sx, sy, 1.6, '#9fb9be');
      return;
    }
    if (itemId === 'milk') {
      fillRoundRect(ctx, 20, 20, 24, 34, 4, '#f7f9fc', out, 2.2);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(20, 21); ctx.lineTo(32, 9); ctx.lineTo(44, 21); ctx.closePath();
      ctx.fillStyle = '#e4eaf2'; ctx.fill();
      ctx.strokeStyle = out; ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
      fillRoundRect(ctx, 20, 30, 24, 12, 2, '#5d8fd6');
      fillEllipse(ctx, 32, 36, 6, 4, '#ffffff');
      return;
    }
    if (itemId === 'wool') {
      for (const [wx, wy, wr] of [[24, 36, 11], [40, 36, 11], [32, 27, 12], [32, 42, 10]]) fillCircle(ctx, wx, wy, wr, '#f7f4ec', out, 1.8);
      fillCircle(ctx, 28, 26, 3, '#ffffff');
      return;
    }
    if (itemId === 'truffle') {
      fillEllipse(ctx, 32, 46, 20, 6, '#7b5a3a');
      fillCircle(ctx, 30, 34, 12, '#3a2618', out, 2.2);
      fillCircle(ctx, 41, 37, 8, '#45301f', out, 2);
      for (const [sx, sy] of [[26, 29], [33, 33], [28, 38], [41, 35]]) fillCircle(ctx, sx, sy, 1.4, '#6e5038');
      return;
    }
    if (itemId === 'hay') {
      fillRoundRect(ctx, 10, 20, 44, 28, 6, '#e5c45e', out, 2.2);
      ctx.save();
      ctx.strokeStyle = '#b88f2c'; ctx.lineWidth = 1.4;
      for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.moveTo(14, 25 + k * 4); ctx.lineTo(50, 23 + k * 4); ctx.stroke(); }
      ctx.restore();
      fillRoundRect(ctx, 20, 19, 4, 30, 1.5, '#8a5628');
      fillRoundRect(ctx, 40, 19, 4, 30, 1.5, '#8a5628');
      return;
    }
    if (itemId === 'milk_pail') {
      ctx.save();
      ctx.strokeStyle = out; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.arc(32, 24, 15, Math.PI, 0); ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(15, 24); ctx.lineTo(49, 24); ctx.lineTo(45, 52); ctx.lineTo(19, 52); ctx.closePath();
      const g = ctx.createLinearGradient(15, 0, 49, 0);
      g.addColorStop(0, '#9aa5b0'); g.addColorStop(0.45, '#e2e8ee'); g.addColorStop(1, '#8a96a3');
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = out; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.restore();
      fillEllipse(ctx, 32, 25, 17, 4, '#ffffff', out, 1.6);
      return;
    }
    if (itemId === 'shears') {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = out; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(26, 30); ctx.lineTo(44, 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(38, 30); ctx.lineTo(20, 8); ctx.stroke();
      ctx.strokeStyle = '#d3dce5'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(26, 30); ctx.lineTo(44, 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(38, 30); ctx.lineTo(20, 8); ctx.stroke();
      ctx.restore();
      fillCircle(ctx, 32, 23, 3, '#7d8792', out, 1.4);
      fillCircle(ctx, 23, 44, 8, '#d0412e', out, 2);
      fillCircle(ctx, 41, 44, 8, '#d0412e', out, 2);
      fillCircle(ctx, 23, 44, 3.5, '#f5ecd8');
      fillCircle(ctx, 41, 44, 3.5, '#f5ecd8');
      return;
    }
    if (itemId === 'wheat_flour' || itemId === 'sugar' || itemId === 'fertilizer_quality' || itemId === 'fertilizer_speed') {
      const sackCol = itemId === 'wheat_flour' ? '#f1e8d6' : itemId === 'sugar' ? '#fbfbfb' : '#b58a55';
      fillRoundRect(ctx, 14, 18, 36, 36, 8, sackCol, out, 2.2);
      fillRoundRect(ctx, 22, 12, 20, 9, 3, sackCol, out, 2);
      fillRoundRect(ctx, 20, 19, 24, 3, 1.5, '#8a5628');
      if (itemId === 'wheat_flour') {
        for (let k = 0; k < 3; k++) fillEllipse(ctx, 26 + k * 6, 37 - Math.abs(k - 1) * 3, 2.6, 5, '#d8a640');
        fillRoundRect(ctx, 31, 36, 2, 12, 1, '#b98a2c');
      } else if (itemId === 'sugar') {
        for (const [cx, cy] of [[26, 34], [36, 34], [31, 42]]) fillRoundRect(ctx, cx - 4, cy - 4, 8, 8, 1.5, '#e9eef5', out, 1.2);
      } else {
        const dot = itemId === 'fertilizer_speed' ? '#4ea8ff' : '#f2c23a';
        fillCircle(ctx, 32, 37, 9, dot, out, 1.6);
        if (itemId === 'fertilizer_speed') {
          ctx.save(); ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.moveTo(33, 30); ctx.lineTo(28, 38); ctx.lineTo(32, 38); ctx.lineTo(30, 44); ctx.lineTo(36, 35); ctx.lineTo(32, 35); ctx.closePath(); ctx.fill();
          ctx.restore();
        } else {
          ctx.save(); ctx.fillStyle = '#ffffff'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('★', 32, 41); ctx.restore();
        }
      }
      return;
    }
    if (itemId === 'bouquet') {
      for (const [dx, rot] of [[-6, -0.3], [0, 0], [6, 0.3]]) {
        ctx.save(); ctx.translate(32 + dx, 50); ctx.rotate(rot);
        fillRoundRect(ctx, -1.5, -26, 3, 26, 1.5, '#4ba33c');
        ctx.restore();
      }
      for (const [fx, fy, col] of [[22, 20, '#ff7aa8'], [42, 20, '#a98bff'], [32, 14, '#ffd43b'], [27, 27, '#fff4f0'], [38, 27, '#ff9a4a']]) {
        fillCircle(ctx, fx, fy, 6.5, col, out, 1.6);
        fillCircle(ctx, fx, fy, 2, '#c46a18');
      }
      ctx.save();
      ctx.beginPath(); ctx.moveTo(22, 34); ctx.lineTo(42, 34); ctx.lineTo(36, 46); ctx.lineTo(28, 46); ctx.closePath();
      ctx.fillStyle = '#e14d62'; ctx.fill(); ctx.strokeStyle = out; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.restore();
      return;
    }
    if (item.placeType === 'building') {
      // Planta da obra (papel azul) com a silhueta da construção
      fillRoundRect(ctx, 8, 10, 48, 44, 5, '#3f78c2', out, 2.2);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1;
      for (let k = 1; k < 6; k++) {
        ctx.beginPath(); ctx.moveTo(8 + k * 8, 11); ctx.lineTo(8 + k * 8, 53); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(9, 10 + k * 7.3); ctx.lineTo(55, 10 + k * 7.3); ctx.stroke();
      }
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4; ctx.lineJoin = 'round';
      const big = item.buildingType === 'big_barn';
      const coop = item.buildingType === 'coop';
      const w = big ? 34 : coop ? 22 : 28;
      const x0 = 32 - w / 2, baseY = 46, wallH = coop ? 10 : 13;
      ctx.beginPath();
      ctx.moveTo(x0, baseY); ctx.lineTo(x0, baseY - wallH); ctx.lineTo(32, baseY - wallH - (big ? 16 : 12)); ctx.lineTo(x0 + w, baseY - wallH); ctx.lineTo(x0 + w, baseY); ctx.closePath();
      ctx.stroke();
      ctx.strokeRect(28, baseY - 9, 8, 9);
      if (!coop) { ctx.beginPath(); ctx.moveTo(28, baseY - 9); ctx.lineTo(36, baseY); ctx.moveTo(36, baseY - 9); ctx.lineTo(28, baseY); ctx.stroke(); }
      ctx.restore();
      if (coop) fillCircle(ctx, 47, 18, 5, '#f3dcb8', out, 1.4);
      return;
    }

    if (itemId === 'wood_fence') {
      fillRoundRect(ctx, 14, 14, 11, 38, 3, '#8f5528', out, 2);
      fillRoundRect(ctx, 39, 14, 11, 38, 3, '#8f5528', out, 2);
      fillRoundRect(ctx, 9, 24, 46, 7, 2, '#ad6b36', out, 1.8);
      fillRoundRect(ctx, 9, 38, 46, 7, 2, '#ad6b36', out, 1.8);
      return;
    }
    if (itemId === 'garden_lamp') {
      fillCircle(ctx, 32, 22, 18, 'rgba(255, 215, 95, 0.32)');
      fillRoundRect(ctx, 28, 28, 8, 26, 2, '#3a404a', out, 2);
      fillRoundRect(ctx, 22, 50, 20, 6, 2, '#4e5663', out, 1.8);
      fillRoundRect(ctx, 21, 13, 22, 16, 4, '#ffe47a', out, 2);
      fillRoundRect(ctx, 18, 9, 28, 5, 2, '#3a404a', out, 1.8);
      return;
    }
    if (itemId === 'wooden_bench') {
      fillRoundRect(ctx, 10, 22, 44, 12, 3, '#a86834', out, 2);
      fillRoundRect(ctx, 8, 33, 48, 8, 3, '#c47d42', out, 2);
      fillRoundRect(ctx, 13, 40, 7, 13, 2, '#73421c', out, 1.8);
      fillRoundRect(ctx, 44, 40, 7, 13, 2, '#73421c', out, 1.8);
      return;
    }
    if (itemId === 'stone_path_item') {
      for (const [cx, cy, rx, ry, col] of [[22, 22, 12, 9, '#a7a29a'], [42, 26, 11, 8, '#bcb6ac'], [26, 42, 11, 9, '#b3ada3'], [44, 45, 9, 7, '#9c968d']]) {
        fillEllipse(ctx, cx, cy, rx, ry, col);
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.strokeStyle = out; ctx.lineWidth = 2; ctx.stroke();
        fillEllipse(ctx, cx - rx * 0.3, cy - ry * 0.35, rx * 0.35, ry * 0.25, 'rgba(255,255,255,0.35)');
      }
      return;
    }
    if (itemId === 'flower_arch') {
      fillRoundRect(ctx, 12, 18, 8, 36, 3, '#8f5528', out, 2);
      fillRoundRect(ctx, 44, 18, 8, 36, 3, '#8f5528', out, 2);
      ctx.beginPath();
      ctx.arc(32, 22, 18, Math.PI, 0);
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#3b8c32';
      ctx.stroke();
      for (const [fx, fy, col] of [[16, 18, '#ff78a8'], [24, 10, '#ffd43b'], [32, 8, '#ff85b3'], [40, 10, '#70d6ff'], [48, 18, '#ffd43b']]) {
        fillCircle(ctx, fx, fy, 4.5, col, out, 1.4);
      }
      return;
    }
  }

  function renderItemToElement(itemId, el, size = 36) {
    el.innerHTML = '';
    const icon = getItemIconCanvas(itemId);
    const canvas = makeCanvas(size, size);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(icon, 0, 0, size, size);
    el.appendChild(canvas);
  }

  // -------------------- TERRENO, BORDAS ORGÂNICAS E PLANTAS --------------------

  function drawTile(ctx, tile, gx, gy, season, animTick, neighbors = null) {
    const pal = SEASON_PALETTES[season] || SEASON_PALETTES.Primavera;
    const hash = ((gx * 73856093) ^ (gy * 19349663)) >>> 0;
    const variant = hash % 4;
    const x = gx * S;
    const y = gy * S;

    if (tile === TILES.GRASS || tile === TILES.GRASS_FLOWER) {
      const isFl = tile === TILES.GRASS_FLOWER;
      const c = getCachedTile(`g_${season}_${variant}_${isFl ? 1 : 0}`, (tctx) =>
        buildGrassTexture(tctx, pal, variant, isFl, season)
      );
      ctx.drawImage(c, x, y);
      return;
    }

    if (tile === TILES.DIRT) {
      const c = getCachedTile(`d_${season}_${variant}`, (tctx) =>
        buildDirtTexture(tctx, pal, variant)
      );
      ctx.drawImage(c, x, y);
      // Borda suave de grama invadindo a terra quando adjacente à grama
      if (neighbors) {
        ctx.fillStyle = pal.grassBase;
        if (neighbors.top === TILES.GRASS || neighbors.top === TILES.GRASS_FLOWER) {
          fillEllipse(ctx, x + 24, y + 1, 22, 5, pal.grassBase);
        }
        if (neighbors.bottom === TILES.GRASS || neighbors.bottom === TILES.GRASS_FLOWER) {
          fillEllipse(ctx, x + 24, y + S - 1, 22, 5, pal.grassBase);
        }
        if (neighbors.left === TILES.GRASS || neighbors.left === TILES.GRASS_FLOWER) {
          fillEllipse(ctx, x + 1, y + 24, 5, 22, pal.grassBase);
        }
        if (neighbors.right === TILES.GRASS || neighbors.right === TILES.GRASS_FLOWER) {
          fillEllipse(ctx, x + S - 1, y + 24, 5, 22, pal.grassBase);
        }
      }
      return;
    }

    if (tile === TILES.PATH) {
      const c = getCachedTile(`p_${variant}`, (tctx) => buildPathTexture(tctx, variant));
      ctx.drawImage(c, x, y);
      return;
    }

    if (tile === TILES.WATER) {
      // Profundidade realista: mais claro nas margens, profundo no centro
      const grad = ctx.createLinearGradient(x, y, x, y + S);
      grad.addColorStop(0, pal.waterShallow);
      grad.addColorStop(1, pal.waterDeep);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, S, S);

      // Brilho cáustico / ondas animadas
      const phase = animTick * 0.045 + gx * 0.7 + gy * 0.4;
      const dx = Math.sin(phase) * 5;
      ctx.strokeStyle = pal.foam;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + 8 + dx, y + 15);
      ctx.quadraticCurveTo(x + 19 + dx, y + 11, x + 30 + dx, y + 15);
      ctx.moveTo(x + 15 - dx, y + 34);
      ctx.quadraticCurveTo(x + 25 - dx, y + 30, x + 36 - dx, y + 34);
      ctx.stroke();

      // Margem natural com sombra e espuma onde água toca terra/grama
      if (neighbors) {
        const isLand = (t) => t !== undefined && t !== TILES.WATER && t !== TILES.BRIDGE && t !== TILES.PIER;
        const shoreFoam = 1.5 + Math.sin(animTick * 0.08 + gx + gy) * 1.2;
        if (isLand(neighbors.left)) {
          fillRoundRect(ctx, x, y, 6, S, 2, pal.dirtDark);
          ctx.strokeStyle = pal.foam;
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(x + 6 + shoreFoam, y + 2); ctx.lineTo(x + 6 + shoreFoam, y + S - 2); ctx.stroke();
        }
        if (isLand(neighbors.right)) {
          fillRoundRect(ctx, x + S - 6, y, 6, S, 2, pal.dirtDark);
          ctx.strokeStyle = pal.foam;
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(x + S - 6 - shoreFoam, y + 2); ctx.lineTo(x + S - 6 - shoreFoam, y + S - 2); ctx.stroke();
        }
        if (isLand(neighbors.top)) {
          fillRoundRect(ctx, x, y, S, 6, 2, pal.dirtDark);
          ctx.strokeStyle = pal.foam;
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(x + 2, y + 6 + shoreFoam); ctx.lineTo(x + S - 2, y + 6 + shoreFoam); ctx.stroke();
        }
        if (isLand(neighbors.bottom)) {
          fillRoundRect(ctx, x, y + S - 6, S, 6, 2, pal.dirtDark);
          ctx.strokeStyle = pal.foam;
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(x + 2, y + S - 6 - shoreFoam); ctx.lineTo(x + S - 2, y + S - 6 - shoreFoam); ctx.stroke();
        }
      }
      return;
    }

    if (tile === TILES.BRIDGE || tile === TILES.PIER) {
      const isPier = tile === TILES.PIER;
      const c = getCachedTile(`br_${isPier ? 1 : 0}`, (tctx) => buildBridgeOrPier(tctx, isPier));
      ctx.drawImage(c, x, y);
      return;
    }

    const bKey = `bld_${tile}_${gx % 2}_${gy}_${season}`;
    const c = getCachedTile(bKey, (tctx) => buildBuildingTile(tctx, tile, gx, gy, season, pal));
    ctx.drawImage(c, x, y);
  }

  function drawTilledAndCrop(ctx, gx, gy, plot, animTick) {
    const x = gx * S;
    const y = gy * S;

    const soilGrad = ctx.createLinearGradient(x, y + 3, x, y + S - 3);
    if (plot.watered) {
      soilGrad.addColorStop(0, '#4f2c12');
      soilGrad.addColorStop(1, '#3b1f0b');
    } else {
      soilGrad.addColorStop(0, '#9e6a3a');
      soilGrad.addColorStop(1, '#7a4d24');
    }
    fillRoundRect(ctx, x + 3, y + 3, S - 6, S - 6, 8, soilGrad, plot.watered ? '#261204' : '#5e3918', 1.6);

    // Sulcos 3D com sombra e realce
    for (let ry = 13; ry <= 35; ry += 11) {
      ctx.strokeStyle = plot.watered ? '#291507' : '#5e3819';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x + 9, y + ry); ctx.lineTo(x + S - 9, y + ry); ctx.stroke();

      ctx.strokeStyle = plot.watered ? 'rgba(130, 185, 220, 0.22)' : 'rgba(235, 190, 140, 0.22)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(x + 10, y + ry + 2); ctx.lineTo(x + S - 10, y + ry + 2); ctx.stroke();
    }

    if (!plot.crop) return;
    const def = CROPS[plot.crop.id];
    if (!def) return;

    const needed = plot.crop.isRegrow ? def.regrowDays : def.days;
    const progress = plot.crop.ready ? 1 : plot.crop.stageDays / Math.max(1, needed);

    if (progress <= 0.15) {
      fillCircle(ctx, x + 17, y + 20, 2.5, '#e8d08e', '#694f20', 1);
      fillCircle(ctx, x + 29, y + 26, 2.5, '#e8d08e', '#694f20', 1);
      fillCircle(ctx, x + 21, y + 33, 2.2, '#e8d08e', '#694f20', 1);
      return;
    }

    if (progress < 0.6) {
      fillEllipse(ctx, x + 24, y + 36, 7, 3, 'rgba(0,0,0,0.2)');
      ctx.strokeStyle = '#337a26';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x + 24, y + 36); ctx.lineTo(x + 24, y + 20); ctx.stroke();
      fillEllipse(ctx, x + 18, y + 20, 6.5, 3.5, '#62c44f', '#295e20', 1.4);
      fillEllipse(ctx, x + 30, y + 20, 6.5, 3.5, '#62c44f', '#295e20', 1.4);
      return;
    }

    if (!plot.crop.ready) {
      fillEllipse(ctx, x + 24, y + 36, 12, 4.5, 'rgba(0,0,0,0.22)');
      fillEllipse(ctx, x + 17, y + 25, 8.5, 6, '#3e9432', '#23591b', 1.6);
      fillEllipse(ctx, x + 31, y + 24, 8.5, 6, '#4fad40', '#23591b', 1.6);
      fillEllipse(ctx, x + 24, y + 19, 8.5, 7, '#64cc52', '#23591b', 1.6);
      return;
    }

    const sway = Math.sin(animTick * 0.06 + gx * 0.9) * 1.5;
    fillEllipse(ctx, x + 24, y + 37, 14, 5, 'rgba(0,0,0,0.26)');
    fillEllipse(ctx, x + 15, y + 28 + sway * 0.5, 9, 7, '#3c8f30', '#215219', 1.6);
    fillEllipse(ctx, x + 33, y + 28 + sway * 0.5, 9, 7, '#3c8f30', '#215219', 1.6);

    const fruitGrad = ctx.createRadialGradient(x + 21 + sway, y + 18 + sway * 0.4, 1.5, x + 24 + sway, y + 22 + sway * 0.4, 12);
    fruitGrad.addColorStop(0, '#fff7e6');
    fruitGrad.addColorStop(0.3, def.color);
    fruitGrad.addColorStop(0.85, def.color);
    fruitGrad.addColorStop(1, 'rgba(35, 16, 6, 0.92)');
    fillCircle(ctx, x + 24 + sway, y + 22 + sway * 0.4, 11, fruitGrad, '#2e180a', 1.8);
    fillCircle(ctx, x + 20 + sway, y + 18 + sway * 0.4, 2.8, 'rgba(255,255,255,0.48)');
  }

  // -------------------- OBJETOS DO MUNDO COM SOMBRA SOLAR --------------------

  function getCachedTree(season) {
    const key = `tree_${season}`;
    if (propCache.has(key)) return propCache.get(key);
    const pal = SEASON_PALETTES[season] || SEASON_PALETTES.Primavera;
    const c = makeCanvas(64, 72);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;

    // Raízes e tronco texturizado
    const trunkGrad = ctx.createLinearGradient(25, 36, 39, 64);
    trunkGrad.addColorStop(0, '#824d24');
    trunkGrad.addColorStop(0.5, '#6b3c19');
    trunkGrad.addColorStop(1, '#47250d');
    ctx.beginPath();
    ctx.moveTo(26, 36);
    ctx.lineTo(38, 36);
    ctx.quadraticCurveTo(39, 56, 44, 64);
    ctx.lineTo(20, 64);
    ctx.quadraticCurveTo(25, 56, 26, 36);
    ctx.closePath();
    ctx.fillStyle = trunkGrad;
    ctx.fill();
    ctx.strokeStyle = '#331907';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Copa volumétrica com 3 níveis de luz (profundidade 3D)
    for (const [cx, cy, r, col] of [
      [21, 30, 14, pal.treeDeep],
      [43, 30, 14, pal.treeDeep],
      [32, 34, 15, pal.treeDeep],
      [20, 23, 13, pal.treeMid],
      [44, 23, 13, pal.treeMid],
      [32, 18, 16, pal.treeMid],
      [27, 13, 12, pal.treeTop],
      [38, 16, 10, pal.treeTop]
    ]) {
      fillCircle(ctx, cx, cy, r, col);
    }

    // Contorno suave externo e detalhes de folhas/flores
    ctx.strokeStyle = 'rgba(20, 40, 18, 0.45)';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(32, 22, 21, Math.PI * 0.9, Math.PI * 2.1); ctx.stroke();

    for (const [lx, ly, r] of [[24, 12, 3.2], [38, 15, 2.8], [29, 24, 3], [42, 25, 2.5]]) {
      fillCircle(ctx, lx, ly, r, pal.treeBlossom);
    }

    propCache.set(key, c);
    return c;
  }

  function drawDirectionalShadow(ctx, cx, cy, rx, ry, sun) {
    const sx = sun ? sun.dx : 0.4;
    const sy = sun ? sun.dy : 0.25;
    const strength = sun ? sun.shadowAlpha : 0.25;
    if (strength <= 0.02) return;
    ctx.save();
    ctx.translate(cx + sx * 14, cy + sy * 10);
    ctx.rotate(Math.atan2(sy, sx) * 0.35);
    fillEllipse(ctx, 0, 0, rx * (1 + Math.abs(sx) * 0.45), ry, `rgba(18, 22, 42, ${strength.toFixed(2)})`);
    ctx.restore();
  }

  function drawWorldObject(ctx, gx, gy, obj, season, sun = null, animTick = 0) {
    const x = gx * S;
    const y = gy * S;

    // Cerca conectada estilo Minecraft (vista de cima no Mapa 2D)
    if (obj.type === 'wood_fence' && obj._conns) {
      const c = obj._conns;
      const mid = S / 2;
      drawDirectionalShadow(ctx, x + mid, y + 40, 9, 4, sun);
      for (const railY of [17, 29]) {
        if (c.w) fillRoundRect(ctx, x - 1, y + railY, mid + 2, 6, 2, '#9e6231', '#3b1f09', 1.4);
        if (c.e) fillRoundRect(ctx, x + mid - 1, y + railY, mid + 2, 6, 2, '#9e6231', '#3b1f09', 1.4);
      }
      if (c.n) fillRoundRect(ctx, x + mid - 3, y - 2, 6, mid + 2, 2, '#9e6231', '#3b1f09', 1.4);
      if (c.s) fillRoundRect(ctx, x + mid - 3, y + mid, 6, mid + 2, 2, '#9e6231', '#3b1f09', 1.4);
      fillRoundRect(ctx, x + mid - 5, y + 8, 10, 34, 3, '#7d4b21', '#3b1f09', 1.8);
      return;
    }

    if (obj.type === 'tree') {
      drawDirectionalShadow(ctx, x + 24, y + 40, 19, 8, sun);
      fillEllipse(ctx, x + 24, y + 41, 14, 5, 'rgba(0,0,0,0.22)');
      const sway = Math.sin(animTick * 0.03 + gx * 0.7 + gy) * 1.1;
      const treeCanvas = getCachedTree(season);
      ctx.drawImage(treeCanvas, x - 8 + sway * 0.4, y - 22, 64, 72);
      return;
    }

    if (obj.type === 'rock') {
      drawDirectionalShadow(ctx, x + 24, y + 38, 15, 6, sun);
      fillEllipse(ctx, x + 24, y + 39, 15, 5, 'rgba(0,0,0,0.25)');
      const rockGrad = ctx.createLinearGradient(x + 12, y + 14, x + 38, y + 40);
      rockGrad.addColorStop(0, '#b8c0c9');
      rockGrad.addColorStop(0.55, '#868f99');
      rockGrad.addColorStop(1, '#5b636b');
      ctx.beginPath();
      ctx.moveTo(x + 9, y + 38);
      ctx.lineTo(x + 12, y + 19);
      ctx.lineTo(x + 27, y + 13);
      ctx.lineTo(x + 39, y + 23);
      ctx.lineTo(x + 38, y + 39);
      ctx.closePath();
      ctx.fillStyle = rockGrad;
      ctx.fill();
      ctx.strokeStyle = '#363c42';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Rachadura natural e musgo
      ctx.strokeStyle = 'rgba(40,45,50,0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(x + 25, y + 16); ctx.lineTo(x + 22, y + 28); ctx.lineTo(x + 27, y + 34); ctx.stroke();
      fillEllipse(ctx, x + 16, y + 34, 4, 2, 'rgba(84, 133, 52, 0.75)');
      return;
    }

    if (obj.type === 'weed') {
      fillEllipse(ctx, x + 24, y + 38, 12, 4, 'rgba(0,0,0,0.18)');
      ctx.lineCap = 'round';
      for (const [bx, tx, ty, col] of [
        [18, 10, 17, '#347326'],
        [23, 21, 12, '#4ba33c'],
        [27, 30, 14, '#3e8a2f'],
        [31, 38, 18, '#5bb547'],
        [21, 16, 22, '#62c44f']
      ]) {
        ctx.strokeStyle = col;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x + bx, y + 38);
        ctx.quadraticCurveTo(x + bx, y + 26, x + tx, y + ty);
        ctx.stroke();
      }
      return;
    }

    if (obj.type === 'forage' || obj.type === 'sprinkler' || obj.type === 'scarecrow' || obj.type === 'wood_fence') {
      drawDirectionalShadow(ctx, x + 24, y + 39, 13, 5, sun);
      const icon = getItemIconCanvas(obj.itemId || obj.type);
      ctx.drawImage(icon, x + 2, y + 2, S - 4, S - 4);
    }
  }

  // -------------------- PERSONAGENS COM SOMBRA E RELEVO --------------------

  function drawCharacter(ctx, pxPos, pyPos, opts) {
    const {
      dir = 'down',
      walkPhase = 0,
      swingPhase = 0,
      shirtColor = '#c94c38',
      hairColor = '#5e391b',
      skinColor = '#f5c79e',
      hasHat = false,
      hatColor = '#e3b256',
      pantsColor = '#34589c',
      sun = null
    } = opts;

    const bob = walkPhase > 0 ? Math.abs(Math.sin(walkPhase * 0.45)) * -3 : Math.sin(Date.now() * 0.004) * 0.5;
    const cx = pxPos;
    const cy = pyPos + bob;
    const out = '#2a1609';

    // Sombra solar direcional + sombra de contato
    drawDirectionalShadow(ctx, pxPos, pyPos + 1, 13, 5, sun);
    fillEllipse(ctx, pxPos, pyPos + 1, 12, 4.5, 'rgba(0,0,0,0.28)');

    // Botas e pernas
    const stepL = walkPhase > 0 ? Math.sin(walkPhase * 0.45) * 4.5 : 0;
    const stepR = -stepL;
    fillRoundRect(ctx, cx - 9, cy - 13 + stepL * 0.5, 7, 11, 3, pantsColor, out, 1.6);
    fillRoundRect(ctx, cx + 2, cy - 13 + stepR * 0.5, 7, 11, 3, pantsColor, out, 1.6);
    fillRoundRect(ctx, cx - 9.5, cy - 5 + stepL * 0.5, 8, 5, 2, '#4a2b14', out, 1.4);
    fillRoundRect(ctx, cx + 1.5, cy - 5 + stepR * 0.5, 8, 5, 2, '#4a2b14', out, 1.4);

    // Braços com mãos
    const armLift = swingPhase > 0 ? -8 : 0;
    fillRoundRect(ctx, cx - 15, cy - 27 + armLift, 6, 13, 3, shirtColor, out, 1.6);
    fillCircle(ctx, cx - 12, cy - 14 + armLift, 2.8, skinColor, out, 1.2);
    fillRoundRect(ctx, cx + 9, cy - 27 + armLift, 6, 13, 3, shirtColor, out, 1.6);
    fillCircle(ctx, cx + 12, cy - 14 + armLift, 2.8, skinColor, out, 1.2);

    // Tronco com sombra lateral e gola
    const shirtGrad = ctx.createLinearGradient(cx - 11, cy - 28, cx + 11, cy - 10);
    shirtGrad.addColorStop(0, shirtColor);
    shirtGrad.addColorStop(1, 'rgba(0,0,0,0.25)');
    fillRoundRect(ctx, cx - 11, cy - 28, 22, 18, 6, shirtColor, out, 1.8);
    fillRoundRect(ctx, cx - 11, cy - 28, 22, 18, 6, shirtGrad);
    fillRoundRect(ctx, cx - 5, cy - 28, 10, 4, 2, '#f2e4c9');

    // Cabeça com gradiente sutil
    const faceGrad = ctx.createRadialGradient(cx - 3, cy - 40, 2, cx, cy - 37, 13);
    faceGrad.addColorStop(0, '#ffe0c2');
    faceGrad.addColorStop(0.7, skinColor);
    faceGrad.addColorStop(1, '#d99e73');
    fillCircle(ctx, cx, cy - 37, 12, faceGrad, out, 1.8);

    // Cabelo e Expressão
    if (dir === 'up') {
      fillCircle(ctx, cx, cy - 38, 12, hairColor, out, 1.8);
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy - 39, 12, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = hairColor;
      ctx.fill();
      ctx.strokeStyle = out;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      const eyeOffsetX = dir === 'left' ? -3.8 : dir === 'right' ? 3.8 : 0;
      if (dir === 'down') {
        fillEllipse(ctx, cx - 6, cy - 33, 2.4, 1.4, 'rgba(225, 110, 100, 0.32)');
        fillEllipse(ctx, cx + 6, cy - 33, 2.4, 1.4, 'rgba(225, 110, 100, 0.32)');
        fillCircle(ctx, cx - 4.2, cy - 35.5, 2, '#24140a');
        fillCircle(ctx, cx + 4.2, cy - 35.5, 2, '#24140a');
        fillCircle(ctx, cx - 4.8, cy - 36.2, 0.75, '#fff');
        fillCircle(ctx, cx + 3.6, cy - 36.2, 0.75, '#fff');
      } else {
        fillCircle(ctx, cx + eyeOffsetX, cy - 35.5, 2, '#24140a');
        fillCircle(ctx, cx + eyeOffsetX - 0.5, cy - 36.2, 0.7, '#fff');
      }
    }

    if (hasHat) {
      fillEllipse(ctx, cx, cy - 45, 16, 4.5, hatColor, out, 1.8);
      fillRoundRect(ctx, cx - 9, cy - 53, 18, 9, 4, hatColor, out, 1.8);
      ctx.fillStyle = '#b3432e';
      ctx.fillRect(cx - 8, cy - 47, 16, 2.5);
    }
  }

  function renderNpcPortrait(npc, containerEl) {
    containerEl.innerHTML = '';
    const c = makeCanvas(60, 60);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    drawCharacter(ctx, 30, 56, {
      dir: 'down',
      shirtColor: npc.shirtColor,
      hairColor: npc.hairColor,
      skinColor: npc.skinColor
    });
    containerEl.appendChild(c);
  }

  root.ValeDourado = root.ValeDourado || {};
  root.ValeDourado.SPRITES = {
    SEASON_PALETTES,
    getItemIconCanvas,
    renderItemToElement,
    drawTile,
    drawTilledAndCrop,
    drawWorldObject,
    drawCharacter,
    renderNpcPortrait
  };
})(window);
