#!/usr/bin/env node
// Gera arte 3D com a API da Tripo (https://openapi.tripo3d.ai/v3) e baixa em Pacotes/Tripo/<nome>/.
// A chave vem do .env (tripo_api=...) e nunca é impressa.
//
//   node scripts/tripo.js saldo
//   node scripts/tripo.js gerar <nome> "<descrição em inglês>" [--modelo P1-20260311] [--faces 4000]
//   node scripts/tripo.js status <task_id>
//   node scripts/tripo.js baixar <nome> <task_id>
//
// Padrão pensado para o jogo: P1 (low-poly), até 4.000 faces, com textura. Cada geração gasta créditos.
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');

const ROOT = path.join(__dirname, '..');
const BASE = 'https://openapi.tripo3d.ai/v3';
const OUT_DIR = path.join(ROOT, 'Pacotes', 'Tripo');

function apiKey() {
  const envFile = path.join(ROOT, '.env');
  if (!fs.existsSync(envFile)) throw new Error('Arquivo .env não encontrado (esperado: tripo_api=...)');
  const line = fs.readFileSync(envFile, 'utf8').split(/\r?\n/).find((l) => /^\s*tripo_api\s*=/.test(l));
  const key = line ? line.split('=').slice(1).join('=').trim().replace(/^['"]|['"]$/g, '') : '';
  if (!key) throw new Error('tripo_api não está no .env');
  return key;
}

function request(method, url, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = https.request(url, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey()}`,
        'Content-Type': 'application/json',
        ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {})
      },
      timeout: 60000
    }, (res) => {
      let raw = '';
      res.on('data', (c) => (raw += c));
      res.on('end', () => {
        try { resolve(JSON.parse(raw)); } catch (_) { reject(new Error(`Resposta inválida (HTTP ${res.statusCode}): ${raw.slice(0, 300)}`)); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Tempo esgotado')));
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function download(url, file) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return download(res.headers.location, file).then(resolve, reject);
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`Download falhou (HTTP ${res.statusCode})`)); }
      const out = fs.createWriteStream(file);
      res.pipe(out);
      out.on('finish', () => out.close(() => resolve(file)));
      out.on('error', reject);
    }).on('error', reject);
  });
}

const fail = (r) => {
  const msg = `${r.message || 'erro'}${r.suggestion ? ` (${r.suggestion})` : ''} [código ${r.code}${r.request_id ? `, ${r.request_id}` : ''}]`;
  throw new Error(msg);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function saldo() {
  const r = await request('GET', `${BASE}/account/balance`);
  if (r.code !== 0) fail(r);
  console.log(`Saldo: ${r.data.balance} créditos (reservados: ${r.data.frozen})`);
  return r.data;
}

async function baixar(nome, taskId, info) {
  const t = info || (await request('GET', `${BASE}/tasks/${taskId}`));
  if (t.code !== 0) fail(t);
  const d = t.data;
  if (d.status !== 'success') throw new Error(`Tarefa ainda não terminou (status: ${d.status})`);
  const dir = path.join(OUT_DIR, nome);
  fs.mkdirSync(dir, { recursive: true });
  const out = d.output || {};
  const modelUrl = out.model_url || out.pbr_model || out.model;
  if (!modelUrl) throw new Error(`Sem modelo na resposta: ${JSON.stringify(out).slice(0, 300)}`);
  const ext = (modelUrl.split('?')[0].match(/\.(glb|fbx|obj|zip)$/i) || [, 'glb'])[1].toLowerCase();
  await download(modelUrl, path.join(dir, `model.${ext}`));
  if (out.rendered_image_url) await download(out.rendered_image_url, path.join(dir, 'preview.png')).catch(() => {});
  fs.writeFileSync(path.join(dir, 'task.json'), JSON.stringify({ task_id: d.task_id, credits_consumed: d.credits_consumed, created_at: d.created_at, completed_at: d.completed_at }, null, 2));
  console.log(`Baixado em ${path.relative(ROOT, dir)}/ (model.${ext}${out.rendered_image_url ? ' + preview.png' : ''}), créditos gastos: ${d.credits_consumed}`);
}

async function gerar(nome, prompt, opts) {
  if (!nome || !prompt) throw new Error('Uso: node scripts/tripo.js gerar <nome> "<descrição>"');
  const body = {
    prompt,
    model: opts.modelo || 'P1-20260311',
    negative_prompt: 'realistic, photo, noisy, blurry, text, base, ground plane',
    face_limit: Number(opts.faces || 4000),
    texture: true,
    pbr: false
  };
  const r = await request('POST', `${BASE}/generation/text-to-model`, body);
  if (r.code !== 0) fail(r);
  const id = r.data.task_id;
  console.log(`Tarefa criada: ${id} (modelo ${body.model}, até ${body.face_limit} faces)`);
  for (let i = 0; i < 180; i++) {
    await sleep(5000);
    const t = await request('GET', `${BASE}/tasks/${id}`);
    if (t.code !== 0) fail(t);
    const st = t.data.status;
    process.stdout.write(`\r${st} ${t.data.progress || 0}%   `);
    if (st === 'success') { console.log(''); return baixar(nome, id, t); }
    if (st === 'failed' || st === 'cancelled') { console.log(''); throw new Error(`Tarefa ${st}`); }
  }
  throw new Error(`Demorou demais; depois rode: node scripts/tripo.js baixar ${nome} ${id}`);
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const opts = {};
  const args = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i].startsWith('--')) opts[rest[i].slice(2)] = rest[++i];
    else args.push(rest[i]);
  }
  if (cmd === 'saldo') return saldo();
  if (cmd === 'gerar') return gerar(args[0], args[1], opts);
  if (cmd === 'status') {
    const t = await request('GET', `${BASE}/tasks/${args[0]}`);
    if (t.code !== 0) fail(t);
    return console.log(JSON.stringify({ status: t.data.status, progress: t.data.progress, credits: t.data.credits_consumed }, null, 2));
  }
  if (cmd === 'baixar') return baixar(args[0], args[1]);
  console.log('Comandos: saldo | gerar <nome> "<descrição>" [--modelo P1-20260311] [--faces 4000] | status <task_id> | baixar <nome> <task_id>');
}

main().catch((e) => { console.error(`Erro: ${e.message}`); process.exit(1); });
