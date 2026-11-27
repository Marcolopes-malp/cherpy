# 🌾 Vale Dourado — Stylized 3D / Cozy Fantasy

Simulador de fazenda aconchegante em **3D 360°** desenvolvido em JavaScript puro com renderizador **WebGL customizado** (sombras suaves PCF em tempo real, terreno orgânico contínuo, *Subsurface Scattering* foliar, arquitetura medieval *Storybook* e Estúdio 3D `.GLB`).

## 🚀 Como rodar o projeto

Com Node.js instalado:

```bash
npm start
```

Depois acesse **http://127.0.0.1:8080** no navegador (ou abra o `index.html` diretamente).

Para rodar os testes automatizados (simulação + pipeline WebGL 3D / GLB):

```bash
npm test
```

## 🗂️ Estrutura de Pastas

```text
vale-dourado/
├── index.html               # Entrada principal (HUD + Canvas WebGL 3D + Overlay)
├── style.css                # Tema visual artesanal em madeira e pergaminho
├── package.json             # Scripts de desenvolvimento e testes
├── Pacotes/                 # Kits 3D originais (fonte dos conversores abaixo)
├── scripts/
│   ├── server.js            # Servidor HTTP local zero-dependências
│   ├── build_farm_models.py   # Quaternius Farm Buildings (.obj/.mtl) -> src/models_farm.js
│   ├── build_animal_models.py # FarmAnimals_v1 (.fbx binário) -> src/models_animals.js
│   └── build_food_models.py   # Kenney Food Kit (.glb + colormap) -> src/models_food.js
├── src/
│   ├── data.js              # Catálogo de itens, cultivos, estações, receitas, NPCs e animais
│   ├── world.js             # Mundo aberto determinístico (96x72): vila, floresta, lago, pedreira, construções rurais
│   ├── models_farm.js       # (gerado) 13 construções e cercas da fazenda
│   ├── models_animals.js    # (gerado) galinha, pato, porco, ovelha e vaca
│   ├── models_food.js       # (gerado) colheitas, pratos e utensílios de cozinha
│   ├── state.js             # Regras de jogo, inventário, plantio, loja e save local
│   ├── audio.js             # Efeitos sonoros procedurais (Web Audio API)
│   ├── sprites.js           # Ícones HD, atlas procedural e modo 2D clássico
│   ├── assets3d.js          # Materiais Cozy Fantasy, prompts V2Fun e exportador .GLB
│   ├── renderer3d.js        # Engine WebGL 3D 360° (Shadow Map PCF, Shaders, Malhas)
│   └── game.js              # Loop principal, câmera cinematográfica, UI e controles
└── tests/
    ├── test_state.js        # Testes unitários das mecânicas e economia
    └── test_browser_smoke.js # Testes de integridade WebGL, Shaders e exportação GLB
```

## 🗺️ Mundo Aberto

O vale tem **96x72 blocos** (a vila clássica fica no centro). O mundo é desenhado em *chunks* 16x16 com *frustum culling*, então só o que está na tela vai para a GPU.

- **Fazenda Sol Nascente** (centro-oeste): casa, caixa de entregas, poço e terra arável — agora com mais espaço a oeste
- **Vila do Vale & Armazém**: praça, loja do Pedro e moradores
- **Cachoeira do Vale** (norte): o Rio Cristalino nasce num paredão de pedra com musgo, cai num poço e serpenteia pela floresta
- **Rio Cristalino**: faz curvas pelo vale, passa reto pela vila (ponte e píer de pesca) e desenha um grande "S" pelo Bosque Sul até sair do vale
- **Floresta do Norte**: mata densa, cogumelos e amoras silvestres
- **Prado dos Girassóis & Lago Espelhado** (oeste): flores, píer e pesca no lago
- **Pedreira da Montanha** (leste): pedras ricas em cobre e quartzo
- **Bosque Sul**: mata fechada, coletas e madeira

Fora da vila é tudo natureza (sem estradas de pedra). Rios e lagos podem ser atravessados nadando (mais devagar). Cercas se conectam automaticamente com as vizinhas (estilo Minecraft). Saves do vale antigo (42x28) e de layouts antigos do mundo são atualizados automaticamente.

## 🏡 Casa da Fazenda

A casa tem interior de verdade (você acorda ao lado da cama). Interaja com **E**:

- 🛏️ **Cama**: dormir encerra o dia e **salva o jogo**
- ✍️ **Escrivaninha**: **salvar o jogo** a qualquer hora e ver o resumo da fazenda
- 📦 **Baú**: guardar itens (36 espaços)
- 🍳 **Fogão / bancada**: cozinhar pratos (sopa, peixe assado, ensopado, pão de milho, tortas)
- 🔥 **Lareira**: acender/apagar — aquecer-se recupera energia uma vez por dia
- 📚 **Estante**: dicas do vale • 👕 **Guarda-roupa**: cor da camisa

Na câmera de 3ª pessoa, o telhado some quando você entra (vista em corte).

## 🐄 Construções, Animais e Comida (kits da pasta `Pacotes/`)

- **Construções rurais** (Farm Buildings — Quaternius): Celeiro Grande, Silo & Paiol, Galinheiro, Galpão Aberto, Caixa d'Água, Catavento e Poço do Pasto na fazenda; Moinho de Vento, Silo e Estábulo na vila. Moinhos giram, telhados ficam nevados no inverno, tudo tem colisão e **E** mostra detalhes. O **Poço do Pasto** enche o regador.
- **Animais** (FarmAnimals_v1): galinhas perto do galinheiro, vacas e ovelhas no pasto, porcos no galpão e patos nadando na lagoa e no Lago Espelhado. Eles passeiam pelo cercado; com **E** você faz carinho (+1 coração por dia e um pouquinho de energia).
- **Comida** (Kenney Food Kit): colheitas maduras nos canteiros (abóbora, melancia, morangos, oxicocos, chirívias e raízes de inverno), itens na mão em 1ª pessoa (peixes, café, tortas, sopa, ensopado, pão de milho, peixe assado), a cozinha da casa (panela no fogão, frigideira, tábua com queijo, faqueiro, cesta de legumes, pão e café na mesa) e os caixotes do Armazém.
- **Energia**: máximo de 250 (Fruta Estelar +50); enxada, machado, picareta e regador gastam 1, a vara de pesca gasta 2. Regar solo já molhado não gasta nada.

### 🧱 Colisão no tamanho real (hitbox dinâmica)

A colisão sai dos próprios modelos 3D: ao montar o mundo, o renderer corta cada modelo na altura do corpo do jogador e usa o contorno resultante. Tronco de árvore, pedra, parede, móvel, balcão, poço, poste e construção bloqueiam do tamanho que aparecem na tela; se um modelo mudar, a colisão muda junto. Folhagem é macia (dá para passar sob galhos e agulhas, bate só no tronco). O jogador desliza em volta dos obstáculos em vez de travar. Sem WebGL (modo 2D puro) valem medidas fixas equivalentes.

### Regenerar os modelos

Os módulos `src/models_*.js` são gerados a partir de `Pacotes/` (Python 3, sem dependências):

```bash
python3 scripts/build_farm_models.py
python3 scripts/build_animal_models.py
python3 scripts/build_food_models.py
```

Créditos: *Farm Buildings* por Quaternius; *Food Kit* por Kenney (CC0); *FarmAnimals_v1* (licença não veio no pacote — confirme antes de publicar o jogo).

## 🎮 Controles Principais

- **WASD / Setas**: Movimentar personagem
- **Clique Esquerdo / Espaço**: Usar ferramenta ou semente equipada
- **E / Clique Direito**: Interagir, colher, conversar com NPCs, abrir loja ou dormir
- **Arrastar Botão Direito (ou Q / R)**: Girar câmera em 360°
- **Roda do Mouse**: Zoom cinematográfico
- **V**: Alternar câmera (`Órbita 360°`, `1ª Pessoa 360°`, `Mapa 2D`)
- **M**: Abrir Estúdio de Modelos 3D 360° (inspeção e download `.glb`)
- **F3**: Mostrar/esconder contador de FPS
- **ESC → Menu de Pausa**: sensibilidade do mouse, **limite de FPS** (30–180) e **resolução 3D** (100/75/50%)

> O FPS máximo no navegador é a taxa de atualização do monitor (60Hz = 60 FPS, 144Hz = 144 FPS...). O renderizador usa VAOs, cache de uniforms, chunks com frustum culling e lotes de canteiros/cercas/partículas para sobrar fôlego até 180 FPS.
