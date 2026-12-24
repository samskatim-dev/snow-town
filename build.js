#!/usr/bin/env node
// Builds the standalone index.html for Snow Town: inlines three r157 (UMD min),
// the gzipped scene spec (base64), the scene model (scene.js.gz.b64), and the
// viewer app into dist/index.html so the page runs offline from one file.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const root = __dirname;
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.157.0/build/three.min.js';

function readSource(name) {
  const gz = path.join(root, name + '.gz.b64');
  const plain = path.join(root, name);
  if (fs.existsSync(gz)) {
    const raw = Buffer.from(fs.readFileSync(gz, 'utf8').trim(), 'base64');
    return zlib.gunzipSync(raw).toString('utf8');
  }
  return fs.readFileSync(plain, 'utf8');
}

async function getThree() {
  const local = path.join(root, 'deps', 'three.min.js');
  if (fs.existsSync(local) && fs.statSync(local).size > 100000) return fs.readFileSync(local, 'utf8');
  const res = await fetch(THREE_URL, { redirect: 'follow' });
  if (!res.ok) throw new Error('three download failed: HTTP ' + res.status);
  const text = await res.text();
  if (text.length < 100000) throw new Error('three download empty');
  fs.mkdirSync(path.join(root, 'deps'), { recursive: true });
  fs.writeFileSync(local, text);
  return text;
}

(async () => {
  const three = await getThree();
  const b64 = fs.readFileSync(path.join(root, 'spec.b64'), 'utf8').trim();
  const scene = readSource('scene.js');
  const app = readSource('app.js');
  const template = readSource('template.html');
  const parts = {
    '/*__THREE__*/': three,
    '/*__SPEC__*/': 'window.SPECZ="' + b64 + '";',
    '/*__SCENE__*/': scene,
    '/*__APP__*/': app
  };
  let html = template;
  for (const key of Object.keys(parts)) {
    if (!html.includes(key)) throw new Error('missing placeholder ' + key);
    html = html.replace(key, () => parts[key].replace(/<\/script>/gi, '<\\/script>'));
  }
  const dist = path.join(root, 'dist');
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), html);
  fs.writeFileSync(path.join(dist, '.nojekyll'), '');
  console.log('built dist/index.html (' + Math.round(html.length / 1024) + ' KB)');
})().catch(e => { console.error(e); process.exit(1); });
