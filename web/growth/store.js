// The one place that holds the game's state. The UI only sends requests here
// (completeGoal, feed, ...); the 3D side only listens to the events this store
// emits (observer pattern, the same as the pack's onGreet/onThrow lists).
//
//   UI --action--> store --event--> creature, HUD, inventory bar
//
// The level is never stored. It is computed from the number of completed goals,
// so the two can never disagree.

// Growth: one completed goal = one achievement, whatever the goal was.
export const LEVELS = [
  { lv: 1, need: 0, jumps: 0, ability: '걷기', grow: null },
  { lv: 2, need: 1, jumps: 1, ability: '점프', grow: 'legs' },
  { lv: 3, need: 3, jumps: 2, ability: '이단 점프', grow: 'spring' },
];
// the motions shown in the 《모션》 list, and the level that unlocks each
export const MOTIONS = [
  { name: '걷기', lv: 1 }, { name: '달리기', lv: 2 }, { name: '점프', lv: 2 }, { name: '이단 점프', lv: 3 },
];

// Taste food: which look it unlocks and where that look goes (one look per slot)
export const FOODS = {
  leaf:     { name: '나뭇잎', look: 'leafEars',    slot: 'ears',    lookName: '나뭇잎 귀', where: '귀' },
  mushroom: { name: '버섯',   look: 'mushroomCap', slot: 'headTop', lookName: '버섯 모자', where: '머리 위' },
  crystal:  { name: '수정',   look: 'crystalHorn', slot: 'headTop', lookName: '수정 뿔',   where: '머리 위' },
  star:     { name: '별',     look: 'starGlow',    slot: 'skin',    lookName: '별빛 피부', where: '피부' },
};
export const LOOK_SLOT = Object.fromEntries(Object.values(FOODS).map((f) => [f.look, f.slot]));
export const LOOK_NAME = Object.fromEntries(Object.values(FOODS).map((f) => [f.look, f.lookName]));

// Mood pebble emotions: each has its own colour; the person only says how much of each
export const EMOTIONS = [
  { key: 'down',    name: '우울',   color: '#4a5a9c', icon: '🌧️', pick: true },
  { key: 'anxious', name: '불안',   color: '#8b6cc4', icon: '🌀', pick: true },
  { key: 'angry',   name: '화',     color: '#e0663f', icon: '🔥', pick: true },
  { key: 'calm',    name: '평온',   color: '#8fd0f2', icon: '🍃', pick: true },
  { key: 'joy',     name: '기쁨',   color: '#ffd84a', icon: '☀️', pick: true },
  // no longer offered (kept so pebbles made earlier keep their colours)
  { key: 'lonely',  name: '외로움', color: '#7d98a8' },
  { key: 'drained', name: '무기력', color: '#9c8f7f' },
  { key: 'proud',   name: '뿌듯함', color: '#ff9f4a' },
];
// the five offered in the pebble panel, each tapped up to 3 times (a little, some, a lot)
export const MOODS = EMOTIONS.filter((e) => e.pick);

export const GOAL_IDEAS = ['방 청소 10분', '샤워하기', '식사 챙겨 먹기', '과제 하나 끝내기', '산책 10분', '잠깐 쉬기'];

export const today = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function levelOf(totalDone) {
  let cur = LEVELS[0];
  for (const l of LEVELS) if (totalDone >= l.need) cur = l;
  return cur;
}
export function nextLevel(totalDone) {
  return LEVELS.find((l) => l.need > totalDone) ?? null;
}

export function freshState() {
  return {
    version: 1,
    name: '',
    totalDone: 0,
    goals: [],                 // { id, title, date, done, doneAt }
    inventory: {},             // food id -> count
    unlockedLooks: [],         // looks ever fed, free to wear again
    equipped: { ears: null, headTop: null, tail: null, skin: null },
    collected: {},             // pickup id -> date it was picked up (comes back the next day)
    hatched: false,            // the egg hatches once, on the first visit
    pebbles: [],               // mood pebbles, one a day: { date, moods: { emotion key: 0..100 }, inPond }
  };
}

// ------------------------------------------------------------ saving (localStorage)
export const SAVE_KEY = 'my-little-growth-v1';

export function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (!saved || saved.version !== 1) return freshState();
    // merge with defaults so a save from an older build still has every field
    const s = { ...freshState(), ...saved };
    s.equipped = { ...freshState().equipped, ...saved.equipped };
    s.pebbles ??= [];
    s.hatched ??= true;        // saves from before the egg existed: already hatched
    return s;
  } catch {
    return freshState();
  }
}
export function saveState(state) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch { /* private mode: play without saving */ }
}
export function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ } }

export class Store {
  constructor(state = freshState()) {
    this.state = state;
    this.listeners = {};       // event name -> [f]
  }
  on(event, f) { (this.listeners[event] ??= []).push(f); return this; }
  emit(event, payload) {
    for (const f of this.listeners[event] ?? []) f(payload, this.state);
    if (event !== 'change') for (const f of this.listeners.change ?? []) f({ event, ...payload }, this.state);
  }

  get level() { return levelOf(this.state.totalDone); }

  setName(name) {
    this.state.name = name.trim().slice(0, 12) || '몽이';
    this.emit('renamed', { name: this.state.name });
  }

  addGoal(title) {
    title = title.trim().slice(0, 40);
    if (!title) return null;
    const goal = { id: `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, title, date: today(), done: false, doneAt: null };
    this.state.goals.push(goal);
    this.emit('goalAdded', { goal });
    return goal;
  }

  removeGoal(id) {
    const i = this.state.goals.findIndex((g) => g.id === id && !g.done);
    if (i < 0) return;
    const [goal] = this.state.goals.splice(i, 1);
    this.emit('goalRemoved', { goal });
  }

  // a real-life goal done: +1 achievement, maybe a new level and ability
  completeGoal(id) {
    const goal = this.state.goals.find((g) => g.id === id);
    if (!goal || goal.done) return;
    const before = this.level;
    goal.done = true;
    goal.doneAt = new Date().toISOString();
    this.state.totalDone++;
    this.emit('goalDone', { goal });
    const after = this.level;
    if (after.lv > before.lv) this.emit('levelUp', { from: before, to: after });
  }

  isCollectedToday(pickupId) { return this.state.collected[pickupId] === today(); }

  // food picked up in the world: it goes to the inventory, it is NOT eaten yet
  collect(pickupId, food) {
    this.state.collected[pickupId] = today();
    this.state.inventory[food] = (this.state.inventory[food] ?? 0) + 1;
    this.emit('collected', { pickupId, food });
  }

  // eat one food from the inventory: its look is unlocked for good and put on
  feed(food) {
    const f = FOODS[food];
    if (!f || !(this.state.inventory[food] > 0)) return false;
    this.state.inventory[food]--;
    if (!this.state.unlockedLooks.includes(f.look)) this.state.unlockedLooks.push(f.look);
    const replaced = this.state.equipped[f.slot];
    this.state.equipped[f.slot] = f.look;
    this.emit('fed', { food, look: f.look, slot: f.slot, replaced: replaced !== f.look ? replaced : null });
    return true;
  }

  // looks once eaten can be worn or taken off freely (taste can change)
  toggleLook(look) {
    if (!this.state.unlockedLooks.includes(look)) return;
    const slot = LOOK_SLOT[look];
    this.state.equipped[slot] = this.state.equipped[slot] === look ? null : look;
    this.emit('looksChanged', { look, slot });
  }

  hatch() { if (this.state.hatched) return; this.state.hatched = true; this.state.hatchedAt = today(); this.emit('hatched', {}); }

  // mood pebble: once a day the person picks today's colour (and size, bumpiness)
  get pebbleToday() { return this.state.pebbles.find((p) => p.date === today()) ?? null; }
  makePebble(moods) {
    if (this.pebbleToday) return null;
    const clean = {};
    for (const e of EMOTIONS) { const v = Math.round(Math.min(100, Math.max(0, moods[e.key] ?? 0))); if (v > 0) clean[e.key] = v; }
    const pebble = { date: today(), moods: clean, inPond: false };
    this.state.pebbles.push(pebble);
    this.emit('pebbleMade', { pebble });
    return pebble;
  }
  pebbleToPond(date) {
    const p = this.state.pebbles.find((x) => x.date === date);
    if (!p || p.inPond) return;
    p.inPond = true;
    this.emit('pebbleInPond', { pebble: p });
  }

  // test and debug only (?debug): an achievement without a goal
  debugAchieve() {
    const g = this.addGoal('(테스트) 성취 +1');
    if (g) this.completeGoal(g.id);
  }
}
