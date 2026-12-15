// TIANGONG — real-time PBR inspection of the armillary (chapter 03).
// Three.js GLTFLoader + OrbitControls + RoomEnvironment/PMREM, ACES tone mapping,
// soft shadows, material themes, scroll-safe orbit and full fallback handling.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const INITIAL_THETA = 0.62;
const INITIAL_POLAR = Math.PI * 0.43;
const UP = new THREE.Vector3(0, 1, 0);

// Fit the model's bounding box (not its bounding sphere) inside the viewport so
// tall objects like the armillary fill the stage on both desktop and portrait.
function computeFit(size, aspect, fovDeg) {
  const vFov = THREE.MathUtils.degToRad(fovDeg);
  const tanV = Math.tan(vFov / 2);
  const tanH = tanV * Math.max(0.2, aspect);
  const halfH = Math.max(size.y * 0.5, Math.max(size.x, size.z) * 0.32);
  const halfW = Math.max(size.x, size.z) * 0.5;
  const distV = (halfH * 1.08) / tanV;
  const distH = (halfW * 1.16) / tanH;
  return Math.max(distV, distH, size.length() * 0.52);
}

function categoryOf(mat) {
  const n = String((mat && mat.name) || '').toUpperCase();
  if (/GLOW|EMISSIVE|LIGHT|LAMP/.test(n)) return 'glow';
  if (/RUBY|GEM|JEWEL/.test(n)) return 'ruby';
  if (/GOLD/.test(n)) return 'gold';
  if (/BRASS|COPPER|BRONZE/.test(n)) return 'brass';
  if (/IVORY|BONE/.test(n)) return 'ivory';
  if (/SILK|CLOTH|FABRIC/.test(n)) return 'silk';
  if (/STAR/.test(n)) return 'gem';
  if (/BLUED|STEEL|IRON|OBSIDIAN|MARBLE|DARK/.test(n)) return 'dark';
  return 'other';
}

function makeThemedMaterial(orig, theme) {
  const cat = categoryOf(orig);
  if (cat === 'glow') return orig;
  if (theme === 'wire') {
    if (cat === 'ruby') return orig;
    return new THREE.MeshBasicMaterial({
      color: 0xC9A35C,
      wireframe: true,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
  }
  if (theme === 'obsidian-gold') {
    if (cat === 'gold') {
      return new THREE.MeshPhysicalMaterial({ color: 0xE0B868, metalness: 1, roughness: 0.14, clearcoat: 0.4, clearcoatRoughness: 0.14, envMapIntensity: 1.5 });
    }
    if (cat === 'ruby') {
      return new THREE.MeshPhysicalMaterial({ color: 0x8E1E12, metalness: 0.35, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.06, emissive: 0x3a0803, emissiveIntensity: 0.45, envMapIntensity: 1.3 });
    }
    if (cat === 'silk') return orig; // keep the single red accent
    if (cat === 'gem') {
      return new THREE.MeshPhysicalMaterial({ color: 0xE9C783, metalness: 1, roughness: 0.1, envMapIntensity: 1.6 });
    }
    if (cat === 'ivory') {
      return new THREE.MeshPhysicalMaterial({ color: 0x241F19, metalness: 0.35, roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.2, envMapIntensity: 1.0 });
    }
    // brass, blued steel, obsidian and everything else become polished black obsidian
    return new THREE.MeshPhysicalMaterial({ color: 0x100F0E, metalness: 0.82, roughness: 0.13, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.45 });
  }
  if (theme === 'celadon') {
    if (cat === 'gold') {
      return new THREE.MeshPhysicalMaterial({ color: 0xC3DAD2, metalness: 0.92, roughness: 0.2, clearcoat: 0.25, clearcoatRoughness: 0.2, envMapIntensity: 1.3 });
    }
    if (cat === 'ruby' || cat === 'silk' || cat === 'gem') {
      return new THREE.MeshPhysicalMaterial({ color: 0x1E7370, metalness: 0.45, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.06, emissive: 0x0a2e2d, emissiveIntensity: 0.5, envMapIntensity: 1.3 });
    }
    if (cat === 'ivory') {
      return new THREE.MeshPhysicalMaterial({ color: 0xD9E7E0, metalness: 0.05, roughness: 0.32, envMapIntensity: 1.0 });
    }
    return new THREE.MeshPhysicalMaterial({ color: 0x21414D, metalness: 0.86, roughness: 0.26, clearcoat: 0.4, clearcoatRoughness: 0.24, envMapIntensity: 1.25 });
  }
  return orig;
}

function makeContactTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 124);
  g.addColorStop(0, 'rgba(0,0,0,0.62)');
  g.addColorStop(0.4, 'rgba(0,0,0,0.3)');
  g.addColorStop(0.75, 'rgba(0,0,0,0.08)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function initArmillaryViewer(root, { glbUrl } = {}) {
  const canvas = root.querySelector('[data-viewer-canvas]');
  const wrap = root.querySelector('.stage__canvas-wrap');
  const loadingEl = root.querySelector('[data-viewer-loading]');
  const pctEl = root.querySelector('[data-viewer-pct]');
  const noteLead = root.querySelector('[data-viewer-note]');
  const themeBtns = Array.from(root.querySelectorAll('[data-theme]'));
  const actBtns = Array.from(root.querySelectorAll('[data-view-act]'));
  const rotateBtn = root.querySelector('[data-view-act="autorotate"]');
  const reducedMq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reduced = !!(reducedMq && reducedMq.matches);

  const state = {
    theme: 'modeled',
    autoRotate: !reduced,
    visible: false,
    ready: false,
    failed: false,
    disposed: false,
  };

  const fail = (lead) => {
    if (state.failed) return;
    state.failed = true;
    if (lead && noteLead) noteLead.innerHTML = lead;
    root.classList.add('is-fallback');
    root.classList.remove('is-loading', 'is-ready');
    if (loadingEl) loadingEl.hidden = true;
  };

  if (!canvas || !wrap || !glbUrl) { fail('静帧 <em>STILL</em>'); return; }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (err) {
    fail('静帧 <em>STILL</em>');
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 200);

  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    const envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.9;
    envScene.dispose && envScene.dispose();
    pmrem.dispose();
  } catch (err) {
    /* environment is a nicety; lights below still carry the scene */
  }

  const keyLight = new THREE.DirectionalLight(0xfff0d6, 2.1);
  keyLight.position.set(4, 7, 5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.bias = -0.0003;
  keyLight.shadow.normalBias = 0.02;
  keyLight.shadow.radius = 4;
  const rimLight = new THREE.DirectionalLight(0x8fb6c9, 1.25);
  rimLight.position.set(-6, 4, -4);
  const warmLight = new THREE.PointLight(0xffb066, 10, 0, 2);
  warmLight.position.set(-2.4, 1.6, 2.8);
  const fillLight = new THREE.HemisphereLight(0xdfe8ff, 0x1b140c, 0.32);
  scene.add(keyLight, rimLight, warmLight, fillLight);

  let model = null;
  let rig = null;
  let controls = null;
  let size = new THREE.Vector3(1, 1, 1);
  let fitDist = 3;
  let fitMin = 1;
  let fitMax = 6;
  let userZoomed = false;
  let rafId = 0;
  let loaded = false;
  const target0 = new THREE.Vector3(0, 0.5, 0);
  const themeCache = new Map();
  const meshes = [];

  // ── wheel is reserved for the page: block OrbitControls' wheel zoom ──────
  const blockWheel = (e) => { e.stopImmediatePropagation(); };
  canvas.addEventListener('wheel', blockWheel, { passive: true });

  function applyTheme(theme) {
    if (!loaded) return;
    for (const mesh of meshes) {
      const orig = mesh.userData.__orig;
      if (!orig) continue;
      if (theme === 'modeled') {
        mesh.material = Array.isArray(orig) ? orig.slice() : orig;
        continue;
      }
      const swap = (m) => {
        if (!m) return m;
        const key = `${m.uuid}|${theme}`;
        if (!themeCache.has(key)) themeCache.set(key, makeThemedMaterial(m, theme));
        return themeCache.get(key);
      };
      mesh.material = Array.isArray(orig) ? orig.map(swap) : swap(orig);
    }
  }

  function updateButtons() {
    themeBtns.forEach((b) => {
      const on = b.dataset.theme === state.theme;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (rotateBtn) {
      rotateBtn.classList.toggle('is-on', state.autoRotate);
      rotateBtn.setAttribute('aria-pressed', state.autoRotate ? 'true' : 'false');
    }
  }

  function placeCamera(theta, polar, dist) {
    const sp = new THREE.Spherical(dist, polar, theta);
    camera.position.copy(target0).add(new THREE.Vector3().setFromSpherical(sp));
    camera.lookAt(target0);
  }

  function setDistance(dist) {
    if (!controls) return;
    const offset = camera.position.clone().sub(controls.target);
    const len = THREE.MathUtils.clamp(dist, fitMin, fitMax);
    offset.setLength(len);
    camera.position.copy(controls.target).add(offset);
    controls.update();
  }

  function orbit(deltaAz) {
    if (!controls) return;
    const offset = camera.position.clone().sub(controls.target);
    offset.applyAxisAngle(UP, deltaAz);
    camera.position.copy(controls.target).add(offset);
    controls.update();
  }

  function zoomBy(factor) {
    if (!controls) return;
    userZoomed = true;
    const offset = camera.position.clone().sub(controls.target);
    setDistance(offset.length() * factor);
  }

  function resetView() {
    if (!controls) return;
    userZoomed = false;
    fitDist = computeFit(size, camera.aspect, camera.fov);
    fitMin = fitDist * 0.46;
    fitMax = fitDist * 1.9;
    controls.minDistance = fitMin;
    controls.maxDistance = fitMax;
    controls.target.copy(target0);
    placeCamera(INITIAL_THETA, INITIAL_POLAR, fitDist);
    controls.update();
  }

  function onResize() {
    if (state.disposed) return;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!loaded || !controls) return;
    const prevFit = fitDist;
    fitDist = computeFit(size, camera.aspect, camera.fov);
    fitMin = fitDist * 0.46;
    fitMax = fitDist * 1.9;
    controls.minDistance = fitMin;
    controls.maxDistance = fitMax;
    if (fitDist !== prevFit) {
      const offset = camera.position.clone().sub(controls.target);
      const ratio = offset.length() / prevFit;
      if (!userZoomed) offset.setLength(fitDist);
      else offset.setLength(THREE.MathUtils.clamp(fitDist * ratio, fitMin, fitMax));
      camera.position.copy(controls.target).add(offset);
      controls.update();
    }
  }

  function frame() {
    rafId = 0;
    if (state.disposed || !state.visible || !loaded) return;
    rafId = requestAnimationFrame(frame);
    controls.update();
    renderer.render(scene, camera);
  }
  function startLoop() {
    if (rafId || !state.visible || !loaded || state.disposed) return;
    rafId = requestAnimationFrame(frame);
  }
  function stopLoop() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
  }

  // ── load ─────────────────────────────────────────────────────────────────
  if (loadingEl) loadingEl.hidden = false;
  root.classList.add('is-loading');
  const loader = new GLTFLoader();

  loader.load(
    glbUrl,
    (gltf) => {
      try {
        model = gltf.scene || (gltf.scenes && gltf.scenes[0]);
        if (!model) { fail('静帧 <em>STILL</em>'); return; }

        model.traverse((obj) => {
          if (!obj.isMesh) return;
          obj.castShadow = true;
          obj.receiveShadow = true;
          obj.userData.__orig = Array.isArray(obj.material) ? obj.material.slice() : obj.material;
          meshes.push(obj);
        });

        const box = new THREE.Box3().setFromObject(model);
        box.getSize(size);
        const center = box.getCenter(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 1e-4);

        rig = new THREE.Group();
        model.position.sub(center);
        rig.add(model);
        rig.position.y = size.y / 2;
        scene.add(rig);

        target0.set(0, size.y * 0.5, 0);

        // contact + cast shadow planes
        const footprint = Math.max(size.x, size.z, size.y * 0.7);
        const shadowPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(footprint * 2.6, footprint * 2.6),
          new THREE.ShadowMaterial({ opacity: 0.42, color: 0x000000 })
        );
        shadowPlane.rotation.x = -Math.PI / 2;
        shadowPlane.position.y = 0.002;
        shadowPlane.receiveShadow = true;
        shadowPlane.renderOrder = 1;
        scene.add(shadowPlane);

        const contactTex = makeContactTexture();
        if (contactTex) {
          const contact = new THREE.Mesh(
            new THREE.PlaneGeometry(footprint * 2.25, footprint * 2.25),
            new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false, opacity: 0.95 })
          );
          contact.rotation.x = -Math.PI / 2;
          contact.position.y = 0.004;
          contact.renderOrder = 2;
          scene.add(contact);
        }

        // lights follow the model's scale
        keyLight.position.set(maxDim * 1.5, maxDim * 2.5, maxDim * 1.9);
        keyLight.target.position.copy(target0);
        scene.add(keyLight.target);
        keyLight.shadow.camera.left = -maxDim * 1.45;
        keyLight.shadow.camera.right = maxDim * 1.45;
        keyLight.shadow.camera.top = maxDim * 1.65;
        keyLight.shadow.camera.bottom = -maxDim * 1.45;
        keyLight.shadow.camera.near = maxDim * 0.1;
        keyLight.shadow.camera.far = maxDim * 8;
        keyLight.shadow.camera.updateProjectionMatrix();
        rimLight.position.set(-maxDim * 2.1, maxDim * 1.7, -maxDim * 1.6);
        rimLight.target.position.copy(target0);
        scene.add(rimLight.target);
        warmLight.position.set(-maxDim * 0.9, maxDim * 1.0, maxDim * 1.25);
        warmLight.intensity = 5 * maxDim * maxDim;
        warmLight.distance = maxDim * 8;

        camera.near = Math.max(0.001, maxDim * 0.01);
        camera.far = maxDim * 40;
        camera.fov = 30;
        camera.updateProjectionMatrix();

        // controls (wheel blocked earlier; touch-action relaxed below)
        controls = new OrbitControls(camera, canvas);
        controls.enableDamping = true;
        controls.dampingFactor = 0.075;
        controls.enablePan = false;
        controls.enableZoom = true;
        controls.zoomSpeed = 0.62;
        controls.rotateSpeed = 0.62;
        controls.autoRotate = state.autoRotate;
        controls.autoRotateSpeed = 0.72;
        controls.minPolarAngle = 0.32;
        controls.maxPolarAngle = Math.PI / 2 - 0.035;
        controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE };
        canvas.style.touchAction = 'pan-y';
        controls.addEventListener('start', () => { controls.autoRotate = false; });
        controls.addEventListener('end', () => { controls.autoRotate = state.autoRotate && state.visible; });

        resetView();
        loaded = true;
        state.ready = true;
        applyTheme(state.theme);
        updateButtons();

        onResize();
        root.classList.remove('is-loading');
        root.classList.add('is-ready');
        if (loadingEl) window.setTimeout(() => { loadingEl.hidden = true; }, 700);

        if (state.visible) startLoop();
      } catch (err) {
        fail('静帧 <em>STILL</em>');
      }
    },
    (evt) => {
      if (!pctEl) return;
      if (evt && evt.lengthComputable && evt.total > 0) {
        pctEl.textContent = String(Math.min(100, Math.round((evt.loaded / evt.total) * 100))).padStart(3, '0');
      } else if (evt && evt.loaded) {
        pctEl.textContent = '···';
      }
    },
    () => {
      fail('静帧 <em>STILL</em>');
    }
  );

  // ── observers / events ───────────────────────────────────────────────────
  const ro = ('ResizeObserver' in window) ? new ResizeObserver(() => onResize()) : null;
  if (ro) ro.observe(wrap);
  window.addEventListener('resize', onResize, { passive: true });

  const io = ('IntersectionObserver' in window) ? new IntersectionObserver((entries) => {
    for (const en of entries) {
      state.visible = en.isIntersecting;
      if (state.visible) startLoop();
      else stopLoop();
      if (controls) controls.autoRotate = state.autoRotate && state.visible;
    }
  }, { threshold: 0.06, rootMargin: '40px' }) : null;
  if (io) io.observe(root); else state.visible = true;

  const onVisibility = () => {
    if (document.hidden) stopLoop();
    else if (state.visible) startLoop();
  };
  document.addEventListener('visibilitychange', onVisibility);

  // ── UI controls ──────────────────────────────────────────────────────────
  themeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.theme = btn.dataset.theme || 'modeled';
      applyTheme(state.theme);
      updateButtons();
    });
  });

  actBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!loaded || !controls) return;
      const act = btn.dataset.viewAct;
      if (act === 'left') orbit(-0.26);
      else if (act === 'right') orbit(0.26);
      else if (act === 'zoom-in') zoomBy(0.88);
      else if (act === 'zoom-out') zoomBy(1.14);
      else if (act === 'reset') resetView();
      else if (act === 'autorotate') {
        state.autoRotate = !state.autoRotate;
        controls.autoRotate = state.autoRotate;
        updateButtons();
      }
    });
  });

  canvas.addEventListener('dblclick', () => { if (loaded) resetView(); });

  canvas.addEventListener('keydown', (e) => {
    if (!loaded || !controls) return;
    switch (e.key) {
      case 'ArrowLeft': e.preventDefault(); orbit(-0.18); break;
      case 'ArrowRight': e.preventDefault(); orbit(0.18); break;
      case 'ArrowUp': e.preventDefault(); zoomBy(0.9); break;
      case 'ArrowDown': e.preventDefault(); zoomBy(1.1); break;
      case '+': case '=': e.preventDefault(); zoomBy(0.9); break;
      case '-': case '_': e.preventDefault(); zoomBy(1.1); break;
      case 'r': case 'R': case 'Home': e.preventDefault(); resetView(); break;
      default: break;
    }
  });

  if (reducedMq) {
    const onReduced = (e) => {
      reduced = e.matches;
      state.autoRotate = !reduced;
      if (controls) controls.autoRotate = state.autoRotate && state.visible;
      updateButtons();
    };
    if (reducedMq.addEventListener) reducedMq.addEventListener('change', onReduced);
    else if (reducedMq.addListener) reducedMq.addListener(onReduced);
  }

  onResize();
  updateButtons();
}
