// My Little Growth, built on the P3 Starter (three.js track). The pack's town, dog, ball and minimap
// are gone: the world is growth/world.json (home in the east, the playground map in the west).
// Run a local server in the P3-Starter-Pack folder:  python -m http.server 8000
// then open http://localhost:8000/web/
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Stage } from './growth/stage.js';
import { rim } from './growth/toon.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { makeCollider, mouseRay, rayAABB, rayGround } from './physics.js';
import { Sound } from './sound.js';
import { Creature } from './growth/creature.js';   // My Little Growth: the player is a growing creature
import { loadPlayground, buildPlatforms } from './growth/playground.js';
import { setupGrowth } from './growth/game.js';
import { Travel } from './growth/travel.js';

const MODELS = '../assets/models/';
const params = new URLSearchParams(location.search);   // test options: cam, demo, t
if (params.has("debug")) document.body.classList.add("debug");   // ?debug shows the help text and fps
const CLICK_PIXELS = 5;   // a press that moves less than this is a click, not a camera drag
const EYE_HEIGHT = 0.9;   // camera looks at this height above the creature's feet (was 1.4 for the human)

// ------------------------------------------------------------ renderer and scene
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 300);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  bloom.resolution.set(innerWidth, innerHeight);
});

// ------------------------------------------------------------ bloom (post-processing)
// three render passes instead of one renderer.render():
//   1. RenderPass: the scene into an offscreen HDR buffer (colours can go above 1)
//   2. UnrealBloomPass: keep only pixels brighter than the threshold, blur them at several
//      sizes (a mip chain of Gaussian blurs) and add the blur back on top -> light bleeds
//      around the level-up pillar, the motes and the sparkles
//   3. OutputPass: tone mapping (ACES) and linear -> sRGB, once, at the end
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.5, 0.92);   // strength, radius, threshold
composer.addPass(bloom);
composer.addPass(new OutputPass());
if (params.get('bloom') === '0') bloom.enabled = false;   // ?bloom=0 to compare

const data = await (await fetch('../' + (params.get('scene') ?? 'web/growth/world.json'))).json();   // ?scene=other.json
let sky = new THREE.Color('#b8d6f7');
scene.background = sky;
const fog = new THREE.FogExp2(sky, 0.012);
scene.fog = fog;

// image-based ambient light from an HDRI (Poly Haven, CC0)
const hdr = await new RGBELoader().loadAsync('../assets/hdri/kloofendal_48d_partly_cloudy_puresky_1k.hdr');
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromEquirectangular(hdr).texture;
scene.environmentIntensity = 0.6;
//하늘 배경 매핑
hdr.mapping = THREE.EquirectangularReflectionMapping;
sky = hdr;
scene.background = sky;

// sun with a shadow camera that follows the player
const sunDir = new THREE.Vector3(...data.sun.direction).normalize();
const sun = new THREE.DirectionalLight(new THREE.Color(...data.sun.color), data.sun.intensity * 1.2);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 140 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
//잔디 텍스쳐
const texLoader = new THREE.TextureLoader();
const GRASS = '../assets/textures/Grass001/Grass001_1K-JPG_';
const grassColor = texLoader.load(GRASS + 'Color.jpg');
grassColor.colorSpace = THREE.SRGBColorSpace;
grassColor.wrapS = grassColor.wrapT = THREE.RepeatWrapping;
grassColor.repeat.set(40, 40);

//노멀 맵
const grassNormal = texLoader.load(GRASS + 'NormalGL.jpg');
grassNormal.wrapS = grassNormal.wrapT = THREE.RepeatWrapping;
grassNormal.repeat.set(40, 40);
// 거칠기 맵 + AO 맵 (텍스처 매핑 2), 비등방 필터 (텍스처 매핑 1)
const grassRough = texLoader.load(GRASS + 'Roughness.jpg');
const grassAO = texLoader.load(GRASS + 'AmbientOcclusion.jpg');
for (const t of [grassRough, grassAO]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(40, 40); }
for (const t of [grassColor, grassNormal, grassRough, grassAO]) t.anisotropy = renderer.capabilities.getMaxAnisotropy();


const ground = new THREE.Mesh(new THREE.PlaneGeometry(data.ground.size, data.ground.size),
  new THREE.MeshStandardMaterial({ map: grassColor, normalMap: grassNormal, roughnessMap: grassRough, aoMap: grassAO, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.02;     // 2 cm below y = 0, so road tiles never fight with the grass
ground.receiveShadow = true;
// everything outside the home floor lives in `world`, so home can hide it and become a
// plain "lobby" stage (growth/lobby in setupGrowth); the map and the pond show it again
const world = new THREE.Group();
world.name = 'world';
scene.add(world);
world.add(ground);

// ------------------------------------------------------------ models
const loader = new GLTFLoader();
const cache = new Map();
function loadGLB(rel) {
  if (!cache.has(rel)) cache.set(rel, loader.loadAsync(MODELS + rel));
  return cache.get(rel);
}

async function place(desc, parent = world) {
  const gltf = await loadGLB(desc.model);
  const kit = desc.model.split('/')[0];
  // SkeletonUtils.clone also copies bones, so skinned characters can be instanced
  const obj = SkeletonUtils.clone(gltf.scene);
  obj.name = desc.model.split('/').pop().replace('.glb', '');
  obj.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = o.receiveShadow = true;
      const nm = o.material.name;
      if (nm.startsWith('leafs')) o.material.color.set(nm.includes('Dark') ? '#3f6b35' : '#5d8f3e');
      if (nm.startsWith('woodBark')) o.material.color.set('#6e4b34');
      if (o.material.map) o.material.map.magFilter = THREE.NearestFilter;   // crisp color atlas
    }
  });
  obj.position.set(...(desc.pos ?? [0, 0, 0]));
  obj.rotation.y = THREE.MathUtils.degToRad(desc.rotY ?? 0);
  obj.scale.setScalar((desc.scale ?? 1) * (data.kitScale[kit] ?? 1));
  parent.add(obj);
  return { obj, clips: gltf.animations };
}

const props = await Promise.all(data.props.map((d) => place(d)));
// world-space AABBs (rest pose): picking, and ground-plane colliders (see physics.js)
for (const p of props) { p.obj.updateMatrixWorld(true); p.box = new THREE.Box3().setFromObject(p.obj); }
const colliders = props.map((p) => makeCollider(p.obj.name, p.box, p.obj.position)).filter(Boolean);

// playground platforms (and the home floor) join the colliders:
// floors of different heights for the creature (growth/motion.js)
const playground = await loadPlayground();
const built = buildPlatforms(playground, scene);
colliders.push(...built.colliders);
const homeAt = new THREE.Vector3(...(data.areas?.home?.pos ?? [0, 0, 0])).setY(0);
for (const m of [...built.group.children]) if (m.position.clone().setY(0).distanceTo(homeAt) > 1) world.attach(m);   // the home floor stays
const homeFloor = built.group.children.filter((m) => m.position.clone().setY(0).distanceTo(homeAt) <= 1);
// in the lobby the square floor gives way to a dressed round island (growth/stage.js)
const stage = new Stage(scene, homeAt, data.areas.home.pos[1], place);

// the pack's human Player is replaced by the creature (same interface: pos, obj, update, throw, wave)
const player = new Creature(colliders, { pivot: params.get('pivot') ?? 'feet' });
player.pos.set(...(data.player.pos ?? [0, 0, 0]));
player.obj.rotation.y = THREE.MathUtils.degToRad(data.player.rotY ?? 0);
player.obj.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
scene.add(player.obj);
// home <-> map: the creature leaps along a Bezier curve (growth/travel.js)
const travel = new Travel(player, data.areas);

// sound effects are observers too: they react to the same events
const sound = new Sound(scene);
sound.load().catch((e) => console.warn('sound off:', e));   // load in the background; the game starts silent
// hard ground (roads, pavements, plazas) for footstep sounds: footprints of road and tile pieces
const hardGround = props.filter((p) => p.obj.name.includes('road') || p.obj.name.includes('tile')).map((p) => p.box);
const surface = (q) => (hardGround.some((b) => q.x >= b.min.x && q.x <= b.max.x && q.z >= b.min.z && q.z <= b.max.z) ? 'hard' : 'grass');
const up = (q, h) => q.clone().add(new THREE.Vector3(0, h, 0));
player.onStep.push((pl) => sound.play('step_' + surface(pl.pos), pl.pos.clone()));
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => sound.resume());

// My Little Growth: goals, levels and abilities (growth/game.js)
const growth = setupGrowth({ scene, player, sound, params, playground, travel, camera, world: data, worldGroup: world });
// 연못에 실제 하늘 사진이 비치게: 반사 방향으로 HDR 환경 맵을 읽음
growth.pond.water.material.uniforms.uSky.value = hdr;
growth.pond.water.material.uniforms.uUseSky.value = 1;

// collider outlines for the B key
const colliderView = new THREE.Group();
colliderView.visible = false;
for (const c of colliders) {
  const box = c.type === 'box'
    ? new THREE.Box3(new THREE.Vector3(c.lo[0], 0, c.lo[1]), new THREE.Vector3(c.hi[0], c.height, c.hi[1]))
    : new THREE.Box3(new THREE.Vector3(c.c[0] - c.r, 0, c.c[1] - c.r), new THREE.Vector3(c.c[0] + c.r, c.height, c.c[1] + c.r));
  colliderView.add(new THREE.Box3Helper(box, 0xff4433));
}
scene.add(colliderView);

// ------------------------------------------------------------ picking and click-to-move
let selected = null;        // picked object
let walkTarget = null;      // click-to-move goal on the ground
let stuck = 0;
const marker = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.3, 24),
  new THREE.MeshBasicMaterial({ color: 0x33ff66 }));
marker.rotation.x = -Math.PI / 2;
marker.visible = false;
scene.add(marker);

function setHighlight(obj, on) {
  obj.traverse((o) => {
    if (!o.isMesh) return;
    if (on) {               // materials are shared between copies: give this one its own
      o.userData.baseMaterial ??= o.material;
      o.material = o.material.clone();
      o.material.emissive = new THREE.Color(0.55, 0.42, 0.05);
    } else if (o.userData.baseMaterial) {
      o.material.dispose();
      o.material = o.userData.baseMaterial;
    }
  });
}
function select(obj) {
  selected = obj;
  document.getElementById('selected').textContent = selected ? selected.name : '-';
}

// pick the nearest object under the mouse; if it is the ground, walk there
function click(mx, my) {
  const ray = mouseRay(mx, my, innerWidth, innerHeight, camera);
  if (growth.pick(ray)) return;                 // a pebble in the pond, taken out to look at
  let best = null, bestT = Infinity;
  const pickable = props;
  for (const it of pickable) {
    const t = rayAABB(ray, it.box);
    if (t !== null && t < bestT) { best = it.obj; bestT = t; }
  }
  const tg = rayGround(ray);
  if (tg !== null && tg < bestT) {
    walkTarget = ray.at(tg, new THREE.Vector3()).setY(0);
    stuck = 0;
    select(null);
    sound.play('move');
  } else {
    select(best);
    sound.play('select');
  }
}

// ------------------------------------------------------------ follow camera
const cam = { yaw: THREE.MathUtils.degToRad(data.camera?.yaw ?? 0), pitch: 0.35, dist: 9,
              target: player.pos.clone().add(new THREE.Vector3(0, EYE_HEIGHT, 0)) };
if (params.get('cam')) {
  const [y, pt, r] = params.get('cam').split(',').map(Number);
  Object.assign(cam, { yaw: THREE.MathUtils.degToRad(y), pitch: pt, dist: r });
}
const camForward = () => new THREE.Vector3(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw));
function updateCamera(dt) {
  const goal = player.pos.clone().add(new THREE.Vector3(0, EYE_HEIGHT, 0));
  cam.target.lerp(goal, 1 - Math.exp(-10 * dt));
  const cp = Math.cos(cam.pitch);
  camera.position.set(Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp)
    .multiplyScalar(cam.dist).add(cam.target);
  camera.lookAt(cam.target);
  camera.updateMatrixWorld();
  // keep the shadow camera centred on the player
  sun.target.position.copy(player.pos);
  sun.position.copy(player.pos).addScaledVector(sunDir, -60);
}

// ------------------------------------------------------------ home = lobby
// at home only the creature and its floor show, on a plain background, like the
// screen before a game starts; leaving home brings the world in behind a white flash
// night sky: a vertical gradient with a soft glow and scattered stars, drawn once on a canvas
const lobbyBg = (() => {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  const v = g.createLinearGradient(0, 0, 0, 512);
  v.addColorStop(0, '#12123a'); v.addColorStop(0.55, '#2b2a6e'); v.addColorStop(1, '#5a4a9a');
  g.fillStyle = v; g.fillRect(0, 0, 1024, 512);
  for (const [x, y, r, col] of [[760, 300, 340, 'rgba(150,120,255,0.35)'], [300, 120, 260, 'rgba(90,140,255,0.22)']]) {
    const n = g.createRadialGradient(x, y, 0, x, y, r);
    n.addColorStop(0, col); n.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = n; g.fillRect(0, 0, 1024, 512);
  }
  for (let i = 0; i < 420; i++) {
    g.globalAlpha = 0.3 + Math.random() * 0.7;
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(Math.random() * 1024, Math.random() * 512, Math.random() < 0.08 ? 1.6 : 0.7, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
// split screen: shift the rendered view so the creature sits in the left half
let lobbyView = false;
function applyViewOffset() {
  // phones (narrow): creature in the top half, above the panel sheet
  const narrow = innerWidth <= 760;
  camera.zoom = lobbyView && narrow ? 0.72 : 1;   // a portrait view is narrow: step back so the island fits
  camera.updateProjectionMatrix();
  if (lobbyView && narrow) camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.17, innerWidth, innerHeight);
  else if (lobbyView) camera.setViewOffset(innerWidth, innerHeight, innerWidth * 0.22, innerHeight * 0.14, innerWidth, innerHeight);
  else camera.clearViewOffset();
}
addEventListener('resize', applyViewOffset);
const fadeEl = document.createElement('div');
fadeEl.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;transition:opacity .22s;z-index:4';
document.body.append(fadeEl);
function setLobby(on) {
  world.visible = !on;
  // bright daylight scene: only light above 1 (additive effects) blooms; at night a little more
  bloom.threshold = on ? 0.88 : 1.15;
  bloom.strength = on ? 0.6 : 0.4;
  rim.strength.value = on ? 0.9 : 0.35;   // a stronger backlight on the creature under the night sky
  rim.color.value.set(on ? '#cdbcff' : '#ffe9c7');
  stage.visible = on;
  for (const m of homeFloor) m.visible = !on;
  lobbyView = on;
  applyViewOffset();
  scene.background = on ? lobbyBg : sky;
  scene.fog = on ? null : fog;
}
function flashThen(f) { fadeEl.style.opacity = 1; setTimeout(() => { f(); fadeEl.style.opacity = 0; }, 180); }
travel.onDepart.push(() => { if (travel.where === 'home') flashThen(() => setLobby(false)); });
travel.onArrive.push((name) => {
  if (name !== 'home') return;
  flashThen(() => setLobby(true));
  player.obj.rotation.y = THREE.MathUtils.degToRad(data.areas.home.yaw);   // face the camera again
});
setLobby(travel.where === 'home');
if (travel.where === 'home' && !params.get('cam')) {
  const a = data.areas.home;
  Object.assign(cam, { yaw: THREE.MathUtils.degToRad(a.yaw), pitch: a.pitch ?? 0.35, dist: a.dist ?? 9 });
}

// ------------------------------------------------------------ input
const keys = new Set();
addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, textarea, button')) return;   // typing in a panel is not playing
  keys.add(e.code);
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) player.jumpPressed(); }
  if (e.code === 'KeyB') colliderView.visible = !colliderView.visible;
  if (e.code === 'KeyM' && !e.repeat) sound.toggleMute();
  if (e.code === 'F12') {
    e.preventDefault();
    const a = document.createElement('a');
    a.href = renderer.domElement.toDataURL('image/png');
    a.download = `shot_${Date.now()}.png`;
    a.click();
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));
let dragged = 0;
renderer.domElement.addEventListener('pointerdown', () => { dragged = 0; });
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!(e.buttons & 1)) return;
  dragged += Math.abs(e.movementX) + Math.abs(e.movementY);
  if (dragged >= CLICK_PIXELS) {
    camGoal = null;                                     // the player takes the camera back
    cam.yaw -= e.movementX * 0.005;
    cam.pitch = THREE.MathUtils.clamp(cam.pitch + e.movementY * 0.005, 0.05, 1.35);
  }
});
renderer.domElement.addEventListener('pointerup', (e) => {
  if (e.button === 0 && dragged < CLICK_PIXELS) click(e.clientX, e.clientY);
});
addEventListener('wheel', (e) => {
  if (e.target !== renderer.domElement) return;   // scrolling a panel is not zooming
  if (lobbyView) return;
  camGoal = null;
  cam.dist = THREE.MathUtils.clamp(cam.dist * 0.9 ** (-Math.sign(e.deltaY)), 3, 30);
});
function moveInput() {
  if (lobbyView) { walkTarget = null; return new THREE.Vector3(); }   // 홈에서는 이동하지 않음
  const fwd = camForward();
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
  const m = new THREE.Vector3()
    .addScaledVector(fwd, (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0))
    .addScaledVector(right, (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0));
  if (m.lengthSq() > 0) walkTarget = null;              // keys override click-to-move
  else if (walkTarget) {
    m.subVectors(walkTarget, player.pos).setY(0);
    if (m.length() < 0.2) { walkTarget = null; m.set(0, 0, 0); }
  }
  return m.lengthSq() > 0 ? m.normalize() : m;
}

// ------------------------------------------------------------ scripted demo (?demo=demo.json)
// same format as python/main.py Demo: {"t": 0, "walk": [x, z]}, {"throw": [x, z]}, {"click": [x, y, z]} ...
let demo = null, camGoal = null;
if (params.get('demo')) demo = (await (await fetch(params.get('demo'))).json()).sort((a, b) => a.t - b.t);
function demoStep(t, dt) {
  while (demo.length && demo[0].t <= t) {
    const e = demo.shift();
    if (e.walk) { walkTarget = new THREE.Vector3(e.walk[0], 0, e.walk[1]); stuck = 0; }
    if (e.go) travel.go(e.go);
    if (e.click) {
      const c = new THREE.Vector3(...e.click).project(camera);
      click((c.x + 1) / 2 * innerWidth, (1 - c.y) / 2 * innerHeight);
    }
    if (e.cam) {
      camGoal = [THREE.MathUtils.degToRad(e.cam[0]), e.cam[1], e.cam[2]];
      if (e.cut) [cam.yaw, cam.pitch, cam.dist] = camGoal;
    }
    if ('boxes' in e) colliderView.visible = e.boxes;
    if (e.deselect) select(null);
  }
}
// ease the camera toward a goal view (demo scripts and area changes)
travel.onDepart.push((name) => {
  walkTarget = null;
  const a = data.areas[name];
  camGoal = [THREE.MathUtils.degToRad(a.yaw), a.pitch ?? 0.35, a.dist ?? 9];
});
// level-up show: the camera comes closer and looks up a little, then goes back
growth.show.onStart.push(() => { walkTarget = null; camGoal = [cam.yaw, 0.22, 5.5]; });
// after a show the camera goes back to the view of the area it is in
const areaView = () => { const a = data.areas[travel.where] ?? {}; return [cam.yaw, a.pitch ?? 0.35, a.dist ?? 9]; };
growth.show.onEnd.push(() => { camGoal = areaView(); });
// the same for a pebble being made
growth.forge.onStart.push(() => { walkTarget = null; camGoal = [cam.yaw, 0.3, 5.5]; });
growth.forge.onDone.push(() => { camGoal = areaView(); });
growth.hatch.onStart.push(() => { camGoal = [cam.yaw, 0.25, 5]; });
growth.hatch.onEnd.push(() => { camGoal = areaView(); });
function easeCamera(dt) {
  if (camGoal) {
    const k = 1 - Math.exp(-2.5 * dt);
    let dy = (camGoal[0] - cam.yaw + Math.PI) % (2 * Math.PI);
    if (dy < 0) dy += 2 * Math.PI;
    cam.yaw += (dy - Math.PI) * k;
    cam.pitch += (camGoal[1] - cam.pitch) * k;
    cam.dist += (camGoal[2] - cam.dist) * k;
  }
}

// ------------------------------------------------------------ loop
let simT = 0;
if (params.get('soundlog')) sound.log = [];
function step(dt) {
  simT += dt;
  sound.time = simT;
  if (demo) demoStep(simT, dt);
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const before = player.pos.clone();
  if (!travel.update(dt)) player.update(dt, moveInput(), sprint);
  if (walkTarget) {                                     // blocked by a wall for a while: give up
    const moved = Math.hypot(player.pos.x - before.x, player.pos.z - before.z);
    stuck = moved < 0.3 * Creature.WALK * dt ? stuck + dt : 0;
    if (stuck > 0.6) walkTarget = null;
  }
  growth.update(dt);
  stage.update(dt);
  easeCamera(dt);
  marker.visible = walkTarget !== null;
  if (walkTarget) marker.position.copy(walkTarget).setY(0.02);
  updateCamera(dt);
  // third-person games put the ears on the character and turn them with the camera
  sound.setListener(up(player.pos, EYE_HEIGHT), camera.quaternion);
}

function renderFrame() {
  composer.render();
}

const hudFps = document.getElementById('fps');
const clock = new THREE.Clock();
let frames = 0, fpsTime = 0;
updateCamera(0);
window.__game = { player, travel, colliders, keys, camera, step, growth };   // for debugging in the browser console

if (params.get('t')) {
  // test mode: simulate a fixed number of 1/60 s steps, then keep showing that frame
  const n = Math.round(Number(params.get('t')) * 60);
  for (let i = 0; i < n; i++) step(1 / 60);
  renderer.setAnimationLoop(renderFrame);
  if (sound.log) document.body.dataset.sounds = JSON.stringify(sound.log.map(([t, r]) => [Math.round(t * 100) / 100, r]));
  document.title = 'READY';
} else {
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!window.__game.paused) step(dt);
    renderFrame();
    frames++; fpsTime += dt;
    if (fpsTime > 0.5) { hudFps.textContent = `${Math.round(frames / fpsTime)} fps`; frames = 0; fpsTime = 0; }
  });
}
