(function (root) {
  'use strict';

  // ============================================================================
  // DIREÇÃO ARTÍSTICA: STYLIZED 3D / COZY FANTASY (INDIE COMERCIAL)
  // Acabamentos artesanais foscos (matte hand-crafted), volumes orgânicos,
  // arquitetura medieval enxaimel (half-timbered), árvores frondosas estilo Ghibli
  // com normais esféricas de copa e translucidez foliar (SSS).
  // ============================================================================

  // Em `aMat = [roughness, specialMode]`:
  // specialMode:
  //   0.00..0.15 -> Superfície artesanal fosca (madeira, reboco, pedra, tecido, cerâmica)
  //   0.20..0.85 -> Metal artesanal acetinado (ferro forjado, cobre escovado, aço)
  //   1.50       -> Folhagem Cozy Fantasy (translucidez solar SSS + vento orgânico!)
  const PBR_MATERIALS = {
    MATTE_FABRIC:    { name: 'Linho & Algodão Artesanal', roughness: 0.92, metallic: 0.00 },
    ROUGH_WOOD:      { name: 'Carvalho Rústico Entalhado', roughness: 0.88, metallic: 0.00 },
    VARNISHED_WOOD:  { name: 'Madeira Tratada Acetinada',  roughness: 0.68, metallic: 0.02 },
    ROUGH_STONE:     { name: 'Alvenaria de Pedra Musgosa', roughness: 0.90, metallic: 0.00 },
    TERRACOTTA:      { name: 'Telha Artesanal de Barro',   roughness: 0.78, metallic: 0.00 },
    PLASTER_WALL:    { name: 'Estuque Medieval Quente',    roughness: 0.92, metallic: 0.00 },
    WAXY_FOLIAGE:    { name: 'Folhagem Viva Translúcida',  roughness: 0.76, metallic: 1.50 },
    GLOSSY_FRUIT:    { name: 'Colheita Fresca Natural',    roughness: 0.52, metallic: 0.02 },
    SKIN_SOFT:       { name: 'Pele Suave Ilustrada',       roughness: 0.84, metallic: 0.00 },
    STRAW_WOVEN:     { name: 'Palha Trançada Dourada',     roughness: 0.90, metallic: 0.00 },
    ROUGH_LEATHER:   { name: 'Couro Costurado Artesanal',  roughness: 0.74, metallic: 0.02 },
    BRUSHED_STEEL:   { name: 'Aço Forjado Acetinado',      roughness: 0.42, metallic: 0.65 },
    BRUSHED_COPPER:  { name: 'Cobre Martelado Quente',     roughness: 0.38, metallic: 0.72 },
    CAST_IRON:       { name: 'Ferro Forjado Medieval',     roughness: 0.54, metallic: 0.55 },
    GLAZED_GLASS:    { name: 'Vidro Artesanal Iluminado',  roughness: 0.22, metallic: 0.12 }
  };

  const ASSET_SPECS = [
    {
      id: 'farmer',
      name: 'Fazendeiro (Cozy Fantasy A-Pose)',
      category: 'Personagem',
      blocks: {
        subject: 'Fazendeiro camponês estilizado de fantasia aconchegante',
        geometry: 'Postura simétrica A-pose com juntas separadas, lenço no pescoço, mochila de couro nas costas e chapéu de palha curvado',
        proportions: 'Proporções carismáticas 1:4.5 cabeças com botas arredondadas e silhueta limpa',
        materials: 'Linho fosco, couro curtido artesanal, fivela de cobre martelado e palha dourada sem brilho plástico',
        style: 'Stylized 3D Cozy Fantasy indie comercial, acabamento pintado à mão fosco'
      }
    },
    {
      id: 'farmhouse',
      name: 'Chalé Medieval Enxaimel',
      category: 'Arquitetura',
      blocks: {
        subject: 'Chalé medieval aconchegante de fazenda',
        geometry: 'Telhado íngreme com leve curvatura orgânica, mansarda frontal, vigas enxaimel aparentes em relevo, base de pedras arredondadas, floreiras nas janelas, chaminé de pedra e barris laterais',
        proportions: 'Telhado expressivo ocupando metade da altura, beirais largos acolhedores e alpendre de carvalho',
        materials: 'Estuque creme fosco, vigas de carvalho escuro entalhado, telhas de barro envelhecidas e alvenaria com musgo',
        style: 'Arquitetura Cozy Fantasy inspirada em Tiny Glade / Ghibli, artesanal e acolhedora'
      }
    },
    {
      id: 'well',
      name: 'Poço Medieval Musgoso',
      category: 'Estrutura',
      blocks: {
        subject: 'Poço de pedra medieval artesanal',
        geometry: 'Mureta circular de pedras individuais empilhadas em 3D, estrutura de carvalho com mãos-francesas, telhado íngreme com cumeeira, sarilho com corda e balde suspenso',
        proportions: 'Base robusta de alvenaria com cobertura encantadora em proporção de conto de fadas',
        materials: 'Pedras rústicas cinza-quente com tufos de musgo verde, madeira fosca e ferro forjado',
        style: 'Ativo Cozy Fantasy artesanal'
      }
    },
    {
      id: 'oak_tree',
      name: 'Carvalho Frondoso (Copa Ghibli)',
      category: 'Vegetação',
      blocks: {
        subject: 'Árvore frondosa estilizada de copa volumosa',
        geometry: 'Tronco sinuoso com raízes expostas abraçando o solo, galhos secundários e copa densa formada por 12 nuvens foliares orgânicas com normais esféricas suaves',
        proportions: 'Copa ampla e fofa com camadas de sombra interna e topo iluminado pelo sol',
        materials: 'Casca fosca quente e folhagem aveludada com translucidez solar (subsurface scattering)',
        style: 'Vegetação Stylized 3D estilo Ghibli / Cozy Fantasy'
      }
    },
    {
      id: 'pumpkin_ripe',
      name: 'Abóbora Real Esculpida',
      category: 'Cultivo',
      blocks: {
        subject: 'Pé de abóbora maduro rico em detalhes botânicos',
        geometry: 'Abóbora volumosa de 8 gomos orgânicos sobre cama de folhas largas curvadas, gavinhas e cabo retorcido',
        proportions: 'Volume generoso e apetitoso destacando-se claramente sobre o canteiro de terra',
        materials: 'Casca laranja quente acetinada artesanal e folhas verdes aveludadas com translucidez',
        style: 'Cultivo 3D Cozy Fantasy detalhado'
      }
    },
    {
      id: 'watering_can_3d',
      name: 'Regador Artesanal de Cobre e Aço',
      category: 'Ferramenta',
      blocks: {
        subject: 'Regador de jardim artesanal estilo camponês',
        geometry: 'Corpo abaulado com cinta de reforço, bico longo com crivo de cobre e alça curva ergonômica',
        proportions: 'Formas arredondadas generosas e leitura imediata na mão do personagem',
        materials: 'Metal pintado fosco desgastado e bico de cobre martelado quente',
        style: 'Ferramenta Cozy Fantasy artesanal'
      }
    },
    {
      id: 'sprinkler_3d',
      name: 'Aspersor Mecânico de Cobre',
      category: 'Equipamento',
      blocks: {
        subject: 'Aspersor de jardim artesanal em cobre e pedra',
        geometry: 'Base octogonal de pedra talhada, coluna de latão/cobre e quatro braços curvos com bicos pulverizadores',
        proportions: 'Compacto e charmoso, integrado à estética medieval da fazenda',
        materials: 'Pedra fosca, cobre martelado quente e cristal d’água no topo',
        style: 'Equipamento Cozy Fantasy artesanal'
      }
    },
    {
      id: 'scarecrow_3d',
      name: 'Espantalho Camponês Encantado',
      category: 'Equipamento',
      blocks: {
        subject: 'Espantalho camponês acolhedor',
        geometry: 'Poste de madeira torta, túnica esvoaçante com cinto de corda, cachecol, cabeça de estopa e chapéu pontudo curvado de bruxo/camponês',
        proportions: 'Silhueta expressiva e amigável em T-pose levemente inclinada',
        materials: 'Tecido de linho fosco terracota, palha dourada e madeira rústica',
        style: 'Prop Cozy Fantasy rico em personalidade'
      }
    },
    {
      id: 'quaternius_big_barn',
      name: 'Celeiro Grande (Quaternius)',
      category: 'Arquitetura',
      blocks: {
        subject: 'Celeiro rural clássico de dois andares (Farm Buildings Pack)',
        geometry: 'Portas duplas em X, janelas de sótão, telhado de duas águas e molduras brancas',
        proportions: 'Silhueta imponente e equilibrada para abrigar animais e feno',
        materials: 'Madeira pintada de vermelho campestre fosco, acabamento creme e telhado escuro',
        style: 'Low-poly estilizado limpo com sombreamento facetado artesanal'
      }
    },
    {
      id: 'quaternius_chicken_coop',
      name: 'Galinheiro Rural (Quaternius)',
      category: 'Estrutura',
      blocks: {
        subject: 'Galinheiro de madeira elevado com rampa (Farm Buildings Pack)',
        geometry: 'Cabine elevada sobre pilares, rampas de acesso laterais e ninho acoplado',
        proportions: 'Escala compacta e acolhedora para aves de fazenda',
        materials: 'Madeira marrom quente, pintura vermelha e telhas escuras foscas',
        style: 'Low-poly estilizado campestre'
      }
    },
    {
      id: 'quaternius_tower_windmill',
      name: 'Moinho de Vento (Quaternius)',
      category: 'Arquitetura',
      blocks: {
        subject: 'Torre de moinho de vento medieval em pedra e madeira (Farm Buildings Pack)',
        geometry: 'Corpo cônico de alvenaria, varanda circular de madeira e quatro pás amplas',
        proportions: 'Torre alta de destaque na paisagem da vila',
        materials: 'Pedra rústica cinza, vigas de carvalho e velas de madeira clara',
        style: 'Low-poly estilizado medieval campestre'
      }
    },
    {
      id: 'quaternius_silo_house',
      name: 'Silo & Paiol (Quaternius)',
      category: 'Estrutura',
      blocks: {
        subject: 'Silo cilíndrico de grãos com paiol lateral (Farm Buildings Pack)',
        geometry: 'Torre cilíndrica com escada externa, cúpula metálica e anexo de madeira',
        proportions: 'Verticalidade marcante para armazenar colheitas do vale',
        materials: 'Madeira vermelha pintada, cúpula cinza fosca e vigas marrons',
        style: 'Low-poly estilizado rural'
      }
    },
    {
      id: 'animal_cow',
      name: 'Vaquinha Malhada (Farm Animals)',
      category: 'Animal',
      blocks: {
        subject: 'Vaca leiteira estilizada malhada preto e branco',
        geometry: 'Corpo robusto low-poly com chifres curtos, focinho rosado e manchas orgânicas',
        proportions: 'Silhueta amigável e carismática para pastagens Cozy',
        materials: 'Pelagem fosca pintada por vértice sem brilho plástico',
        style: 'Low-poly estilizado campestre'
      }
    },
    {
      id: 'animal_sheep',
      name: 'Ovelhinha Fofa (Farm Animals)',
      category: 'Animal',
      blocks: {
        subject: 'Ovelha lanosa estilizada de face escura',
        geometry: 'Corpo fofo facetado de lã creme com orelhas caídas e cascos escuros',
        proportions: 'Volume arredondado e acolhedor',
        materials: 'Lã fosca artesanal com sombreamento suave',
        style: 'Low-poly estilizado campestre'
      }
    },
    {
      id: 'animal_pig',
      name: 'Porquinho Rosado (Farm Animals)',
      category: 'Animal',
      blocks: {
        subject: 'Porco campestre estilizado com focinho achatado',
        geometry: 'Corpo roliço low-poly, orelhas caídas, rabinho enrolado e cascos escuros',
        proportions: 'Compacto e simpático em escala rural',
        materials: 'Pele rosada fosca suave com detalhes em vértice',
        style: 'Low-poly estilizado campestre'
      }
    },
    {
      id: 'animal_chicken',
      name: 'Galinha Caipira (Farm Animals)',
      category: 'Animal',
      blocks: {
        subject: 'Galinha marrom estilizada com crista vermelha',
        geometry: 'Corpo arredondado com penas na cauda, bico amarelo e crista destacada',
        proportions: 'Pequena e ágil junto ao galinheiro',
        materials: 'Plumagem marrom fosca e crista acetinada',
        style: 'Low-poly estilizado campestre'
      }
    },
    {
      id: 'animal_duck',
      name: 'Patinho Branco (Farm Animals)',
      category: 'Animal',
      blocks: {
        subject: 'Pato branco estilizado de bico laranja',
        geometry: 'Corpo hidrodinâmico com asas fechadas, bico largo e pés palmados',
        proportions: 'Silhueta graciosa para lagos e margens do rio',
        materials: 'Plumagem branca creme fosca com bico laranja vivo',
        style: 'Low-poly estilizado campestre'
      }
    },
    {
      id: 'kenney_pumpkin',
      name: 'Abóbora Colhida (Kenney Food Kit)',
      category: 'Colheita',
      blocks: {
        subject: 'Abóbora de outono recém-colhida com cabinho verde',
        geometry: 'Gomos arredondados facetados, topo afundado e talo curto',
        proportions: 'Larga e achatada, cabe nas mãos e nos canteiros',
        materials: 'Casca laranja fosca com sombreamento por gomo assado da paleta',
        style: 'Low-poly estilizado de cozinha aconchegante'
      }
    },
    {
      id: 'kenney_berry_pie',
      name: 'Torta de Amora (Kenney Food Kit)',
      category: 'Comida',
      blocks: {
        subject: 'Torta caseira com treliça de massa dourada',
        geometry: 'Forma redonda com borda ondulada e grade de massa sobre o recheio',
        proportions: 'Rasa e larga como uma torta de padaria do vale',
        materials: 'Massa assada dourada e recheio de frutas vermelhas brilhante',
        style: 'Low-poly estilizado de cozinha aconchegante'
      }
    },
    {
      id: 'kenney_roasted_fish',
      name: 'Peixe Assado no Prato (Kenney Food Kit)',
      category: 'Comida',
      blocks: {
        subject: 'Peixe dourado assado servido em prato de cerâmica',
        geometry: 'Prato raso facetado com peixe inteiro de cauda aberta',
        proportions: 'Porção generosa de jantar caseiro',
        materials: 'Pele tostada caramelo e louça branca fosca',
        style: 'Low-poly estilizado de cozinha aconchegante'
      }
    },
    {
      id: 'kenney_stew_pot',
      name: 'Panela de Ensopado (Kenney Food Kit)',
      category: 'Utensílio',
      blocks: {
        subject: 'Panela de ferro com ensopado de legumes borbulhando',
        geometry: 'Corpo cilíndrico com alças laterais e caldo com pedaços de legumes',
        proportions: 'Panela de fogão a lenha para a família toda',
        materials: 'Ferro fundido acetinado e caldo alaranjado brilhante',
        style: 'Low-poly estilizado de cozinha aconchegante'
      }
    },
    {
      id: 'hand_cart',
      name: 'Carroça de Mão Ferrada',
      category: 'Veículo',
      blocks: {
        subject: 'Carroça de mão camponesa de duas rodas',
        geometry: 'Caçamba de tábuas com corrimão sobre postes, cantoneiras e cintas de ferro rebitadas, dois varais com pegada de couro e ponteira de ferro, barra com argola de engate e rodas de 12 raios com aro de ferro',
        proportions: 'Rodas altas até o meio das laterais, varais longos para empurrar ou puxar a pé',
        materials: 'Carvalho fosco em três tons, ferro forjado escurecido e rebites de aço',
        style: 'Prop Stylized 3D Cozy Fantasy artesanal'
      }
    }
  ];

  function composeV2FunPrompt(spec) {
    const b = spec.blocks;
    return `${b.subject}; ${b.geometry}; ${b.proportions}; ${b.materials}; ${b.style}.`;
  }

  // Exportador Binário .GLB (glTF 2.0) compatível com stride 13
  function exportMeshToGLB(vertsArray, assetName = 'vale_dourado_asset', pbrOverride = null) {
    const stride = 13;
    const vertCount = Math.floor(vertsArray.length / stride);
    if (vertCount === 0) return null;

    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let avgRough = 0;
    let avgMetal = 0;

    for (let i = 0; i < vertCount; i++) {
      const base = i * stride;
      const px = vertsArray[base], py = vertsArray[base + 1], pz = vertsArray[base + 2];
      positions[i * 3] = px;
      positions[i * 3 + 1] = py;
      positions[i * 3 + 2] = pz;

      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (py < minY) minY = py; if (py > maxY) maxY = py;
      if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;

      normals[i * 3] = vertsArray[base + 3];
      normals[i * 3 + 1] = vertsArray[base + 4];
      normals[i * 3 + 2] = vertsArray[base + 5];

      colors[i * 3] = vertsArray[base + 8];
      colors[i * 3 + 1] = vertsArray[base + 9];
      colors[i * 3 + 2] = vertsArray[base + 10];

      avgRough += vertsArray[base + 11];
      const rawM = vertsArray[base + 12];
      avgMetal += rawM > 1.0 ? 0.0 : rawM;
    }

    avgRough = pbrOverride ? pbrOverride.roughness : Math.min(1, Math.max(0.05, avgRough / vertCount));
    avgMetal = pbrOverride ? Math.min(1, pbrOverride.metallic) : Math.min(1, Math.max(0, avgMetal / vertCount));

    const posBytes = positions.byteLength;
    const normBytes = normals.byteLength;
    const colBytes = colors.byteLength;
    const totalBinBytes = posBytes + normBytes + colBytes;
    const paddedBinBytes = (totalBinBytes + 3) & ~3;

    const gltfJson = {
      asset: { version: '2.0', generator: 'Vale Dourado Cozy Fantasy 3D' },
      scene: 0,
      scenes: [{ name: assetName, nodes: [0] }],
      nodes: [{ name: assetName, mesh: 0 }],
      materials: [{
        name: `${assetName}_CozyMat`,
        doubleSided: true,
        pbrMetallicRoughness: {
          roughnessFactor: Number(avgRough.toFixed(3)),
          metallicFactor: Number(avgMetal.toFixed(3))
        }
      }],
      meshes: [{
        name: assetName,
        primitives: [{
          attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 },
          material: 0,
          mode: 4
        }]
      }],
      buffers: [{ byteLength: paddedBinBytes }],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: posBytes, target: 34962 },
        { buffer: 0, byteOffset: posBytes, byteLength: normBytes, target: 34962 },
        { buffer: 0, byteOffset: posBytes + normBytes, byteLength: colBytes, target: 34962 }
      ],
      accessors: [
        {
          bufferView: 0, componentType: 5126, count: vertCount, type: 'VEC3',
          min: [minX, minY, minZ], max: [maxX, maxY, maxZ]
        },
        { bufferView: 1, componentType: 5126, count: vertCount, type: 'VEC3' },
        { bufferView: 2, componentType: 5126, count: vertCount, type: 'VEC3' }
      ]
    };

    const jsonStr = JSON.stringify(gltfJson);
    const encoder = typeof TextEncoder !== 'undefined'
      ? new TextEncoder()
      : { encode: (s) => Uint8Array.from(Buffer.from(s, 'utf8')) };
    const jsonBytes = encoder.encode(jsonStr);
    const paddedJsonLen = (jsonBytes.byteLength + 3) & ~3;

    const totalLen = 12 + 8 + paddedJsonLen + 8 + paddedBinBytes;
    const glbBuffer = new ArrayBuffer(totalLen);
    const dv = new DataView(glbBuffer);
    const u8 = new Uint8Array(glbBuffer);

    dv.setUint32(0, 0x46546C67, true);
    dv.setUint32(4, 2, true);
    dv.setUint32(8, totalLen, true);

    dv.setUint32(12, paddedJsonLen, true);
    dv.setUint32(16, 0x4E4F534A, true);
    u8.fill(0x20, 20, 20 + paddedJsonLen);
    u8.set(jsonBytes, 20);

    const binChunkOffset = 20 + paddedJsonLen;
    dv.setUint32(binChunkOffset, paddedBinBytes, true);
    dv.setUint32(binChunkOffset + 4, 0x004E4942, true);
    const binStart = binChunkOffset + 8;
    u8.set(new Uint8Array(positions.buffer), binStart);
    u8.set(new Uint8Array(normals.buffer), binStart + posBytes);
    u8.set(new Uint8Array(colors.buffer), binStart + posBytes + normBytes);

    return glbBuffer;
  }

  root.ValeDourado = root.ValeDourado || {};
  root.ValeDourado.ASSETS3D = {
    PBR_MATERIALS,
    ASSET_SPECS,
    composeV2FunPrompt,
    exportMeshToGLB
  };
})(window);
