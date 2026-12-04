// Wires the growth system to the pack's game: store <-> UI <-> creature <-> sound.
// main.js calls setupGrowth() once and growth.update(dt) every frame.
import * as THREE from 'three';
import { Store } from './store.js';
import { GrowthUI, josa } from './ui.js';
import { FoodField } from './foods.js';
import { FOODS, LOOK_NAME, loadState, saveState, clearSave } from './store.js';
import { Sparkles } from './effects.js';
import { LevelUpShow } from './levelup.js';
import { PebbleForge, makePebbleMesh, pebbleRadius } from './pebble.js';
import { Pond } from './pond.js';
import { Hatch } from './hatch.js';
import { Lobby } from './lobby.js';
import { EMOTIONS } from './store.js';
import { PebblePanel } from './pebbleui.js';

export function setupGrowth({ scene, player, sound, params, playground, travel = null, camera = null, world = {}, worldGroup = scene }) {
  // ?reset starts over (for demos); otherwise continue from the last visit
  if (params.has('reset')) clearSave();
  const store = new Store(loadState());
  store.on('change', (e, state) => saveState(state));
  const ui = new GrowthUI(store);
  const sparkles = new Sparkles(scene);
  const at = (h) => player.pos.clone().add(new THREE.Vector3(0, h, 0));

  // area buttons: one for every other area (the leap itself is in travel.js)
  if (travel) {
    const bar = document.createElement('div');
    bar.id = 'mlg-travel';
    ui.root.append(bar);
    const draw = () => {
      bar.innerHTML = '';
      for (const [name, a] of Object.entries(travel.areas)) {
        if (name === travel.where) continue;
        const b = document.createElement('button');
        b.className = 'mlg-primary';
        b.textContent = `${a.label}으로 →`;
        b.onclick = () => {
          b.blur();
          if (!travel.go(name)) ui.toast('땅에 가만히 서 있을 때 이동할 수 있어요');
        };
        bar.append(b);
      }
    };
    travel.onDepart.push(() => { bar.querySelectorAll('button').forEach((b) => { b.disabled = true; }); sound.play('jump2'); });
    travel.onArrive.push(draw);
    draw();
  }

  let lobby = null;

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
  forge.onDone.push((pebble, mesh) => {
    sound.play('land');
    homePebbles.set(pebble.date, mesh);
    ui.toast('오늘의 조약돌이 생겼어요. 기분 연못에 가져다 놓아요', 'big');
  });

  // the pond: pebbles already there are placed at once; new ones are carried there
  const pond = world.pond ? new Pond(worldGroup, world.pond, sparkles) : null;
  const homePebbles = new Map();                     // date -> mesh, made but not in the pond yet
  if (pond) {
    player.motion.colliders.push({ type: 'circle', c: [world.pond.pos[0], world.pond.pos[2]], r: world.pond.r + 0.2, height: 0.5, name: 'pond' });
    const home = world.areas?.home?.pos ?? [0, 0, 0];
    store.state.pebbles.forEach((p, i) => {
      if (p.inPond) { pond.place(p, i); return; }
      const m = makePebbleMesh(p);                   // made earlier but not taken to the pond yet
      m.position.set(home[0] + 1.3, home[1] + pebbleRadius(p) * 0.45, home[2] + 1.1);
      scene.add(m);
      homePebbles.set(p.date, m);
    });
    // leaving home with pebbles: the creature carries them on its head
    travel?.onDepart.push(() => {
      if (travel.where !== 'home') return;
      for (const m of homePebbles.values()) {
        if (m.parent === player.obj) continue;
        player.obj.attach(m);                        // keep its world position, then ease it onto the head
        m.userData.carry = 0;
      }
    });
    travel?.onArrive.push((name) => {
      if (name !== 'pond') return;
      let k = 0;
      for (const [date, m] of homePebbles) {
        const p = store.state.pebbles.find((x) => x.date === date);
        const i = store.state.pebbles.indexOf(p);
        setTimeout(() => {
          const from = m.getWorldPosition(new THREE.Vector3());
          worldGroup.attach(m);
          player.squash.kick(3);
          pond.throwIn(p, m, from, i);
        }, 350 + 500 * k++);
      }
      homePebbles.clear();
    });
    pond.onSplash.push(() => sound.play('land', pond.center.clone()));
    pond.onSettled.push((p) => { store.pebbleToPond(p.date); ui.toast('조약돌이 연못에 가라앉았어요', 'big'); });
  }
  // taking a pebble out of the pond to look back at that day
  const memory = document.createElement('div');
  memory.id = 'mlg-memory';
  memory.className = 'mlg-card';
  memory.style.display = 'none';
  ui.root.append(memory);
  const showMemory = (date) => {
    const p = store.state.pebbles.find((x) => x.date === date);
    const [, mo, d] = date.split('-').map(Number);
    const rows = EMOTIONS.filter((e) => p?.moods?.[e.key]).sort((a, b) => p.moods[b.key] - p.moods[a.key])
      .map((e) => `<div class="mlg-mem-row"><span>${e.name}</span><i style="width:${p.moods[e.key]}%;background:${e.color}"></i></div>`).join('');
    memory.innerHTML = `<b>${mo}월 ${d}일의 조약돌</b><div class="mlg-sub">그날 이런 마음이 있었어요</div>${rows || '<div class="mlg-sub">조용한 하루였어요</div>'}
      <button class="mlg-primary">연못에 돌려놓기</button>`;
    memory.querySelector('button').onclick = (e) => { e.target.blur(); pond.release(); memory.style.display = 'none'; };
    memory.style.display = '';
  };
  const pick = (ray) => {
    if (!pond || travel?.where !== 'pond' || travel.active) return false;
    const date = pond.pick(ray);
    if (!date) return false;
    const toCam = camera.position.clone().sub(pond.center).setY(0).normalize();
    pond.hold(date, pond.center.clone().addScaledVector(toCam, pond.r * 0.7).setY(1.7));
    sound.play('collect');
    showMemory(date);
    return true;
  };
  travel?.onDepart.push(() => { if (pond?.held) { pond.release(); memory.style.display = 'none'; } });
  travel?.onArrive.push((name) => {
    if (name === 'pond' && store.state.pebbles.some((p) => p.inPond)) setTimeout(() => ui.toast('연못 속 조약돌을 클릭하면 그날을 꺼내 볼 수 있어요'), 1800);
  });

  // carried pebbles slide onto the head (local position lerp)
  const carryUpdate = (dt) => {
    for (const m of homePebbles.values()) {
      if (m.parent !== player.obj) continue;
      m.userData.carry = Math.min(1, (m.userData.carry ?? 0) + dt * 3);
      m.position.lerp(new THREE.Vector3(0, 1.15, 0), m.userData.carry * 0.5);
      m.rotation.y += dt * 2;
    }
  };
  // which panels each area shows: home is for recording the day, the map and the pond
  // are for moving around, so they keep the screen clear
  if (travel) {
    // home = lobby: the panels go into the tabs of one panel on the right half
    lobby = new Lobby(ui.root, store, [
      { label: '퀘스트', el: ui.goals }, { label: '취향 먹이', el: ui.inventory },
      { label: '기분 조약돌', el: pebblePanel.el }, { label: '모션', el: ui.status },
    ]);
    const PANELS = {
      home: [lobby.el, lobby.title],
      map: [ui.status, ui.inventory, document.getElementById('hud')],
      pond: [ui.status],
    };
    const all = [...new Set([...Object.values(PANELS).flat(), ui.goals, pebblePanel.el])];
    const show = (area) => {
      if (area === 'home') lobby.enter(); else lobby.leave();
      for (const p of all) if (p) p.style.display = PANELS[area]?.includes(p) || (area === 'home' && lobby.el.contains(p)) ? '' : 'none';
      if (area === 'home') lobby.select(lobby.current);
    };
    travel.onDepart.push(() => show(null));
    travel.onArrive.push(show);
    show(travel.where);
  }

  // taste food in the world: touching it puts it in the inventory (eating is a separate choice)
  const foods = new FoodField(worldGroup, playground.pickups, store);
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
  // first visit: an egg; naming it makes it hatch
  const hatch = new Hatch(scene, player, sparkles);
  if (!store.state.hatched) {
    hatch.showEgg();
    store.on('renamed', () => { if (!store.state.hatched) { hatch.play(); sound.play('levelup'); } });
    hatch.onEnd.push(() => { store.hatch(); ui.toast(`${josa(store.state.name, '이가', '가')} 깨어났어요! 반가워요`, 'big'); });
    if (store.state.name) setTimeout(() => { hatch.play(); sound.play('levelup'); }, 800);   // 이름만 있고 부화 도중 끊긴 경우: 다시 부화
  }

  // level up: a short show (levelup.js), then the new ability is explained
  const show = new LevelUpShow(scene, player, sparkles);
  store.on('levelUp', ({ to }) => {
    player.setLevel(to, true);
    show.play();
    sound.play('levelup');
    const how = to.jumps === 1 ? '달리기(Shift)와 점프(Space)를 배웠어요!' : `${to.ability}를 배웠어요! 공중에서 Space를 한 번 더 누르세요`;
    setTimeout(() => ui.toast(`Lv.${to.lv} ${how}`, 'big'), 2300);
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
    store, ui, sparkles, foods, show, forge, pond, hatch, pick, get lobby() { return lobby; },
    update(dt) { hatch.update(dt); show.update(dt); forge.update(dt); carryUpdate(dt); pond?.update(dt); sparkles.update(dt); foods.update(dt, player.pos); },
  };
}
