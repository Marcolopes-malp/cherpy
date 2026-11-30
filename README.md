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
│   ├── ranch.js             # Rancho: construções do jogador, animais, produtos, feno e filhotes
│   ├── cart.js              # Carroça de mão: física (empurrar/puxar, embalo, derrapagem), colisão e save
│   ├── audio.js             # Efeitos sonoros procedurais (Web Audio API)
│   ├── sprites.js           # Ícones HD, atlas procedural e modo 2D clássico
│   ├── assets3d.js          # Materiais Cozy Fantasy, prompts V2Fun e exportador .GLB
│   ├── renderer3d.js        # Engine WebGL 3D 360° (Shadow Map PCF, Shaders, Malhas)
│   └── game.js              # Loop principal, câmera cinematográfica, UI e controles
└── tests/
    ├── test_state.js        # Testes unitários das mecânicas e economia
    ├── test_cart.js         # Física e colisão da carroça de mão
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

- **Construções rurais** (Farm Buildings — Quaternius): Silo & Paiol, Galpão Aberto, Caixa d'Água, Catavento e Poço do Pasto na fazenda; Moinho de Vento, Silo e Estábulo na vila. Moinhos giram, telhados ficam nevados no inverno, tudo tem colisão e **E** mostra detalhes. O **Poço do Pasto** enche o regador. Galinheiro, Estábulo e Celeiro Grande agora são **construídos por você** (veja Rancho).
- **Animais** (FarmAnimals_v1): patos selvagens nadam na lagoa e no Lago Espelhado e o Estábulo da Vila tem uma vaca, uma ovelha e uma galinha. Com **E** você faz carinho. Os seus próprios animais vêm do Rancho.
- **Comida** (Kenney Food Kit): colheitas maduras nos canteiros (abóbora, melancia, morangos, oxicocos, chirívias e raízes de inverno), itens na mão em 1ª pessoa (peixes, café, tortas, sopa, ensopado, pão de milho, peixe assado), a cozinha da casa (panela no fogão, frigideira, tábua com queijo, faqueiro, cesta de legumes, pão e café na mesa) e os caixotes do Armazém.
- **Energia**: máximo de 250 (Fruta Estelar +50); enxada, machado, picareta e regador gastam 1, a vara de pesca gasta 2. Regar solo já molhado não gasta nada.

### 🐔 Rancho: construir, comprar, cuidar e ter filhotes

1. **Construir** — Mesa de Fabricação (**C**) → aba **Construções**. Cada obra custa ouro + materiais e vira um *kit* na mochila:

   | Construção | Tamanho | Animais | Custo |
   |---|---|---|---|
   | Galinheiro | 3x3 | 6 aves (galinha, pato) | 300g, 50 madeira, 15 pedra, 10 fibra |
   | Estábulo | 4x4 | 4 (vaca, ovelha, porco) | 700g, 90 madeira, 30 pedra |
   | Celeiro Grande | 6x6 | 10 (vaca, ovelha, porco) | 1600g, 160 madeira, 60 pedra, 6 cobre |

   Com o kit na mão, mire no chão: a prévia fica **verde** onde cabe e **vermelha** no que atrapalha (árvore, pedra, plantação, outra construção, porta bloqueada). A porta vira para você; clique com o **botão direito** para construir. O pasto cercado já vem com duas clareiras livres. Um abrigo vazio pode ser desmontado (o kit volta).
2. **Comprar** — Armazém do Pedro → aba **Animais**: fêmea ou macho de galinha, pato, vaca, ovelha e porco. Eles vão para o abrigo certo que tiver vaga.
3. **Rotina** — de manhã saem pela porta e passeiam em frente ao abrigo; à tarde, na chuva e quase todo o inverno ficam dentro. Mire num animal: **E** faz carinho (amizade/corações), com o **Balde de Ordenha** tira leite da vaca, com a **Tesoura de Tosa** tosquia a ovelha, com **Feno** na mão alimenta. **E** no abrigo abre o painel com todos eles (carinho, feno, ordenhar, tosquiar, vender, ninho e liga/desliga filhotes).
4. **Comida** — no sol eles pastam sozinhos; na chuva e no inverno cada um come 1 feno do **Silo & Paiol** por noite (a foice no mato guarda feno lá; o Armazém vende fardos). Sem feno passam fome, perdem amizade e não produzem.
5. **Produtos** — galinha: 1 ovo/dia; pata: ovo grande a cada 2 dias (no chão perto do abrigo, ou no ninho quando chove); vaca: leite todo dia; ovelha: lã a cada 3 dias; porco: fuça trufas nos dias de sol. Mais corações = mais chance de produto Estrela ★.
6. **Filhotes** — macho e fêmea da mesma espécie no mesmo abrigo, alimentados e com 3+ corações, podem ter filhote (galinha choca 3 dias, vaca gesta 6). O filhote nasce com metade do tamanho, cresce um pouco a cada dia e vira adulto em 3–5 dias. Animais podem ser vendidos no painel do abrigo.
7. **Receitas novas no fogão** — Ovo Frito, Omelete, Queijo Minas, Panquecas, Pudim de Leite, Pão de Queijo, Omelete de Trufa e Bolo de Fubá (ovo de pata vale como ovo).

**Loja ampliada**: além das sementes, o Armazém vende Feno, Balde de Ordenha, Tesoura de Tosa, Farinha de Trigo, Açúcar, Café, Aspersor, Adubo de Qualidade (mais Estrela ★), Adubo Rápido (cresce ~1/3 mais rápido), Espantalho, Cerca de Madeira e Buquê de Flores (todo morador adora).

### 🛒 Carroça de Mão

Fica na frente da casa, logo abaixo da Caixa de Entregas (saves antigos ganham a carroça no mesmo lugar). O modelo 3D foi montado a partir de `Pacotes/image.png`: caçamba de tábuas com corrimão, cantoneiras e cintas de ferro rebitadas, varais com pegada de couro, barra com argola e rodas de 12 raios com aro de ferro. Também aparece no Estúdio 3D (exporta `.glb`).

- **Segurar**: mire nela perto dos **varais** (a frente) e aperte **E**. O jogador vai até as pontas, o olhar alinha com a carroça e os varais sobem até as mãos.
- **Segurando**: **W** empurra, **S** puxa e o **mouse** vira (com peso: ela gira no máximo ~150°/s). O arranque é pesado e embala; não dá para pular nem usar ferramenta. Se a carroça bate (árvore, pedra, parede, cerca, morador) ela para e segura o jogador junto; raspando de lado, desliza. Nunca entra na água.
- **Soltar**: **E** de novo. Os varais descem com um "toc" e, se você vinha empurrando, ela segue rolando até o atrito parar.
- **Solta**: o corpo do jogador empurra no ponto em que encosta — por trás ela rola longe, de lado as rodas travam (quase não sai do lugar) e na ponta dos varais ela gira no eixo.
- **Detalhes**: cada roda gira pelo quanto andou (nas curvas, uma gira mais que a outra), a carcaça inclina com o terreno e trepida com a velocidade, levanta poeira ao embalar/derrapar/bater e faz barulho de madeira. Bichos e moradores desviam (e saem da frente se ela chegar neles). Se algo for construído em cima dela, ela muda para um lugar livre.

### 🧱 Colisão no tamanho real (hitbox dinâmica)

A colisão sai dos próprios modelos 3D: ao montar o mundo, o renderer corta cada modelo na altura do corpo do jogador e usa o contorno resultante (as construções do jogador são cortadas na hora em que ficam prontas ou são desmontadas). Tronco de árvore, pedra, parede, móvel, balcão, poço, poste e construção bloqueiam do tamanho que aparecem na tela; se um modelo mudar, a colisão muda junto. Folhagem é macia (dá para passar sob galhos e agulhas, bate só no tronco). O jogador desliza em volta dos obstáculos em vez de travar. Sem WebGL (modo 2D puro) valem medidas fixas equivalentes.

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
- **E na carroça**: segurar/soltar • segurando: **W** empurra, **S** puxa, mouse vira
- **Arrastar Botão Direito (ou Q / R)**: Girar câmera em 360°
- **Roda do Mouse**: Zoom cinematográfico
- **V**: Alternar câmera (`Órbita 360°`, `1ª Pessoa 360°`, `Mapa 2D`)
- **M**: Abrir Estúdio de Modelos 3D 360° (inspeção e download `.glb`)
- **F3**: Mostrar/esconder contador de FPS
- **ESC → Menu de Pausa**: sensibilidade do mouse, **limite de FPS** (30–180) e **resolução 3D** (100/75/50%)

> O FPS máximo no navegador é a taxa de atualização do monitor (60Hz = 60 FPS, 144Hz = 144 FPS...). O renderizador usa VAOs, cache de uniforms, chunks com frustum culling e lotes de canteiros/cercas/partículas para sobrar fôlego até 180 FPS.
