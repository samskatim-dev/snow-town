#!/usr/bin/env node
// Builds the standalone index.html for Snow Town: inlines three r157 (UMD min),
// the scene spec (spec.b64.* -> gzip/base64), the scene model (scene.js.gz.b64.*),
// and the viewer app into dist/index.html so the page runs offline from one file.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const root = __dirname;
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.157.0/build/three.min.js';

// Reads name if present, otherwise joins its numbered parts name.0..name.9 (trimmed).
function readB64(name) {
  const whole = path.join(root, name);
  if (fs.existsSync(whole)) return fs.readFileSync(whole, 'utf8').trim();
  let out = '';
  for (let i = 0; i < 10; i++) {
    const p = path.join(root, name + '.' + i);
    if (!fs.existsSync(p)) break;
    out += fs.readFileSync(p, 'utf8').trim();
  }
  if (!out) throw new Error('missing ' + name);
  return out;
}

function readSource(name) {
  const gz = readB64(name + '.gz.b64');
  return zlib.gunzipSync(Buffer.from(gz, 'base64')).toString('utf8');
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
  const b64 = readB64('spec.b64');
  const scene = readSource('scene.js');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const template = fs.readFileSync(path.join(root, 'template.html'), 'utf8');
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
