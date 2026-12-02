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
  // Crescimento das plantas pelo relógio do jogo: cada "dia" de cultivo de CROPS[].days dura isto em minutos do
  // jogo (240 = 4 horas ≈ 100 s reais; a chirívia, com 3, fica pronta em 12 horas do jogo ≈ 5 min reais)
  const CROP_DAY_MINUTES = 240;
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
    MAILBOX: 'mailbox',
    CAVE_FLOOR: 'cave_floor',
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
    TILES.MAILBOX,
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
    amethyst: {
      id: 'amethyst',
      name: 'Ametista Cristalina',
      category: 'resource',
      sellPrice: 125,
      description: 'Drusa violeta bioluminescente encontrada na Caverna atrás da Cachoeira.'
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
    glow_mushroom: {
      id: 'glow_mushroom',
      name: 'Cogumelo Luminescente',
      category: 'forage',
      sellPrice: 90,
      energyRestore: 55,
      description: 'Cogumelo azul brilhante da Caverna da Cachoeira. Restaura 55 de energia.'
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
    ghost_fish: {
      id: 'ghost_fish',
      name: 'Peixe-Fantasma Cristalino',
      category: 'fish',
      sellPrice: 260,
      energyRestore: 65,
      difficulty: 0.68,
      description: 'Peixe translúcido e luminoso que habita o lago subterrâneo atrás da Cachoeira.'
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
      description: 'Coloque no solo para regar sozinho a área 3x3 em volta (8 blocos) toda manhã!'
    },
    scarecrow: {
      id: 'scarecrow',
      name: 'Espantalho',
      category: 'placeable',
      placeType: 'scarecrow',
      buyPrice: 180,
      sellPrice: 25,
      description: 'Aumenta a chance de colheita Estrela ★ (+50% valor) em raio 3.'
    },
    wood_fence: {
      id: 'wood_fence',
      name: 'Cerca de Madeira',
      category: 'placeable',
      placeType: 'wood_fence',
      buyPrice: 15,
      sellPrice: 4,
      description: 'Cerca para organizar sua fazenda e o pasto dos animais.'
    },
    garden_lamp: {
      id: 'garden_lamp',
      name: 'Lampião de Jardim',
      category: 'placeable',
      placeType: 'garden_lamp',
      buyPrice: 95,
      sellPrice: 35,
      description: 'Coloque em qualquer lugar para iluminar sua fazenda com luz quente à noite!'
    },
    wooden_bench: {
      id: 'wooden_bench',
      name: 'Banco de Madeira',
      category: 'placeable',
      placeType: 'wooden_bench',
      buyPrice: 110,
      sellPrice: 40,
      description: 'Banco aconchegante de jardim para admirar o pôr do sol e tirar fotos.'
    },
    flower_arch: {
      id: 'flower_arch',
      name: 'Arco de Flores',
      category: 'placeable',
      placeType: 'flower_arch',
      buyPrice: 190,
      sellPrice: 70,
      description: 'Arco florido artesanal que decora entradas e jardins (você passa por baixo).'
    },
    stone_path_item: {
      id: 'stone_path_item',
      name: 'Lajota de Caminho',
      category: 'placeable',
      placeType: 'stone_path_item',
      buyPrice: 18,
      sellPrice: 6,
      description: 'Caminho de pedras rústicas colocável sobre a grama ou terra.'
    },

    // Rancho: produtos dos animais
    egg: {
      id: 'egg',
      name: 'Ovo',
      category: 'animal',
      sellPrice: 40,
      description: 'Ovo fresquinho do galinheiro. Base de omeletes, panquecas e bolos.'
    },
    duck_egg: {
      id: 'duck_egg',
      name: 'Ovo de Pata',
      category: 'animal',
      sellPrice: 80,
      description: 'Ovo grande e cremoso. Vale como ovo em qualquer receita.'
    },
    milk: {
      id: 'milk',
      name: 'Leite',
      category: 'animal',
      sellPrice: 95,
      energyRestore: 20,
      description: 'Leite fresco da vaca. Restaura 20 de energia ou vira queijo e pudim.'
    },
    wool: {
      id: 'wool',
      name: 'Lã',
      category: 'animal',
      sellPrice: 240,
      description: 'Lã macia tosquiada da ovelha. Vale um bom dinheiro!'
    },
    truffle: {
      id: 'truffle',
      name: 'Trufa',
      category: 'animal',
      sellPrice: 180,
      description: 'Iguaria rara que os porcos farejam e desenterram em dias de sol.'
    },
    hay: {
      id: 'hay',
      name: 'Feno',
      category: 'feed',
      buyPrice: 10,
      sellPrice: 2,
      description: 'Comida dos animais na chuva e no inverno. Guarde no Silo ou dê na mão.'
    },
    milk_pail: {
      id: 'milk_pail',
      name: 'Balde de Ordenha',
      category: 'tool',
      toolType: 'milk_pail',
      buyPrice: 300,
      description: 'Use numa vaca adulta para tirar o leite do dia.'
    },
    shears: {
      id: 'shears',
      name: 'Tesoura de Tosa',
      category: 'tool',
      toolType: 'shears',
      buyPrice: 300,
      description: 'Use numa ovelha com a lã crescida para tosquiar.'
    },

    // Despensa e fazenda (Armazém do Pedro)
    wheat_flour: {
      id: 'wheat_flour',
      name: 'Farinha de Trigo',
      category: 'ingredient',
      buyPrice: 30,
      sellPrice: 12,
      description: 'Ingrediente de panquecas e pão de queijo.'
    },
    sugar: {
      id: 'sugar',
      name: 'Açúcar',
      category: 'ingredient',
      buyPrice: 25,
      sellPrice: 10,
      description: 'Adoça pudins e bolos.'
    },
    fertilizer_quality: {
      id: 'fertilizer_quality',
      name: 'Adubo de Qualidade',
      category: 'fertilizer',
      fertilizer: 'quality',
      buyPrice: 40,
      sellPrice: 10,
      description: 'Espalhe na terra arada: muito mais chance de colheita Estrela ★.'
    },
    fertilizer_speed: {
      id: 'fertilizer_speed',
      name: 'Adubo Rápido',
      category: 'fertilizer',
      fertilizer: 'speed',
      buyPrice: 60,
      sellPrice: 15,
      description: 'Espalhe na terra arada: a planta cresce cerca de 1/3 mais rápido.'
    },
    bouquet: {
      id: 'bouquet',
      name: 'Buquê de Flores',
      category: 'gift',
      buyPrice: 120,
      sellPrice: 40,
      description: 'Todo morador do vale adora receber um buquê!'
    },

    // Kits de construção (Mesa de Fabricação -> Construções)
    kit_coop: {
      id: 'kit_coop',
      name: 'Kit Galinheiro',
      category: 'placeable',
      placeType: 'building',
      buildingType: 'coop',
      description: 'Mire no chão da fazenda e clique com o botão direito para construir.'
    },
    kit_barn: {
      id: 'kit_barn',
      name: 'Kit Estábulo',
      category: 'placeable',
      placeType: 'building',
      buildingType: 'barn',
      description: 'Mire no chão da fazenda e clique com o botão direito para construir.'
    },
    kit_big_barn: {
      id: 'kit_big_barn',
      name: 'Kit Celeiro Grande',
      category: 'placeable',
      placeType: 'building',
      buildingType: 'big_barn',
      description: 'Mire no chão da fazenda e clique com o botão direito para construir.'
    },

    // Pratos do rancho (fogão da casa)
    fried_egg: {
      id: 'fried_egg',
      name: 'Ovo Frito',
      category: 'consumable',
      dish: true,
      color: '#f6d34a',
      sellPrice: 70,
      energyRestore: 40,
      description: 'Gema molinha na frigideira. Restaura 40 de energia.'
    },
    omelette: {
      id: 'omelette',
      name: 'Omelete',
      category: 'consumable',
      dish: true,
      color: '#f2c84b',
      sellPrice: 220,
      energyRestore: 90,
      description: 'Ovos batidos com leite. Restaura 90 de energia.'
    },
    cheese: {
      id: 'cheese',
      name: 'Queijo Minas',
      category: 'consumable',
      dish: true,
      color: '#f5e7b8',
      sellPrice: 230,
      energyRestore: 50,
      description: 'Queijo fresco feito com o leite da fazenda. Restaura 50 de energia.'
    },
    pancakes: {
      id: 'pancakes',
      name: 'Panquecas',
      category: 'consumable',
      dish: true,
      color: '#e0a556',
      sellPrice: 210,
      energyRestore: 80,
      description: 'Pilha de panquecas douradas. Restaura 80 de energia.'
    },
    pudding: {
      id: 'pudding',
      name: 'Pudim de Leite',
      category: 'consumable',
      dish: true,
      color: '#e39a3b',
      sellPrice: 420,
      energyRestore: 120,
      description: 'Pudim com calda de caramelo. Restaura 120 de energia.'
    },
    // Receitas secretas (chegam por carta quando a amizade cresce)
    doce_de_abobora: {
      id: 'doce_de_abobora',
      name: 'Doce de Abóbora da Vovó',
      category: 'consumable',
      dish: true,
      color: '#e8822f',
      sellPrice: 460,
      energyRestore: 125,
      description: 'Receita secreta do Pedro: abóbora cozida devagar no açúcar e no leite. Restaura 125 de energia.'
    },
    moqueca: {
      id: 'moqueca',
      name: 'Moqueca do Rio',
      category: 'consumable',
      dish: true,
      color: '#e0692c',
      sellPrice: 340,
      energyRestore: 130,
      description: 'Receita secreta da Marina: peixes do rio cozidos com batata. Restaura 130 de energia.'
    },
    cha_luminoso: {
      id: 'cha_luminoso',
      name: 'Chá Luminoso',
      category: 'consumable',
      dish: true,
      color: '#38d6f0',
      sellPrice: 300,
      energyRestore: 160,
      description: 'Receita secreta da Luna: cogumelo da caverna com amora. Brilha no escuro! Restaura 160 de energia.'
    },
    pao_de_queijo: {
      id: 'pao_de_queijo',
      name: 'Pão de Queijo',
      category: 'consumable',
      dish: true,
      color: '#f3cf6a',
      sellPrice: 380,
      energyRestore: 110,
      description: 'Quentinho e puxa-puxa. Restaura 110 de energia.'
    },
    truffle_omelette: {
      id: 'truffle_omelette',
      name: 'Omelete de Trufa',
      category: 'consumable',
      dish: true,
      color: '#d9b24a',
      sellPrice: 480,
      energyRestore: 140,
      description: 'Omelete perfumada com trufa do porco. Restaura 140 de energia.'
    },
    corn_cake: {
      id: 'corn_cake',
      name: 'Bolo de Fubá',
      category: 'consumable',
      dish: true,
      color: '#f0c040',
      sellPrice: 400,
      energyRestore: 130,
      description: 'Bolo de milho fofinho da vovó. Restaura 130 de energia.'
    }
  };

  // Ingrediente que aceita substitutos (ovo de pata vale como ovo)
  const INGREDIENT_GROUPS = {
    egg: ['egg', 'duck_egg']
  };

  // Receitas do fogão da casa
  const COOKING_RECIPES = [
    { id: 'cook_veggie_soup', outputId: 'veggie_soup', outputQty: 1, ingredients: [{ id: 'parsnip', qty: 1 }, { id: 'potato', qty: 1 }] },
    { id: 'cook_roasted_fish', outputId: 'roasted_fish', outputQty: 1, ingredients: [{ id: 'sardine', qty: 1 }, { id: 'wood', qty: 1 }] },
    { id: 'cook_mushroom_stew', outputId: 'mushroom_stew', outputQty: 1, ingredients: [{ id: 'mushroom', qty: 2 }, { id: 'potato', qty: 1 }] },
    { id: 'cook_corn_bread', outputId: 'corn_bread', outputQty: 1, ingredients: [{ id: 'corn', qty: 2 }] },
    { id: 'cook_pumpkin_pie', outputId: 'pumpkin_pie', outputQty: 1, ingredients: [{ id: 'pumpkin', qty: 1 }, { id: 'wild_berry', qty: 2 }] },
    { id: 'cook_berry_pie', outputId: 'berry_pie', outputQty: 1, ingredients: [{ id: 'wild_berry', qty: 3 }] },
    // Rancho: ovos, leite e trufas
    { id: 'cook_fried_egg', outputId: 'fried_egg', outputQty: 1, ingredients: [{ id: 'egg', qty: 1 }] },
    { id: 'cook_omelette', outputId: 'omelette', outputQty: 1, ingredients: [{ id: 'egg', qty: 2 }, { id: 'milk', qty: 1 }] },
    { id: 'cook_cheese', outputId: 'cheese', outputQty: 1, ingredients: [{ id: 'milk', qty: 2 }] },
    { id: 'cook_pancakes', outputId: 'pancakes', outputQty: 1, ingredients: [{ id: 'egg', qty: 1 }, { id: 'milk', qty: 1 }, { id: 'wheat_flour', qty: 1 }] },
    { id: 'cook_pudding', outputId: 'pudding', outputQty: 1, ingredients: [{ id: 'egg', qty: 2 }, { id: 'milk', qty: 2 }, { id: 'sugar', qty: 1 }] },
    { id: 'cook_pao_de_queijo', outputId: 'pao_de_queijo', outputQty: 1, ingredients: [{ id: 'cheese', qty: 1 }, { id: 'egg', qty: 1 }, { id: 'wheat_flour', qty: 1 }] },
    { id: 'cook_truffle_omelette', outputId: 'truffle_omelette', outputQty: 1, ingredients: [{ id: 'egg', qty: 2 }, { id: 'truffle', qty: 1 }] },
    { id: 'cook_corn_cake', outputId: 'corn_cake', outputQty: 1, ingredients: [{ id: 'egg', qty: 2 }, { id: 'milk', qty: 1 }, { id: 'corn', qty: 2 }, { id: 'sugar', qty: 1 }] },
    // Secretas: só aparecem no fogão depois da carta do morador
    { id: 'cook_doce_de_abobora', outputId: 'doce_de_abobora', outputQty: 1, secret: true, ingredients: [{ id: 'pumpkin', qty: 1 }, { id: 'sugar', qty: 1 }, { id: 'milk', qty: 1 }] },
    { id: 'cook_moqueca', outputId: 'moqueca', outputQty: 1, secret: true, ingredients: [{ id: 'trout', qty: 1 }, { id: 'sardine', qty: 1 }, { id: 'potato', qty: 1 }] },
    { id: 'cook_cha_luminoso', outputId: 'cha_luminoso', outputQty: 1, secret: true, ingredients: [{ id: 'glow_mushroom', qty: 1 }, { id: 'wild_berry', qty: 1 }] }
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
    'Manual da Fazenda: aspersores regam sozinhos os 8 blocos em volta (3x3) ao amanhecer.',
    'Anotação na margem: "Dá para atravessar o rio nadando, mas a ponte da vila é mais rápida."',
    'Lenda do Vale: dizem que a Carpa Dourada só aparece para quem tem paciência no outono.',
    'Caderno do Rancho: animal feliz é animal alimentado e com carinho todo dia. Com 3 corações, um casal no mesmo abrigo pode ter filhotes!',
    'Caderno do Rancho: no sol eles pastam sozinhos; na chuva e no inverno comem o feno do Silo. Cortar mato com a foice enche o Silo.'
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
    },
    {
      id: 'craft_garden_lamp',
      outputId: 'garden_lamp',
      outputQty: 1,
      ingredients: [
        { id: 'wood', qty: 6 },
        { id: 'copper_ore', qty: 1 }
      ]
    },
    {
      id: 'craft_wooden_bench',
      outputId: 'wooden_bench',
      outputQty: 1,
      ingredients: [
        { id: 'wood', qty: 12 }
      ]
    },
    {
      id: 'craft_flower_arch',
      outputId: 'flower_arch',
      outputQty: 1,
      ingredients: [
        { id: 'wood', qty: 10 },
        { id: 'fiber', qty: 6 },
        { id: 'golden_flower', qty: 1 }
      ]
    },
    {
      id: 'craft_stone_path',
      outputId: 'stone_path_item',
      outputQty: 2,
      ingredients: [
        { id: 'stone', qty: 4 }
      ]
    }
  ];

  // Construções do rancho: viram um kit na mochila e são colocadas no mundo pelo jogador.
  // size = [largura (x), fundo (y)] em tiles com a porta virada para o sul (+y).
  const RANCH_BUILDINGS = {
    coop: {
      id: 'coop',
      name: 'Galinheiro',
      kind: 'coop',
      model: 'ChickenCoop',
      scale: 1.0,
      size: [3, 3],
      capacity: 6,
      houses: 'coop',
      kitId: 'kit_coop',
      roam: 2.8,
      wallTop: 1.45,
      ridge: 1.85,
      halfDepth: 1.1,
      interactY: 1.6,
      cost: { gold: 300, items: [{ id: 'wood', qty: 50 }, { id: 'stone', qty: 15 }, { id: 'fiber', qty: 10 }] },
      desc: 'Abrigo de galinhas e patos. Cabem 6 aves, com ninho para os ovos.'
    },
    barn: {
      id: 'barn',
      name: 'Estábulo',
      kind: 'barn',
      model: 'SmallBarn',
      scale: 0.68,
      size: [4, 4],
      capacity: 4,
      houses: 'barn',
      kitId: 'kit_barn',
      roam: 3.6,
      wallTop: 1.7,
      ridge: 3.2,
      halfDepth: 1.8,
      interactY: 2.0,
      cost: { gold: 700, items: [{ id: 'wood', qty: 90 }, { id: 'stone', qty: 30 }] },
      desc: 'Celeiro aconchegante para vacas, ovelhas e porcos. Cabem 4 animais nas baias.'
    },
    big_barn: {
      id: 'big_barn',
      name: 'Celeiro Grande',
      kind: 'barn',
      model: 'BigBarn',
      scale: 1.04,
      size: [6, 6],
      capacity: 10,
      houses: 'barn',
      kitId: 'kit_big_barn',
      roam: 4.4,
      wallTop: 2.45,
      ridge: 4.75,
      halfDepth: 2.7,
      interactY: 2.3,
      cost: { gold: 1600, items: [{ id: 'wood', qty: 160 }, { id: 'stone', qty: 60 }, { id: 'copper_ore', qty: 6 }] },
      desc: 'Celeirão amplo para o rebanho todo. Cabem 10 animais grandes nas baias.'
    }
  };

  // Silo & Paiol da fazenda: estoque de feno usado à noite quando os animais não pastam
  const SILO_CAPACITY = 240;

  // Prateleiras do Armazém do Pedro (além das sementes da estação)
  const SHOP_STOCK = [
    { title: 'Rancho', items: ['hay', 'milk_pail', 'shears'] },
    { title: 'Despensa', items: ['wheat_flour', 'sugar', 'coffee'] },
    { title: 'Fazenda', items: ['sprinkler', 'fertilizer_quality', 'fertilizer_speed', 'scarecrow', 'wood_fence'] },
    { title: 'Decoração', items: ['garden_lamp', 'wooden_bench', 'flower_arch', 'stone_path_item'] },
    { title: 'Presentes', items: ['bouquet'] }
  ];

  // Eventos econômicos dinâmicos do "Jornal do Vale" (Economia Viva)
  const MARKET_EVENTS = [
    {
      id: 'steady',
      title: 'Mercado Estável no Vale',
      headline: 'Comércio local opera com preços habituais hoje.',
      bonusText: 'Preços padrão',
      multiplier: 1.0,
      items: [],
      categories: []
    },
    {
      id: 'cold_front_soups',
      title: 'Frente Fria na Serra!',
      headline: 'Moradores procuram pratos quentes: Sopas, Ensopados e Café valem o DOBRO hoje!',
      bonusText: '+100% em Sopas, Ensopados e Café',
      multiplier: 2.0,
      items: ['veggie_soup', 'mushroom_stew', 'coffee'],
      categories: []
    },
    {
      id: 'capital_caravan',
      title: 'Caravana Gourmet da Capital',
      headline: 'Mercadores da capital compram Queijo, Pão de Queijo, Omeletes e Trufas com +50% de bônus!',
      bonusText: '+50% em Queijos, Trufas e Pratos do Rancho',
      multiplier: 1.5,
      items: ['cheese', 'pao_de_queijo', 'omelette', 'truffle_omelette', 'pudding', 'truffle', 'milk', 'wool'],
      categories: []
    },
    {
      id: 'fisherman_festival',
      title: 'Feira do Pescado Fresco',
      headline: 'Restaurantes da região pagam +60% por todos os Peixes e Peixe Assado hoje!',
      bonusText: '+60% em todos os Peixes',
      multiplier: 1.6,
      items: ['roasted_fish'],
      categories: ['fish']
    },
    {
      id: 'bakery_boom',
      title: 'Encomenda da Confeitaria Real',
      headline: 'Tortas, Panquecas, Bolo de Fubá e Frutas doces estão com +60% de valor!',
      bonusText: '+60% em Tortas, Bolos e Frutas',
      multiplier: 1.6,
      items: ['berry_pie', 'pumpkin_pie', 'pancakes', 'corn_cake', 'corn_bread', 'strawberry', 'blueberry', 'melon', 'cranberry', 'wild_berry'],
      categories: []
    },
    {
      id: 'jeweler_guild',
      title: 'Guilda dos Joalheiros & Alquimistas',
      headline: 'Alta demanda por Quartzo, Ametista, Cobre e Cogumelos Luminescentes (+75% de bônus)!',
      bonusText: '+75% em Cristais, Minérios e Cogumelos',
      multiplier: 1.75,
      items: ['quartz', 'amethyst', 'copper_ore', 'glow_mushroom', 'mushroom', 'frost_bloom'],
      categories: []
    },
    {
      id: 'harvest_fair',
      title: 'Feira Agrícola do Vale Dourado',
      headline: 'Dia de feira! Todas as Colheitas frescas da fazenda valem +40% hoje.',
      bonusText: '+40% em todas as Colheitas',
      multiplier: 1.4,
      items: [],
      categories: ['crop']
    }
  ];

  // Rotina dos NPCs pelo mundo 3D de acordo com o horário (minutos do dia; eles andam até cada ponto).
  // De manhã a Marina pesca no píer, à tarde o Pedro atende no balcão e à noite todos se encontram na praça.
  const NPC_SCHEDULES = {
    pedro: [
      { from: 360, to: 540, x: 56, y: 25, dir: 'up', label: 'Organizando as Gavetas de Sementes' },
      { from: 540, to: 720, x: 58, y: 26, dir: 'up', label: 'Atendendo no Balcão da Vendinha' },
      { from: 720, to: 840, x: 56, y: 27, dir: 'left', label: 'Arrumando as Prateleiras' },
      { from: 840, to: 1080, x: 59, y: 26, dir: 'up', label: 'Atendendo no Balcão da Vendinha' },
      { from: 1080, to: 1320, x: 57, y: 28, dir: 'down', label: 'Cuidando da Vitrine da Vendinha' },
      { from: 1320, to: 1600, x: 59, y: 27, dir: 'down', label: 'Conferindo o Estoque da Vendinha' }
    ],
    marina: [
      { from: 360, to: 720, x: 48, y: 39, dir: 'right', label: 'Pescando na ponta do Píer' },
      { from: 720, to: 1020, x: 47, y: 35, dir: 'up', label: 'Olhando o Rio da Ponte' },
      { from: 1020, to: 1320, x: 57, y: 36, dir: 'up', label: 'Perto do Lampião da Praça' },
      { from: 1320, to: 1600, x: 47, y: 38, dir: 'down', label: 'Descansando perto do Píer' }
    ],
    luna: [
      { from: 360, to: 660, x: 56, y: 32, dir: 'left', label: 'Cuidando dos Canteiros da Praça' },
      { from: 660, to: 900, x: 39, y: 30, dir: 'left', label: 'Visitando a horta da Fazenda' },
      { from: 900, to: 1080, x: 58, y: 41, dir: 'down', label: 'Coletando Ervas no Bosque Sul' },
      { from: 1080, to: 1320, x: 58, y: 35, dir: 'left', label: 'Encontro na Praça' },
      { from: 1320, to: 1600, x: 60, y: 36, dir: 'down', label: 'Estudando Botânica' }
    ]
  };


  const SHOP_UPGRADES = [
    {
      id: 'watering_can_lv2',
      name: 'Regador de Cobre',
      description: 'Rega uma área 3x3 (9 blocos) em volta do bloco mirado e armazena 40 cargas de água.',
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
      role: 'Atendente da Vendinha',
      homeX: 58,
      homeY: 26,
      shirtColor: '#2d6fa3',
      hairColor: '#5c381c',
      skinColor: '#f3c196',
      lovedGifts: ['golden_flower', 'coffee', 'pumpkin'],
      likedGifts: ['parsnip', 'potato', 'melon', 'quartz'],
      dialogues: {
        Primavera: [
          'Bem-vindo ao Armazém! Chirívias crescem rápido e garantem um ótimo começo.',
          'Se achar minério de cobre nas pedras, traga aqui para melhorar suas ferramentas!',
          'Dica: deixe colheitas na Caixa de Entregas ao lado de sua casa para receber ouro ao amanhecer.',
          'Quer criar bichos? Monte um Galinheiro ou Estábulo na Mesa de Fabricação e venha escolher seus animais aqui!'
        ],
        Verão: [
          'O sol de verão é perfeito para melões e mirtilos!',
          'Já experimentou plantar milho? Ele continua produzindo até o outono.'
        ],
        Outono: [
          'Adoro o cheiro do outono! Abóboras demoram um pouco, mas valem ouro.',
          'O inverno está chegando: encha o Silo de feno para os seus animais não passarem fome!',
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

  // Animais: os campos do rancho dizem onde moram, o que produzem e como crescem.
  // productMode: 'lay' (bota no ninho/chão), 'tool' (coleta com ferramenta), 'dig' (fuça trufas no sol)
  // producerSex: só esse sexo produz (null = os dois). Dias: gestação/choco e até virar adulto.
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
      accent2d: '#e8523f',
      emoji: '🐔',
      buyPrice: 300,
      house: 'coop',
      product: 'egg',
      productMode: 'lay',
      produceEvery: 1,
      producerSex: 'F',
      gestationDays: 3,
      adultDays: 3,
      femaleLabel: 'Galinha',
      maleLabel: 'Galo',
      babyLabel: 'Pintinho',
      birthText: 'chocou um ovo',
      shopDesc: 'Galinha bota 1 ovo por dia. Galo + galinha felizes = pintinhos!'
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
      accent2d: '#f2a134',
      emoji: '🦆',
      buyPrice: 450,
      house: 'coop',
      product: 'duck_egg',
      productMode: 'lay',
      produceEvery: 2,
      producerSex: 'F',
      gestationDays: 3,
      adultDays: 4,
      femaleLabel: 'Pata',
      maleLabel: 'Pato',
      babyLabel: 'Patinho',
      birthText: 'chocou um ovo',
      shopDesc: 'Pata bota um ovo grande a cada 2 dias. Adora nadar.'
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
      accent2d: '#d97a86',
      emoji: '🐷',
      buyPrice: 1000,
      house: 'barn',
      product: 'truffle',
      productMode: 'dig',
      produceEvery: 1,
      producerSex: null,
      gestationDays: 4,
      adultDays: 5,
      femaleLabel: 'Porca',
      maleLabel: 'Porco',
      babyLabel: 'Leitãozinho',
      birthText: 'teve um filhote',
      shopDesc: 'Fuça trufas perto do abrigo nos dias de sol (fora do inverno).'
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
      accent2d: '#4b4540',
      emoji: '🐑',
      buyPrice: 800,
      house: 'barn',
      product: 'wool',
      productMode: 'tool',
      tool: 'shears',
      produceEvery: 3,
      producerSex: null,
      gestationDays: 5,
      adultDays: 5,
      femaleLabel: 'Ovelha',
      maleLabel: 'Carneiro',
      babyLabel: 'Cordeirinho',
      birthText: 'teve um filhote',
      shopDesc: 'A lã cresce a cada 3 dias: tosquie com a Tesoura de Tosa.'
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
      accent2d: '#2c2927',
      emoji: '🐄',
      buyPrice: 900,
      house: 'barn',
      product: 'milk',
      productMode: 'tool',
      tool: 'milk_pail',
      produceEvery: 1,
      producerSex: 'F',
      gestationDays: 6,
      adultDays: 5,
      femaleLabel: 'Vaca',
      maleLabel: 'Touro',
      babyLabel: 'Bezerro',
      birthText: 'deu à luz',
      shopDesc: 'Vaca dá leite todo dia: tire com o Balde de Ordenha.'
    }
  };

  // Nomes sorteados para animais comprados e filhotes
  const ANIMAL_NAMES = {
    chicken: {
      F: ['Pipoca', 'Pintadinha', 'Canela', 'Paçoca', 'Cocada', 'Gema', 'Farofa', 'Quindim', 'Pamonha', 'Cuscuz', 'Tapioca', 'Rapadura'],
      M: ['Coco', 'Amendoim', 'Galo Cantor', 'Zé Crista', 'Fubá', 'Torrão', 'Sabiá', 'Caju']
    },
    duck: {
      F: ['Pluma', 'Patativa', 'Bolha', 'Nenúfar', 'Garoa', 'Lagoa', 'Pingo', 'Marola'],
      M: ['Quack', 'Marreco', 'Remo', 'Pato Donato', 'Ribeiro', 'Junco']
    },
    pig: {
      F: ['Rosinha', 'Bolinha', 'Trufinha', 'Fofinha', 'Pudim', 'Jujuba', 'Mortadela'],
      M: ['Torresmo', 'Linguiça', 'Lamaçal', 'Bacon', 'Toicinho', 'Pernil', 'Chouriço']
    },
    sheep: {
      F: ['Nuvem', 'Algodão', 'Neblina', 'Merengue', 'Pompom', 'Suspiro', 'Novelinha'],
      M: ['Floco', 'Novelo', 'Lanudo', 'Cachinho', 'Carneirão', 'Tricô']
    },
    cow: {
      F: ['Mimosa', 'Estrela', 'Malhada', 'Mococa', 'Nata', 'Requeijona', 'Brisa', 'Pintada', 'Doce de Leite', 'Coalhada'],
      M: ['Bravo', 'Trovão', 'Café', 'Boiadeiro', 'Zebu', 'Moleque', 'Fumaça']
    }
  };


  // Animais do vale que não são do jogador (patos selvagens das lagoas e o Estábulo da Vila)
  const FARM_ANIMALS_SPAWNS = [
    // Lagoa da Fazenda & Lago Espelhado (patos nadadores)
    { id: 'duck_1',    species: 'duck',    name: 'Quack',      x: 32, y: 41, radius: 2.2 },
    { id: 'duck_2',    species: 'duck',    name: 'Pluma',      x: 33, y: 40, radius: 2.2 },
    { id: 'duck_3',    species: 'duck',    name: 'Marreco',    x: 15, y: 34, radius: 3.6 },
    // Estábulo da Vila (leste da praça)
    { id: 'cow_3',     species: 'cow',     name: 'Malhada',    x: 64, y: 41, radius: 3.6 },
    { id: 'sheep_3',   species: 'sheep',   name: 'Algodão',    x: 66, y: 41, radius: 3.6 },
    { id: 'chicken_4', species: 'chicken', name: 'Canela',     x: 62, y: 38, radius: 3.0 }
  ];

  // Fazendeiros contratáveis na Vendinha do Pedro: colhem plantas maduras e replantam canteiros vazios em ritmo calmo
  const FARM_HELPERS = [
    {
      id: 'ze',
      name: 'Zé da Roça',
      role: 'Ajudante de Lavoura',
      cost: 650,
      shirtColor: '#4b8646',
      hairColor: '#5c3b1e',
      skinColor: '#e8b88a',
      walkSpeed: 1.15,
      harvestTime: 3.4,
      plantTime: 3.8,
      restTime: 2.2,
      bio: 'Trabalha em ritmo calmo, colhendo o que amadurece e plantando sementes do Baú ou Mochila nos canteiros vazios.'
    },
    {
      id: 'rosa',
      name: 'Rosa do Campo',
      role: 'Ajudante de Lavoura',
      cost: 1200,
      shirtColor: '#3f76ad',
      hairColor: '#7a3520',
      skinColor: '#f3c69f',
      walkSpeed: 1.24,
      harvestTime: 3.0,
      plantTime: 3.4,
      restTime: 2.0,
      bio: 'Dedicada na lavoura: divide as tarefas com a equipe para colher e replantar mais canteiros ao longo do dia.'
    },
    {
      id: 'bento',
      name: 'Bento da Colheita',
      role: 'Mestre da Roça',
      cost: 2000,
      shirtColor: '#c98f30',
      hairColor: '#3b2b20',
      skinColor: '#d9a476',
      walkSpeed: 1.32,
      harvestTime: 2.7,
      plantTime: 3.1,
      restTime: 1.8,
      bio: 'Veterano do vale: reforça o time para manter grandes plantações sempre colhidas e semeadas.'
    }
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
    CROP_DAY_MINUTES,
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
    ANIMAL_NAMES,
    FARM_ANIMALS_SPAWNS,
    FARM_HELPERS,
    RANCH_BUILDINGS,
    SILO_CAPACITY,
    SHOP_STOCK,
    MARKET_EVENTS,
    NPC_SCHEDULES,
    INGREDIENT_GROUPS,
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
