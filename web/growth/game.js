// Wires the growth system to the pack's game: store <-> UI <-> creature <-> sound.
// main.js calls setupGrowth() once and growth.update(dt) every frame.
import * as THREE from 'three';
import { Store } from './store.js';
import { GrowthUI, josa } from './ui.js';
import { FoodField } from './foods.js';
import { FOODS, LOOK_NAME, loadState, saveState, clearSave } from './store.js';
import { Sparkles } from './effects.js';
import { LevelUpShow } from './levelup.js';
import { PebbleForge } from './pebble.js';
import { PebblePanel } from './pebbleui.js';

export function setupGrowth({ scene, player, sound, params, playground, travel = null, camera = null }) {
  // ?reset starts over (for demos); otherwise continue from the last visit
  if (params.has('reset')) clearSave();
  const store = new Store(loadState());
  store.on('change', (e, state) => saveState(state));
  const ui = new GrowthUI(store);
  const sparkles = new Sparkles(scene);
  const at = (h) => player.pos.clone().add(new THREE.Vector3(0, h, 0));

  // home <-> map button (the leap itself is in travel.js)
  if (travel) {
    const btn = document.createElement('button');
    btn.id = 'mlg-travel';
    btn.className = 'mlg-primary';
    const label = () => (travel.where === 'home' ? '맵으로 이동 →' : '← 홈으로');
    btn.textContent = label();
    btn.onclick = () => {
      btn.blur();
      if (!travel.go(travel.where === 'home' ? 'map' : 'home')) ui.toast('땅에 가만히 서 있을 때 이동할 수 있어요');
    };
    travel.onDepart.push(() => { btn.disabled = true; sound.play('jump2'); });
    travel.onArrive.push(() => { btn.disabled = false; btn.textContent = label(); });
    ui.root.append(btn);
  }

  // mood pebble: the panel asks, the store records, the forge shows it being made
  const pebblePanel = new PebblePanel(ui.root, store);
  const forge = new PebbleForge(scene, sparkles);
  pebblePanel.onMake = (choice) => {
    if (player.busy || forge.active || travel?.active) { ui.toast('잠깐만요, 하던 동작이 끝나면 만들 수 있어요'); return; }
    store.makePebble(choice);
  };
  store.on('pebbleMade', ({ pebble }) => {
    // form it beside the creature as seen from the camera (to its right, a little closer to us)
    const right = camera ? new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize() : new THREE.Vector3(1, 0, 0);
    const toCam = camera ? camera.position.clone().sub(player.pos).setY(0).normalize() : new THREE.Vector3(0, 0, 1);
    const at = player.pos.clone().addScaledVector(right, 1.0).addScaledVector(toCam, 0.5).add(new THREE.Vector3(0, 1.0, 0));
    player.lookAt = at.clone();
    forge.play(pebble, at, player.pos.y);
    sound.play('collect');
  });
  forge.onDone.push(() => { sound.play('land'); ui.toast('오늘의 조약돌이 생겼어요', 'big'); });
  if (travel) {
    const showHome = () => { pebblePanel.visible = travel.where === 'home'; };
    travel.onDepart.push(() => { pebblePanel.visible = false; });
    travel.onArrive.push(showHome);
    showHome();
  }

  // taste food in the world: touching it puts it in the inventory (eating is a separate choice)
  const foods = new FoodField(scene, playground.pickups, store);
  foods.onCollect.push((it) => {
    sound.play('collect', it.model.position.clone());
    sparkles.burst(it.model.position, { count: 10, color: '#fff3a8', speed: 1.5, up: 1.5 });
    ui.toast(`${josa(FOODS[it.food].name, '을', '를')} 주웠어요. 보관함에서 골라 먹일 수 있어요`);
  });

  // the creature starts with the abilities and looks it already has, without the show
  player.setLevel(store.level, false);
  player.scene = scene;
  player.applyLooks(store.state.equipped);

  // feeding: the UI asks, the store decides, the creature shows it
  ui.onFeed = (food) => {
    if (player.busy || !player.motion.grounded) { ui.toast('땅에 가만히 서 있을 때 먹을 수 있어요'); return; }
    store.feed(food);
  };
  store.on('fed', ({ food, look }) => {
    sound.play('eat');
    player.eat(food, () => {
      player.applyLooks(store.state.equipped, look);
      sparkles.burst(at(0.9), { count: 16, color: '#ffd1e0' });
      ui.toast(`${josa(LOOK_NAME[look], '이', '가')} 생겼어요!`, 'big');
    });
  });
  store.on('looksChanged', () => player.applyLooks(store.state.equipped));

  store.on('goalDone', ({ goal }) => {
    ui.toast(`"${goal.title}" 해냈어요! 성취 +1`);
    sound.play('goal');
    sparkles.burst(at(0.6), { count: 8, color: '#ffb3c9', speed: 1.2, up: 2 });
  });
  // level up: a short show (levelup.js), then the new ability is explained
  const show = new LevelUpShow(scene, player, sparkles);
  store.on('levelUp', ({ to }) => {
    player.setLevel(to, true);
    show.play();
    sound.play('levelup');
    const how = to.jumps === 1 ? 'Space로 뛰어 보세요' : '공중에서 Space를 한 번 더 누르세요';
    setTimeout(() => ui.toast(`Lv.${to.lv} ${to.ability}를 배웠어요! ${how}`, 'big'), 2300);
  });

  // Space before the jump is learned: say why, kindly, not too often
  let nopeAt = -10;
  player.onJumpLocked.push(() => {
    sound.play('nope');
    if (performance.now() / 1000 - nopeAt > 4) {
      nopeAt = performance.now() / 1000;
      ui.toast('아직 다리가 없어서 점프를 못 해요. 오늘의 작은 목표를 하나 해내면 자라요.');
    }
  });
  player.onJump.push((pl, n) => sound.play(n === 2 ? 'jump2' : 'jump', at(0.3)));
  player.onLand.push((pl, v) => { if (v > 3) sound.play('land', at(0), Math.min(1, v / 9)); });

  if (params.has('debug')) {
    const b = document.createElement('button');
    b.textContent = '(debug) 성취 +1';
    b.className = 'mlg-primary';
    b.style.cssText = 'position:fixed;left:12px;bottom:110px;pointer-events:auto;';
    b.onclick = () => store.debugAchieve();
    document.body.append(b);
  }

  return {
    store, ui, sparkles, foods, show, forge,
    update(dt) { show.update(dt); forge.update(dt); sparkles.update(dt); foods.update(dt, player.pos); },
  };
}
