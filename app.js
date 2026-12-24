/* Snow Town — standalone viewer: auto camera loop (12s) + free orbit */
(function () {
  'use strict';
  const stage = document.getElementById('stage');
  const statusEl = document.getElementById('status');
  const btnPlay = document.getElementById('play');
  const btnCam = document.getElementById('cam');
  const btnFull = document.getElementById('full');

  // ---- tiny orbit control (drag to rotate, wheel / pinch to zoom)
  function makeOrbiter(camera, dom, target) {
    const o = {
      enabled: false, target: target,
      theta: 0, phi: Math.PI / 2, radius: 6, vTheta: 0, vPhi: 0,
      minR: 2.2, maxR: 24, minPhi: 0.18, maxPhi: Math.PI * 0.495,
      sync: function () {
        const d = camera.position.clone().sub(target);
        o.radius = Math.max(0.5, d.length());
        o.theta = Math.atan2(d.x, d.z);
        o.phi = Math.acos(Math.max(-1, Math.min(1, d.y / o.radius)));
        o.vTheta = 0; o.vPhi = 0;
      },
      update: function () {
        if (!o.enabled) return;
        o.theta += o.vTheta; o.phi += o.vPhi;
        o.vTheta *= 0.9; o.vPhi *= 0.9;
        o.phi = Math.max(o.minPhi, Math.min(o.maxPhi, o.phi));
        o.radius = Math.max(o.minR, Math.min(o.maxR, o.radius));
        const sp = Math.sin(o.phi);
        camera.position.set(
          target.x + o.radius * sp * Math.sin(o.theta),
          target.y + o.radius * Math.cos(o.phi),
          target.z + o.radius * sp * Math.cos(o.theta));
        camera.lookAt(target);
      }
    };
    const pts = new Map();
    let lastPinch = 0;
    dom.style.touchAction = 'none';
    dom.addEventListener('pointerdown', function (e) {
      if (!o.enabled) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { dom.setPointerCapture(e.pointerId); } catch (err) { }
    });
    dom.addEventListener('pointermove', function (e) {
      if (!o.enabled || !pts.has(e.pointerId)) return;
      const p = pts.get(e.pointerId), dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size === 1) {
        o.vTheta = -dx * 0.0045; o.vPhi = -dy * 0.0045;
        o.theta += o.vTheta; o.phi += o.vPhi;
      } else if (pts.size === 2) {
        const a = Array.from(pts.values());
        const dist = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
        if (lastPinch > 0) o.radius *= lastPinch / Math.max(1, dist);
        lastPinch = dist;
      }
    });
    function up(e) {
      pts.delete(e.pointerId);
      if (pts.size < 2) lastPinch = 0;
    }
    dom.addEventListener('pointerup', up);
    dom.addEventListener('pointercancel', up);
    dom.addEventListener('wheel', function (e) {
      if (!o.enabled) return;
      e.preventDefault();
      o.radius *= Math.exp(e.deltaY * 0.0011);
    }, { passive: false });
    return o;
  }

  function decompressB64(b64) {
    const bin = Uint8Array.from(atob(b64), function (c) { return c.charCodeAt(0); });
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('no DecompressionStream'));
    const stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).arrayBuffer().then(function (buf) { return new TextDecoder().decode(buf); });
  }

  async function main() {
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    } catch (e) {
      statusEl.textContent = 'WebGL غير متاح بهذا المتصفح';
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    stage.appendChild(renderer.domElement);

    let spec = window.SPEC;
    if (!spec && window.SPECZ) {
      try {
        spec = SnowScene.decode(JSON.parse(await decompressB64(window.SPECZ)));
      } catch (err) {
        statusEl.textContent = 'تعذّر تحميل المشهد: ' + err.message;
        return;
      }
    }
    if (!spec) { statusEl.textContent = 'لا توجد بيانات للمشهد'; return; }

    const camera = new THREE.PerspectiveCamera(41, 1, 0.05, 400);
    const cameraTgt = new THREE.Vector3();
    const built = SnowScene.build(THREE, spec);
    const scene = built.scene;
    built.update(0);

    function applyPath(t) {
      const c = SnowScene.camera(t);
      camera.position.set(c.eye[0], c.eye[1], c.eye[2]);
      cameraTgt.set(c.target[0], c.target[1], c.target[2]);
      camera.lookAt(cameraTgt);
    }
    applyPath(0);

    const orb = makeOrbiter(camera, renderer.domElement, cameraTgt);
    let autoCam = true, playing = true, t = 0;

    function updateCamBtn() { btnCam.textContent = autoCam ? 'كاميرا حرة' : 'رجّع الكاميرا'; }
    updateCamBtn();
    function updatePlayBtn() { btnPlay.textContent = playing ? 'إيقاف مؤقت' : 'تشغيل'; }
    updatePlayBtn();

    btnCam.addEventListener('click', function () {
      if (autoCam) {
        orb.sync();
        orb.enabled = true;
        autoCam = false;
      } else {
        orb.enabled = false;
        autoCam = true;
        applyPath(t);
      }
      updateCamBtn();
    });
    btnPlay.addEventListener('click', function () { playing = !playing; updatePlayBtn(); });
    if (btnFull) btnFull.addEventListener('click', function () {
      const el = document.documentElement;
      if (!document.fullscreenElement) { (el.requestFullscreen || el.webkitRequestFullscreen || function () { }).call(el); }
      else { (document.exitFullscreen || document.webkitExitFullscreen || function () { }).call(document); }
    });

    function resize() {
      const w = stage.clientWidth || window.innerWidth;
      const h = stage.clientHeight || window.innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    window.addEventListener('resize', resize);
    resize();

    let last = performance.now(), frames = 0;
    function loop(now) {
      requestAnimationFrame(loop);
      const dt = Math.min((now - last) / 1000, 0.05); last = now;
      if (playing && dt > 0) t = (t + dt) % SnowScene.DUR;
      built.update(t);
      if (autoCam) applyPath(t);
      else orb.update();
      renderer.render(scene, camera);
      if (++frames === 2) window.__ready = true;
    }
    requestAnimationFrame(loop);

    statusEl.textContent = built.stats.parts + ' قطعة · ' + built.stats.meshes + ' mesh · ' + built.stats.tris.toLocaleString('en-US') + ' مثلث';

    window.__snow = {
      setTime: function (tt) { t = tt; playing = false; updatePlayBtn(); built.update(t); if (autoCam) applyPath(t); renderer.render(scene, camera); },
      play: function () { playing = true; updatePlayBtn(); },
      pause: function () { playing = false; updatePlayBtn(); },
      freeCam: function (px, py, pz, tx, ty, tz) {
        autoCam = false; orb.enabled = true; updateCamBtn();
        camera.position.set(px, py, pz); cameraTgt.set(tx, ty, tz);
        orb.sync(); camera.lookAt(cameraTgt); orb.update();
      },
      info: function () { return built.stats; }
    };
  }
  main();
})();
