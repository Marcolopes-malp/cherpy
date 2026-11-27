(function (root) {
  'use strict';

  const DATA = typeof module !== 'undefined' && module.exports
    ? require('./data')
    : root.ValeDourado.DATA;

  const { MAP_WIDTH, MAP_HEIGHT, TILES, SOLID_TILES } = DATA;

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

  function isFarmArea(x, y) {
    return x >= 2 && x <= 19 && y >= 4 && y <= 24;
  }

  function getLocationName(x, y) {
    if (x <= 19) return 'Fazenda Sol Nascente';
    if (x <= 24) return 'Rio Cristalino & Ponte';
    if (y <= 17) return 'Vila do Vale & Armazém';
    return 'Bosque Sul';
  }

  function createBaseMap() {
    const rng = makeRng(20261126);
    const tiles = [];

    for (let y = 0; y < MAP_HEIGHT; y++) {
      const row = [];
      for (let x = 0; x < MAP_WIDTH; x++) {
        // Bordas naturais com cerca/água/grama
        if (x >= 21 && x <= 23) {
          row.push(TILES.WATER);
        } else if (x >= 3 && x <= 18 && y >= 9 && y <= 23) {
          row.push(TILES.DIRT);
        } else {
          row.push(rng() < 0.14 ? TILES.GRASS_FLOWER : TILES.GRASS);
        }
      }
      tiles.push(row);
    }

    // Lagoa da fazenda (canto sudoeste da fazenda)
    for (let y = 18; y <= 20; y++) {
      for (let x = 4; x <= 7; x++) {
        tiles[y][x] = TILES.WATER;
      }
    }

    // Casa da Fazenda (x: 5..9, y: 4..7)
    for (let y = 4; y <= 5; y++) {
      for (let x = 5; x <= 9; x++) {
        tiles[y][x] = TILES.HOUSE_ROOF;
      }
    }
    for (let y = 6; y <= 7; y++) {
      for (let x = 5; x <= 9; x++) {
        tiles[y][x] = TILES.HOUSE_WALL;
      }
    }
    tiles[7][7] = TILES.DOOR;
    tiles[7][10] = TILES.SHIPPING_BIN;
    tiles[7][12] = TILES.WELL;
    tiles[7][14] = TILES.LAMP;

    // Caminho da fazenda até a ponte
    for (let y = 8; y <= 12; y++) {
      tiles[y][7] = TILES.PATH;
    }
    for (let x = 7; x <= 20; x++) {
      tiles[12][x] = TILES.PATH;
      tiles[13][x] = TILES.PATH;
    }

    // Ponte de madeira (x: 20..24, y: 12..13)
    for (let y = 12; y <= 13; y++) {
      for (let x = 20; x <= 24; x++) {
        tiles[y][x] = TILES.BRIDGE;
      }
    }

    // Píer de pesca (x: 19..22, y: 17)
    for (let x = 19; x <= 22; x++) {
      tiles[17][x] = TILES.PIER;
    }
    tiles[16][19] = TILES.PATH;
    tiles[15][19] = TILES.PATH;
    tiles[14][19] = TILES.PATH;

    // Caminho principal da Vila
    for (let x = 25; x <= 36; x++) {
      tiles[12][x] = TILES.PATH;
      tiles[13][x] = TILES.PATH;
    }
    // Praça central (x: 29..34, y: 10..15)
    for (let y = 10; y <= 15; y++) {
      for (let x = 29; x <= 34; x++) {
        tiles[y][x] = TILES.PATH;
      }
    }

    // Armazém do Pedro (x: 28..33, y: 4..7)
    for (let y = 4; y <= 5; y++) {
      for (let x = 28; x <= 33; x++) {
        tiles[y][x] = TILES.SHOP_ROOF;
      }
    }
    for (let y = 6; y <= 7; y++) {
      for (let x = 28; x <= 33; x++) {
        tiles[y][x] = TILES.SHOP_WALL;
      }
    }
    tiles[7][30] = TILES.SHOP_COUNTER;
    tiles[7][31] = TILES.SHOP_COUNTER;
    tiles[8][30] = TILES.PATH;
    tiles[8][31] = TILES.PATH;
    tiles[9][30] = TILES.PATH;
    tiles[9][31] = TILES.PATH;

    // Canteiros de flores e lampiões na vila
    tiles[10][28] = TILES.FLOWER_BED;
    tiles[10][35] = TILES.FLOWER_BED;
    tiles[15][28] = TILES.FLOWER_BED;
    tiles[15][35] = TILES.FLOWER_BED;
    tiles[11][28] = TILES.LAMP;
    tiles[11][35] = TILES.LAMP;
    tiles[14][28] = TILES.LAMP;
    tiles[14][35] = TILES.LAMP;

    // Caminho para o Bosque Sul
    for (let y = 16; y <= 22; y++) {
      tiles[y][31] = TILES.PATH;
    }

    // Cercado das bordas do vale
    for (let x = 0; x < MAP_WIDTH; x++) {
      if (x < 21 || x > 23) {
        tiles[0][x] = TILES.FENCE;
        tiles[MAP_HEIGHT - 1][x] = TILES.FENCE;
      }
    }
    for (let y = 0; y < MAP_HEIGHT; y++) {
      tiles[y][0] = TILES.FENCE;
      tiles[y][MAP_WIDTH - 1] = TILES.FENCE;
    }

    return tiles;
  }

  function generateInitialObjects(tiles, seed = 98765) {
    const rng = makeRng(seed);
    const objects = {};

    // Área limpa inicial perto da casa e caminho (x: 4..12, y: 8..14)
    const isStarterClear = (x, y) => (x >= 4 && x <= 12 && y >= 8 && y <= 14);

    for (let y = 2; y < MAP_HEIGHT - 2; y++) {
      for (let x = 2; x < MAP_WIDTH - 2; x++) {
        const t = tiles[y][x];
        if (SOLID_TILES.has(t) || t === TILES.PATH || t === TILES.BRIDGE || t === TILES.PIER || t === TILES.DOOR || t === TILES.FLOWER_BED) {
          continue;
        }
        // Não bloquear portas / saídas / NPCs
        if ((x === 7 && y === 8) || (x === 30 && y === 9) || (x === 20 && y === 16) || (x === 33 && y === 14)) {
          continue;
        }

        if (isFarmArea(x, y)) {
          if (isStarterClear(x, y)) continue;
          if (t === TILES.DIRT) {
            const roll = rng();
            if (roll < 0.08) {
              objects[tileKey(x, y)] = { type: 'tree', hp: 4 };
            } else if (roll < 0.17) {
              objects[tileKey(x, y)] = { type: 'rock', hp: 2 };
            } else if (roll < 0.30) {
              objects[tileKey(x, y)] = { type: 'weed', hp: 1 };
            }
          } else if (t === TILES.GRASS || t === TILES.GRASS_FLOWER) {
            if (rng() < 0.22) {
              objects[tileKey(x, y)] = { type: 'tree', hp: 4 };
            }
          }
        } else if (x >= 25 && y >= 17 && y <= 25) {
          // Bosque sul
          const roll = rng();
          if (roll < 0.14 && x !== 31) {
            objects[tileKey(x, y)] = { type: 'tree', hp: 4 };
          } else if (roll < 0.19 && x !== 31) {
            objects[tileKey(x, y)] = { type: 'rock', hp: 2 };
          }
        } else if (x >= 25 && y <= 3) {
          if (rng() < 0.25) {
            objects[tileKey(x, y)] = { type: 'tree', hp: 4 };
          }
        }
      }
    }

    // Plantio inicial simpático: 3 espaços já arados ou limpos perto da casa? Deixar limpo para o jogador arar!
    // Adicionar 3 frutas iniciais no bosque sul
    objects[tileKey(29, 20)] = { type: 'forage', itemId: 'wild_berry' };
    objects[tileKey(34, 21)] = { type: 'forage', itemId: 'golden_flower' };
    objects[tileKey(27, 23)] = { type: 'forage', itemId: 'mushroom' };

    return objects;
  }

  function isAdjacentToWater(tiles, x, y) {
    const dirs = [
      [0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]
    ];
    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(nx, ny)) continue;
      if (tiles[ny][nx] === TILES.WATER || tiles[ny][nx] === TILES.WELL) {
        return true;
      }
    }
    return false;
  }

  const exportsObj = {
    makeRng,
    tileKey,
    inBounds,
    isFarmArea,
    getLocationName,
    createBaseMap,
    generateInitialObjects,
    isAdjacentToWater
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  } else {
    root.ValeDourado = root.ValeDourado || {};
    root.ValeDourado.WORLD = exportsObj;
  }
})(typeof window !== 'undefined' ? window : globalThis);
