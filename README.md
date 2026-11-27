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
│   ├── world.js             # Geração determinística do mapa do vale (42x28)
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

## 🎮 Controles Principais

- **WASD / Setas**: Movimentar personagem
- **Clique Esquerdo / Espaço**: Usar ferramenta ou semente equipada
- **E / Clique Direito**: Interagir, colher, conversar com NPCs, abrir loja ou dormir
- **Arrastar Botão Direito (ou Q / R)**: Girar câmera em 360°
- **Roda do Mouse**: Zoom cinematográfico
- **V**: Alternar câmera (`Órbita 360°`, `1ª Pessoa 360°`, `Mapa 2D`)
- **M**: Abrir Estúdio de Modelos 3D 360° (inspeção e download `.glb`)
