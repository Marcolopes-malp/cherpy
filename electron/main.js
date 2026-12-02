'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, Menu, shell, dialog } = require('electron');

const APP_ROOT = path.resolve(__dirname, '..');
const PREFERRED_PORT = 18420;
const HOST = '127.0.0.1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg'
};

let staticServer = null;
let mainWindow = null;

function createStaticServer() {
  return http.createServer((req, res) => {
    const cleanUrl = decodeURIComponent((req.url || '/').split('?')[0]);
    const relPath = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
    const filePath = path.resolve(APP_ROOT, relPath);

    if (!filePath.startsWith(APP_ROOT)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Acesso negado');
      return;
    }

    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(err.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(err.code === 'ENOENT' ? 'Arquivo não encontrado' : 'Erro interno');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache'
      });
      res.end(data);
    });
  });
}

function startLocalServer() {
  return new Promise((resolve, reject) => {
    const server = createStaticServer();
    server.once('error', (err) => {
      if (err && err.code === 'EADDRINUSE') {
        // Se a porta fixa estiver ocupada (ex.: outra instância), usa porta efêmera livre
        const fallback = createStaticServer();
        fallback.once('error', reject);
        fallback.listen(0, HOST, () => {
          staticServer = fallback;
          const addr = fallback.address();
          resolve(addr.port);
        });
      } else {
        reject(err);
      }
    });
    server.listen(PREFERRED_PORT, HOST, () => {
      staticServer = server;
      resolve(PREFERRED_PORT);
    });
  });
}

function buildAppMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{
      label: app.name,
      submenu: [
        { role: 'about', label: 'Sobre o Cherpy' },
        { type: 'separator' },
        { role: 'hide', label: 'Ocultar Cherpy' },
        { role: 'hideOthers', label: 'Ocultar Outros' },
        { role: 'unhide', label: 'Mostrar Todos' },
        { type: 'separator' },
        { role: 'quit', label: 'Sair do Cherpy' }
      ]
    }] : []),
    {
      label: 'Jogo',
      submenu: [
        { role: 'togglefullscreen', label: 'Tela Cheia' },
        { role: 'reload', label: 'Recarregar Fazenda' },
        { type: 'separator' },
        { role: 'toggleDevTools', label: 'Ferramentas de Desenvolvedor' },
        ...(isMac ? [] : [{ type: 'separator' }, { role: 'quit', label: 'Sair' }])
      ]
    },
    {
      label: 'Editar',
      submenu: [
        { role: 'undo', label: 'Desfazer' },
        { role: 'redo', label: 'Refazer' },
        { type: 'separator' },
        { role: 'cut', label: 'Recortar' },
        { role: 'copy', label: 'Copiar' },
        { role: 'paste', label: 'Colar' },
        { role: 'selectAll', label: 'Selecionar Tudo' }
      ]
    },
    {
      label: 'Janela',
      submenu: [
        { role: 'minimize', label: 'Minimizar' },
        { role: 'zoom', label: 'Ampliar' },
        { role: 'close', label: 'Fechar Janela' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createMainWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 840,
    minWidth: 960,
    minHeight: 600,
    title: 'Cherpy — Vale Dourado 3D',
    backgroundColor: '#130c07',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  });

  // Permite Pointer Lock 360° e áudio Web Audio sem bloqueios extras no app nativo
  mainWindow.webContents.session.setPermissionRequestHandler((_wc, permission, callback) => {
    if (permission === 'pointerLock' || permission === 'fullscreen' || permission === 'clipboard-sanitized-write') {
      callback(true);
      return;
    }
    callback(false);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) && !url.startsWith(`http://${HOST}:`)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(`http://${HOST}:${port}/`);
}

app.setName('Cherpy');
// Mantém WebGL acelerado e FPS suave em displays Retina/ProMotion
app.commandLine.appendSwitch('ignore-gpu-blocklist');

app.whenReady().then(async () => {
  try {
    buildAppMenu();
    const port = await startLocalServer();
    await createMainWindow(port);

    app.on('activate', async () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        const activePort = staticServer && staticServer.address ? staticServer.address().port : port;
        await createMainWindow(activePort);
      }
    });
  } catch (err) {
    dialog.showErrorBox('Erro ao iniciar Cherpy', String((err && err.message) || err));
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (staticServer) {
    try { staticServer.close(); } catch (_) {}
    staticServer = null;
  }
  app.quit();
});

