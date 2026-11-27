(function (root) {
  'use strict';

  const TILE_SIZE = 48;
  const RENDER_SCALE = 1;
  // Mundo aberto ampliado: a vila original (42x28) fica no centro de um vale de 96x72
  const MAP_WIDTH = 96;
  const MAP_HEIGHT = 72;
  const LEGACY_MAP_WIDTH = 42;
  const LEGACY_MAP_HEIGHT = 28;
  const VILLAGE_OFFSET_X = 27;
  const VILLAGE_OFFSET_Y = 22;
  const DAYS_PER_SEASON = 10;
  const INVENTORY_SIZE = 24;
  const HOTBAR_SIZE = 12;

  const SEASONS = ['Primavera', 'Verão', 'Outono', 'Inverno'];
  const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

  const TILES = {
    GRASS: 'grass',
    GRASS_FLOWER: 'grass_flower',
    DIRT: 'dirt',
    PATH: 'path',
    BRIDGE: 'bridge',
    PIER: 'pier',
    WATER: 'water',
    HOUSE_WALL: 'house_wall',
    HOUSE_ROOF: 'house_roof',
    DOOR: 'door',
    SHOP_WALL: 'shop_wall',
    SHOP_ROOF: 'shop_roof',
    SHOP_COUNTER: 'shop_counter',
    SHIPPING_BIN: 'shipping_bin',
    WELL: 'well',
    LAMP: 'lamp',
    FENCE: 'fence',
    FLOWER_BED: 'flower_bed',
    // Interior da casa da fazenda
    HOUSE_FLOOR: 'house_floor',
    BED: 'bed',
    DESK: 'desk',
    STORAGE: 'storage_chest',
    STOVE: 'stove',
    KITCHEN: 'kitchen_counter',
    FIREPLACE: 'fireplace',
    BOOKSHELF: 'bookshelf',
    WARDROBE: 'wardrobe',
    TABLE: 'table',
    // Paredão de pedra da cachoeira
    CLIFF: 'cliff'
  };

  // Móveis da casa (sólidos, interativos com E)
  const FURNITURE_TILES = new Set([
    TILES.BED, TILES.DESK, TILES.STORAGE, TILES.STOVE, TILES.KITCHEN,
    TILES.FIREPLACE, TILES.BOOKSHELF, TILES.WARDROBE, TILES.TABLE
  ]);

  const SOLID_TILES = new Set([
    TILES.WATER,
    TILES.HOUSE_WALL,
    TILES.HOUSE_ROOF,
    TILES.SHOP_WALL,
    TILES.SHOP_ROOF,
    TILES.SHOP_COUNTER,
    TILES.SHIPPING_BIN,
    TILES.WELL,
    TILES.LAMP,
    TILES.FENCE,
    TILES.CLIFF,
    ...FURNITURE_TILES
  ]);

  const CROPS = {
    parsnip: {
      id: 'parsnip',
      name: 'Chirívia',
      seedId: 'parsnip_seed',
      seasons: ['Primavera'],
      days: 3,
      regrowDays: 0,
      yieldMin: 1,
      yieldMax: 1,
      color: '#f2e0a4'
    },
    potato: {
      id: 'potato',
      name: 'Batata',
      seedId: 'potato_seed',
      seasons: ['Primavera'],
      days: 4,
      regrowDays: 0,
      yieldMin: 1,
      yieldMax: 2,
      bonusChance: 0.3,
      color: '#c99754'
    },
    strawberry: {
      id: 'strawberry',
      name: 'Morango',
      seedId: 'strawberry_seed',
      seasons: ['Primavera'],
      days: 5,
      regrowDays: 2,
      yieldMin: 1,
      yieldMax: 1,
      color: '#e64545'
    },
    melon: {
      id: 'melon',
      name: 'Melão',
      seedId: 'melon_seed',
      seasons: ['Verão'],
      days: 5,
      regrowDays: 0,
      yieldMin: 1,
      yieldMax: 1,
      color: '#f78896'
    },
    blueberry: {
      id: 'blueberry',
      name: 'Mirtilo',
      seedId: 'blueberry_seed',
      seasons: ['Verão'],
      days: 5,
      regrowDays: 2,
      yieldMin: 2,
      yieldMax: 2,
      color: '#466ee6'
    },
    corn: {
      id: 'corn',
      name: 'Milho',
      seedId: 'corn_seed',
      seasons: ['Verão', 'Outono'],
      days: 5,
      regrowDays: 3,
      yieldMin: 1,
      yieldMax: 1,
      color: '#f5d238'
    },
    pumpkin: {
      id: 'pumpkin',
      name: 'Abóbora',
      seedId: 'pumpkin_seed',
      seasons: ['Outono'],
      days: 6,
      regrowDays: 0,
      yieldMin: 1,
      yieldMax: 1,
      color: '#ea7a1f'
    },
    cranberry: {
      id: 'cranberry',
      name: 'Oxicoco',
      seedId: 'cranberry_seed',
      seasons: ['Outono'],
      days: 5,
      regrowDays: 2,
      yieldMin: 2,
      yieldMax: 2,
      color: '#c2233d'
    },
    winter_root: {
      id: 'winter_root',
      name: 'Raiz de Inverno',
      seedId: 'winter_root_seed',
      seasons: ['Inverno'],
      days: 3,
      regrowDays: 0,
      yieldMin: 1,
      yieldMax: 1,
      color: '#b08b63'
    },
    frost_bloom: {
      id: 'frost_bloom',
      name: 'Flor de Gelo',
      seedId: 'frost_bloom_seed',
      seasons: ['Inverno'],
      days: 5,
      regrowDays: 0,
      yieldMin: 1,
      yieldMax: 1,
      color: '#73dcff'
    }
  };

  const ITEMS = {
    // Ferramentas
    hoe: {
      id: 'hoe',
      name: 'Enxada',
      category: 'tool',
      toolType: 'hoe',
      description: 'Ara a terra da fazenda para plantar sementes.'
    },
    watering_can: {
      id: 'watering_can',
      name: 'Regador',
      category: 'tool',
      toolType: 'watering_can',
      description: 'Rega cultivos arados. Encha no poço, lagoa ou rio.'
    },
    scythe: {
      id: 'scythe',
      name: 'Foice',
      category: 'tool',
      toolType: 'scythe',
      description: 'Corta mato sem gastar energia e colhe plantas maduras.'
    },
    axe: {
      id: 'axe',
      name: 'Machado',
      category: 'tool',
      toolType: 'axe',
      description: 'Derruba árvores e troncos para obter madeira.'
    },
    pickaxe: {
      id: 'pickaxe',
      name: 'Picareta',
      category: 'tool',
      toolType: 'pickaxe',
      description: 'Quebra pedras e minérios. Também desfaz terra arada.'
    },
    fishing_rod: {
      id: 'fishing_rod',
      name: 'Vara de Pesca',
      category: 'tool',
      toolType: 'fishing_rod',
      description: 'Lance na água do rio ou lagoa para pescar.'
    },

    // Sementes
    parsnip_seed: {
      id: 'parsnip_seed',
      name: 'Semente de Chirívia',
      category: 'seed',
      cropId: 'parsnip',
      buyPrice: 20,
      sellPrice: 10,
      description: 'Primavera • Cresce em 3 dias.'
    },
    potato_seed: {
      id: 'potato_seed',
      name: 'Semente de Batata',
      category: 'seed',
      cropId: 'potato',
      buyPrice: 35,
      sellPrice: 15,
      description: 'Primavera • Cresce em 4 dias (chance de batata extra).'
    },
    strawberry_seed: {
      id: 'strawberry_seed',
      name: 'Semente de Morango',
      category: 'seed',
      cropId: 'strawberry',
      buyPrice: 65,
      sellPrice: 30,
      description: 'Primavera • 5 dias, depois produz a cada 2 dias!'
    },
    melon_seed: {
      id: 'melon_seed',
      name: 'Semente de Melão',
      category: 'seed',
      cropId: 'melon',
      buyPrice: 55,
      sellPrice: 25,
      description: 'Verão • Cresce em 5 dias.'
    },
    blueberry_seed: {
      id: 'blueberry_seed',
      name: 'Semente de Mirtilo',
      category: 'seed',
      cropId: 'blueberry',
      buyPrice: 70,
      sellPrice: 35,
      description: 'Verão • 5 dias, depois dá 2x frutos a cada 2 dias.'
    },
    corn_seed: {
      id: 'corn_seed',
      name: 'Semente de Milho',
      category: 'seed',
      cropId: 'corn',
      buyPrice: 75,
      sellPrice: 35,
      description: 'Verão e Outono • 5 dias, depois produz a cada 3 dias.'
    },
    pumpkin_seed: {
      id: 'pumpkin_seed',
      name: 'Semente de Abóbora',
      category: 'seed',
      cropId: 'pumpkin',
      buyPrice: 80,
      sellPrice: 40,
      description: 'Outono • Cresce em 6 dias. Alto valor!'
    },
    cranberry_seed: {
      id: 'cranberry_seed',
      name: 'Semente de Oxicoco',
      category: 'seed',
      cropId: 'cranberry',
      buyPrice: 85,
      sellPrice: 40,
      description: 'Outono • 5 dias, depois dá 2x frutos a cada 2 dias.'
    },
    winter_root_seed: {
      id: 'winter_root_seed',
      name: 'Semente de Raiz',
      category: 'seed',
      cropId: 'winter_root',
      buyPrice: 40,
      sellPrice: 20,
      description: 'Inverno • Raiz resistente ao frio. Cresce em 3 dias.'
    },
    frost_bloom_seed: {
      id: 'frost_bloom_seed',
      name: 'Semente Flor de Gelo',
      category: 'seed',
      cropId: 'frost_bloom',
      buyPrice: 80,
      sellPrice: 40,
      description: 'Inverno • Cresce em 5 dias. Flor rara e valiosa.'
    },
    mixed_seed: {
      id: 'mixed_seed',
      name: 'Semente Mista',
      category: 'seed',
      cropId: 'mixed',
      buyPrice: 0,
      sellPrice: 5,
      description: 'Cresce em uma planta aleatória da estação atual.'
    },

    // Colheitas
    parsnip: {
      id: 'parsnip',
      name: 'Chirívia',
      category: 'crop',
      sellPrice: 45,
      energyRestore: 15,
      description: 'Raiz doce da primavera. Restaura 15 de energia.'
    },
    potato: {
      id: 'potato',
      name: 'Batata',
      category: 'crop',
      sellPrice: 80,
      energyRestore: 20,
      description: 'Batata macia e nutritiva. Restaura 20 de energia.'
    },
    strawberry: {
      id: 'strawberry',
      name: 'Morango',
      category: 'crop',
      sellPrice: 65,
      energyRestore: 22,
      description: 'Fruta vermelha aromática. Restaura 22 de energia.'
    },
    melon: {
      id: 'melon',
      name: 'Melão',
      category: 'crop',
      sellPrice: 135,
      energyRestore: 35,
      description: 'Melão suculento de verão. Restaura 35 de energia.'
    },
    blueberry: {
      id: 'blueberry',
      name: 'Mirtilo',
      category: 'crop',
      sellPrice: 50,
      energyRestore: 15,
      description: 'Pequenas frutas doces. Restaura 15 de energia.'
    },
    corn: {
      id: 'corn',
      name: 'Milho',
      category: 'crop',
      sellPrice: 65,
      energyRestore: 18,
      description: 'Espiga dourada. Restaura 18 de energia.'
    },
    pumpkin: {
      id: 'pumpkin',
      name: 'Abóbora',
      category: 'crop',
      sellPrice: 210,
      energyRestore: 30,
      description: 'Abóbora gigante de outono. Muito valiosa!'
    },
    cranberry: {
      id: 'cranberry',
      name: 'Oxicoco',
      category: 'crop',
      sellPrice: 60,
      energyRestore: 15,
      description: 'Fruta ácida de outono. Restaura 15 de energia.'
    },
    winter_root: {
      id: 'winter_root',
      name: 'Raiz de Inverno',
      category: 'crop',
      sellPrice: 95,
      energyRestore: 22,
      description: 'Raiz crocante do inverno. Restaura 22 de energia.'
    },
    frost_bloom: {
      id: 'frost_bloom',
      name: 'Flor de Gelo',
      category: 'crop',
      sellPrice: 200,
      energyRestore: 12,
      description: 'Flor cristalina que brilha na neve.'
    },

    // Recursos
    wood: {
      id: 'wood',
      name: 'Madeira',
      category: 'resource',
      sellPrice: 3,
      description: 'Material resistente usado em construções e cercas.'
    },
    stone: {
      id: 'stone',
      name: 'Pedra',
      category: 'resource',
      sellPrice: 3,
      description: 'Pedra bruta útil para fabricação.'
    },
    fiber: {
      id: 'fiber',
      name: 'Fibra',
      category: 'resource',
      sellPrice: 2,
      description: 'Fibras vegetais colhidas de mato alto.'
    },
    copper_ore: {
      id: 'copper_ore',
      name: 'Minério de Cobre',
      category: 'resource',
      sellPrice: 15,
      description: 'Minério brilhante para melhorar ferramentas e aspersores.'
    },
    quartz: {
      id: 'quartz',
      name: 'Quartzo',
      category: 'resource',
      sellPrice: 35,
      description: 'Cristal claro encontrado em rochas.'
    },

    // Coleta selvagem
    wild_berry: {
      id: 'wild_berry',
      name: 'Amora Silvestre',
      category: 'forage',
      sellPrice: 20,
      energyRestore: 18,
      description: 'Fruta doce encontrada nos bosques. Restaura 18 de energia.'
    },
    golden_flower: {
      id: 'golden_flower',
      name: 'Flor Dourada',
      category: 'forage',
      sellPrice: 35,
      energyRestore: 8,
      description: 'Uma linda flor silvestre. Ótimo presente para moradores!'
    },
    mushroom: {
      id: 'mushroom',
      name: 'Cogumelo',
      category: 'forage',
      sellPrice: 40,
      energyRestore: 24,
      description: 'Cogumelo fresco do vale. Restaura 24 de energia.'
    },

    // Peixes
    sardine: {
      id: 'sardine',
      name: 'Sardinha',
      category: 'fish',
      sellPrice: 35,
      energyRestore: 15,
      difficulty: 0.28,
      description: 'Peixe comum de água doce. Restaura 15 de energia.'
    },
    trout: {
      id: 'trout',
      name: 'Truta do Rio',
      category: 'fish',
      sellPrice: 65,
      energyRestore: 25,
      difficulty: 0.44,
      description: 'Peixe ágil do rio cristalino. Restaura 25 de energia.'
    },
    catfish: {
      id: 'catfish',
      name: 'Peixe-Gato',
      category: 'fish',
      sellPrice: 100,
      energyRestore: 30,
      difficulty: 0.6,
      description: 'Gosta de dias chuvosos. Restaura 30 de energia.'
    },
    golden_carp: {
      id: 'golden_carp',
      name: 'Carpa Dourada',
      category: 'fish',
      sellPrice: 165,
      energyRestore: 40,
      difficulty: 0.72,
      description: 'Peixe raro de escamas brilhantes!'
    },
    old_boot: {
      id: 'old_boot',
      name: 'Bota Velha',
      category: 'fish',
      sellPrice: 2,
      difficulty: 0.14,
      description: 'Alguém perdeu isso no rio há muito tempo.'
    },

    // Consumíveis e Colocáveis
    coffee: {
      id: 'coffee',
      name: 'Café Quente',
      category: 'consumable',
      buyPrice: 60,
      sellPrice: 25,
      energyRestore: 40,
      speedBoostMs: 25000,
      description: 'Restaura 40 de energia e dá velocidade extra por 25s!'
    },
    berry_pie: {
      id: 'berry_pie',
      name: 'Torta de Amora',
      category: 'consumable',
      sellPrice: 55,
      energyRestore: 65,
      description: 'Sobremesa caseira deliciosa. Restaura 65 de energia.'
    },
    veggie_soup: {
      id: 'veggie_soup',
      name: 'Sopa de Legumes',
      category: 'consumable',
      dish: true,
      color: '#e3a33d',
      sellPrice: 95,
      energyRestore: 70,
      description: 'Caldo quentinho de chirívia e batata. Restaura 70 de energia.'
    },
    roasted_fish: {
      id: 'roasted_fish',
      name: 'Peixe Assado',
      category: 'consumable',
      dish: true,
      color: '#d98b4a',
      sellPrice: 80,
      energyRestore: 60,
      description: 'Sardinha assada na brasa com ervas. Restaura 60 de energia.'
    },
    mushroom_stew: {
      id: 'mushroom_stew',
      name: 'Ensopado de Cogumelos',
      category: 'consumable',
      dish: true,
      color: '#9a6a43',
      sellPrice: 150,
      energyRestore: 85,
      description: 'Cogumelos do bosque com batata. Restaura 85 de energia.'
    },
    corn_bread: {
      id: 'corn_bread',
      name: 'Pão de Milho',
      category: 'consumable',
      dish: true,
      color: '#f0c44e',
      sellPrice: 90,
      energyRestore: 50,
      description: 'Pão fofinho de fubá caseiro. Restaura 50 de energia.'
    },
    pumpkin_pie: {
      id: 'pumpkin_pie',
      name: 'Torta de Abóbora',
      category: 'consumable',
      dish: true,
      color: '#e2772f',
      sellPrice: 320,
      energyRestore: 100,
      description: 'A sobremesa mais famosa do outono. Restaura 100 de energia.'
    },
    sprinkler: {
      id: 'sprinkler',
      name: 'Aspersor',
      category: 'placeable',
      placeType: 'sprinkler',
      buyPrice: 130,
      sellPrice: 50,
      description: 'Coloque no solo para regar automaticamente os 4 lados toda manhã!'
    },
    scarecrow: {
      id: 'scarecrow',
      name: 'Espantalho',
      category: 'placeable',
      placeType: 'scarecrow',
      sellPrice: 25,
      description: 'Aumenta a chance de colheita Estrela ★ (+50% valor) em raio 3.'
    },
    wood_fence: {
      id: 'wood_fence',
      name: 'Cerca de Madeira',
      category: 'placeable',
      placeType: 'wood_fence',
      sellPrice: 4,
      description: 'Cerca decorativa para organizar sua fazenda.'
    }
  };

  // Receitas do fogão da casa
  const COOKING_RECIPES = [
    { id: 'cook_veggie_soup', outputId: 'veggie_soup', outputQty: 1, ingredients: [{ id: 'parsnip', qty: 1 }, { id: 'potato', qty: 1 }] },
    { id: 'cook_roasted_fish', outputId: 'roasted_fish', outputQty: 1, ingredients: [{ id: 'sardine', qty: 1 }, { id: 'wood', qty: 1 }] },
    { id: 'cook_mushroom_stew', outputId: 'mushroom_stew', outputQty: 1, ingredients: [{ id: 'mushroom', qty: 2 }, { id: 'potato', qty: 1 }] },
    { id: 'cook_corn_bread', outputId: 'corn_bread', outputQty: 1, ingredients: [{ id: 'corn', qty: 2 }] },
    { id: 'cook_pumpkin_pie', outputId: 'pumpkin_pie', outputQty: 1, ingredients: [{ id: 'pumpkin', qty: 1 }, { id: 'wild_berry', qty: 2 }] },
    { id: 'cook_berry_pie', outputId: 'berry_pie', outputQty: 1, ingredients: [{ id: 'wild_berry', qty: 3 }] }
  ];

  // Cores de camisa do guarda-roupa
  const SHIRT_COLORS = ['#c94c38', '#2d6fa3', '#4f9e2d', '#8d4ea3', '#e0a53a', '#2b9178', '#5b4a3a', '#e5e0d2'];

  // Livros da estante: dicas do vale
  const BOOK_TIPS = [
    'Diário do Avô: "Regue as plantas toda manhã. Em dias de chuva, o céu faz isso por você."',
    'Almanaque do Vale: as pedras da Pedreira da Montanha, a leste, escondem muito cobre.',
    'Guia do Pescador: quando chove, o Peixe-Gato aparece com muito mais frequência.',
    'Receitas da Vovó: Sopa de Legumes leva só uma chirívia e uma batata. Simples e restaura bastante energia!',
    'Botânica de Luna: os cogumelos crescem à sombra das árvores da Floresta do Norte.',
    'Manual da Fazenda: aspersores regam os 4 vizinhos sozinhos ao amanhecer.',
    'Anotação na margem: "Dá para atravessar o rio nadando, mas a ponte da vila é mais rápida."',
    'Lenda do Vale: dizem que a Carpa Dourada só aparece para quem tem paciência no outono.'
  ];

  const CRAFTING_RECIPES = [
    {
      id: 'craft_sprinkler',
      outputId: 'sprinkler',
      outputQty: 1,
      ingredients: [
        { id: 'copper_ore', qty: 3 },
        { id: 'stone', qty: 8 }
      ]
    },
    {
      id: 'craft_scarecrow',
      outputId: 'scarecrow',
      outputQty: 1,
      ingredients: [
        { id: 'wood', qty: 15 },
        { id: 'fiber', qty: 10 }
      ]
    },
    {
      id: 'craft_fence',
      outputId: 'wood_fence',
      outputQty: 2,
      ingredients: [
        { id: 'wood', qty: 4 }
      ]
    },
    {
      id: 'craft_pie',
      outputId: 'berry_pie',
      outputQty: 1,
      ingredients: [
        { id: 'wild_berry', qty: 3 }
      ]
    }
  ];

  const SHOP_UPGRADES = [
    {
      id: 'watering_can_lv2',
      name: 'Regador de Cobre',
      description: 'Rega 3 blocos à frente de uma vez e armazena 40 cargas de água.',
      costGold: 220,
      costItems: [{ id: 'copper_ore', qty: 5 }]
    },
    {
      id: 'hoe_lv2',
      name: 'Enxada de Cobre',
      description: 'Ara até 3 blocos à frente com um único golpe.',
      costGold: 220,
      costItems: [{ id: 'copper_ore', qty: 5 }]
    },
    {
      id: 'stamina_boost',
      name: 'Fruta Estelar do Vale',
      description: 'Aumenta permanentemente sua energia máxima em +50 (até 2x).',
      costGold: 320,
      costItems: []
    }
  ];

  const NPCS = {
    pedro: {
      id: 'pedro',
      name: 'Pedro',
      role: 'Comerciante do Armazém',
      homeX: 57,
      homeY: 31,
      shirtColor: '#2d6fa3',
      hairColor: '#5c381c',
      skinColor: '#f3c196',
      lovedGifts: ['golden_flower', 'coffee', 'pumpkin'],
      likedGifts: ['parsnip', 'potato', 'melon', 'quartz'],
      dialogues: {
        Primavera: [
          'Bem-vindo ao Armazém! Chirívias crescem rápido e garantem um ótimo começo.',
          'Se achar minério de cobre nas pedras, traga aqui para melhorar suas ferramentas!',
          'Dica: deixe colheitas na Caixa de Entregas ao lado de sua casa para receber ouro ao amanhecer.'
        ],
        Verão: [
          'O sol de verão é perfeito para melões e mirtilos!',
          'Já experimentou plantar milho? Ele continua produzindo até o outono.'
        ],
        Outono: [
          'Adoro o cheiro do outono! Abóboras demoram um pouco, mas valem ouro.',
          'Dias chuvosos economizam seu trabalho no regador.'
        ],
        Inverno: [
          'Mesmo no frio, nossas Raízes de Inverno e Flores de Gelo crescem firme!'
        ]
      }
    },
    marina: {
      id: 'marina',
      name: 'Marina',
      role: 'Pescadora do Rio',
      homeX: 47,
      homeY: 38,
      shirtColor: '#2b9178',
      hairColor: '#b93f28',
      skinColor: '#f6c8a4',
      lovedGifts: ['golden_carp', 'trout', 'berry_pie'],
      likedGifts: ['sardine', 'catfish', 'strawberry'],
      dialogues: {
        Primavera: [
          'O rio está calmo hoje. Fique na ponta do píer e lance a vara para pescar!',
          'Quando chove, o Peixe-Gato aparece com muito mais frequência.'
        ],
        Verão: [
          'Nas tardes quentes as trutas nadam perto da ponte.',
          'Se segurar a barra verde em cima do peixe, ele se rende rápido!'
        ],
        Outono: [
          'As folhas caindo no rio atraem a rara Carpa Dourada.',
          'Peixes também restauram energia quando você precisa continuar trabalhando!'
        ],
        Inverno: [
          'A água está gelada, mas os peixes continuam ativos por baixo.'
        ]
      }
    },
    luna: {
      id: 'luna',
      name: 'Luna',
      role: 'Botânica da Praça',
      homeX: 60,
      homeY: 36,
      shirtColor: '#8d4ea3',
      hairColor: '#f0cc66',
      skinColor: '#f8d0b2',
      lovedGifts: ['frost_bloom', 'strawberry', 'mushroom', 'golden_flower'],
      likedGifts: ['blueberry', 'cranberry', 'wild_berry'],
      dialogues: {
        Primavera: [
          'O mato alto da fazenda às vezes esconde Sementes Mistas!',
          'Construir um Espantalho deixa suas colheitas ainda mais bonitas e valiosas.'
        ],
        Verão: [
          'Procure amoras silvestres e flores douradas ao sul da vila todos os dias.',
          'Aspersores poupam tanta energia pela manhã!'
        ],
        Outono: [
          'Os cogumelos crescem perto das árvores no bosque sul.',
          'O vale parece ainda mais aconchegante quando os lampiões acendem à noite.'
        ],
        Inverno: [
          'A Flor de Gelo é minha planta favorita de todo o ano.'
        ]
      }
    }
  };

  function getShopSeedIdsForSeason(season) {
    return Object.values(ITEMS)
      .filter((item) => {
        if (item.category !== 'seed' || !item.buyPrice) return false;
        const crop = CROPS[item.cropId];
        return crop && crop.seasons.includes(season);
      })
      .map((item) => item.id);
  }

  function getMixedCropForSeason(season, rng) {
    const valid = Object.values(CROPS).filter((c) => c.seasons.includes(season));
    if (valid.length === 0) return 'parsnip';
    const r = typeof rng === 'function' ? rng() : Math.random();
    return valid[Math.floor(r * valid.length) % valid.length].id;
  }

  const ANIMALS = {
    chicken: {
      id: 'chicken',
      speciesName: 'Galinha',
      soundText: 'Pó-pó!',
      speed: 0.72,
      canSwim: false,
      boxW: 0.55,
      boxH: 0.55,
      color2d: '#9c5a32',
      accent2d: '#e8523f'
    },
    duck: {
      id: 'duck',
      speciesName: 'Pato',
      soundText: 'Quack!',
      speed: 0.68,
      canSwim: true,
      boxW: 0.55,
      boxH: 0.50,
      color2d: '#f5efe0',
      accent2d: '#f2a134'
    },
    pig: {
      id: 'pig',
      speciesName: 'Porquinho',
      soundText: 'Oinc-oinc!',
      speed: 0.62,
      canSwim: false,
      boxW: 0.75,
      boxH: 0.68,
      color2d: '#f5b0b6',
      accent2d: '#d97a86'
    },
    sheep: {
      id: 'sheep',
      speciesName: 'Ovelha',
      soundText: 'Mééé!',
      speed: 0.56,
      canSwim: false,
      boxW: 0.80,
      boxH: 0.78,
      color2d: '#f7f5ee',
      accent2d: '#4b4540'
    },
    cow: {
      id: 'cow',
      speciesName: 'Vaquinha',
      soundText: 'Muuu!',
      speed: 0.50,
      canSwim: false,
      boxW: 0.95,
      boxH: 1.05,
      color2d: '#f5f2eb',
      accent2d: '#2c2927'
    }
  };

  const FARM_ANIMALS_SPAWNS = [
    // Galinheiro (leste da casa)
    { id: 'chicken_1', species: 'chicken', name: 'Pipoca',     x: 38, y: 27, radius: 3.2 },
    { id: 'chicken_2', species: 'chicken', name: 'Coco',       x: 39, y: 27, radius: 3.2 },
    { id: 'chicken_3', species: 'chicken', name: 'Pintadinha', x: 40, y: 27, radius: 3.2 },
    // Lagoa da Fazenda & Lago Espelhado (patos nadadores)
    { id: 'duck_1',    species: 'duck',    name: 'Quack',      x: 32, y: 41, radius: 2.2 },
    { id: 'duck_2',    species: 'duck',    name: 'Pluma',      x: 33, y: 40, radius: 2.2 },
    { id: 'duck_3',    species: 'duck',    name: 'Marreco',    x: 15, y: 34, radius: 3.6 },
    // Pasto Principal (Celeiro Grande & Poço do Pasto)
    { id: 'cow_1',     species: 'cow',     name: 'Mimosa',     x: 21, y: 30, radius: 4.0 },
    { id: 'cow_2',     species: 'cow',     name: 'Estrela',    x: 24, y: 31, radius: 4.0 },
    { id: 'sheep_1',   species: 'sheep',   name: 'Nuvem',      x: 22, y: 33, radius: 3.8 },
    { id: 'sheep_2',   species: 'sheep',   name: 'Floco',      x: 25, y: 34, radius: 3.8 },
    // Galpão Aberto (pasto sul-oeste)
    { id: 'pig_1',     species: 'pig',     name: 'Torresmo',   x: 18, y: 39, radius: 3.4 },
    { id: 'pig_2',     species: 'pig',     name: 'Bolinha',    x: 24, y: 40, radius: 3.4 },
    // Estábulo da Vila (leste da praça)
    { id: 'cow_3',     species: 'cow',     name: 'Malhada',    x: 64, y: 41, radius: 3.6 },
    { id: 'sheep_3',   species: 'sheep',   name: 'Algodão',    x: 66, y: 41, radius: 3.6 },
    { id: 'chicken_4', species: 'chicken', name: 'Canela',     x: 62, y: 38, radius: 3.0 }
  ];

  const exportsObj = {
    TILE_SIZE,
    RENDER_SCALE,
    MAP_WIDTH,
    MAP_HEIGHT,
    LEGACY_MAP_WIDTH,
    LEGACY_MAP_HEIGHT,
    VILLAGE_OFFSET_X,
    VILLAGE_OFFSET_Y,
    DAYS_PER_SEASON,
    INVENTORY_SIZE,
    HOTBAR_SIZE,
    SEASONS,
    WEEKDAYS,
    TILES,
    SOLID_TILES,
    CROPS,
    ITEMS,
    CRAFTING_RECIPES,
    COOKING_RECIPES,
    SHIRT_COLORS,
    BOOK_TIPS,
    FURNITURE_TILES,
    SHOP_UPGRADES,
    NPCS,
    ANIMALS,
    FARM_ANIMALS_SPAWNS,
    getShopSeedIdsForSeason,
    getMixedCropForSeason
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  } else {
    root.ValeDourado = root.ValeDourado || {};
    root.ValeDourado.DATA = exportsObj;
  }
})(typeof window !== 'undefined' ? window : globalThis);
