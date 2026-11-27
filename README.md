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
├── scripts/
│   └── server.js            # Servidor HTTP local zero-dependências
├── src/
│   ├── data.js              # Catálogo de itens, cultivos, estações, receitas e NPCs
│   ├── world.js             # Mundo aberto determinístico (96x72): vila, floresta, lago, pedreira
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
