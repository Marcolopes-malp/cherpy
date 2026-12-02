'use strict';

const path = require('path');
const { execFileSync } = require('child_process');

// Aplica assinatura ad-hoc completa no macOS (vincula Info.plist e recursos)
// evitando o erro "está danificado" em Macs Apple Silicon / Sonoma / Sequoia.
module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;
  // Em builds universais, pula as pastas temporárias x64/arm64 e assina apenas o .app universal final mesclado
  if (String(context.appOutDir || '').endsWith('-temp')) return;
  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${appName}.app`);
  console.log(`  • applying ad-hoc codesign  app=${appPath}`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], { stdio: 'inherit' });
};

