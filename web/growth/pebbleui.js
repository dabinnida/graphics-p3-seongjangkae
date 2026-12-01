// 《기분 조약돌》 panel: five mood tiles (each with its own colour); tapping a tile
// raises it one step (a little, some, a lot) and a fourth tap clears it. Then make
// today's pebble (once a day). The panel only asks the store; the 3D show listens
// to the store's 'pebbleMade' event (see game.js).
import { EMOTIONS, MOODS } from './store.js';

const STEPS = 3;

export class PebblePanel {
  constructor(root, store) {
    this.store = store;
    this.level = Object.fromEntries(MOODS.map((e) => [e.key, 0]));
    this.el = document.createElement('div');
    this.el.id = 'mlg-pebble';
    this.el.className = 'mlg-card';
    this.el.innerHTML = `<div class="mlg-head"><b>기분 조약돌</b><small>하루 1회</small></div>
      <div class="mlg-sub">오늘 있었던 마음을 눌러 주세요. 더 누르면 더 커져요.</div>
      <div class="mlg-moods">${MOODS.map((e) => `<button class="mlg-mood" data-k="${e.key}" style="--c:${e.color}">
        <span class="mlg-mood-icon">${e.icon}</span><span>${e.name}</span><span class="mlg-dots"></span></button>`).join('')}</div>
      <div class="mlg-pebble-row"><span class="mlg-swatch"></span><button class="mlg-primary">조약돌 만들기</button></div>
      <div class="mlg-sub mlg-pebble-note"></div>
      <div class="mlg-head mlg-shelf-head"><b>모아 둔 조약돌</b><small class="mlg-shelf-count"></small></div>
      <div class="mlg-shelf"></div>`;
    root.append(this.el);
    this.tiles = Object.fromEntries([...this.el.querySelectorAll('.mlg-mood')].map((b) => [b.dataset.k, b]));
    for (const [k, b] of Object.entries(this.tiles)) b.onclick = () => { b.blur(); this.level[k] = (this.level[k] + 1) % (STEPS + 1); this.draw(); };
    this.swatch = this.el.querySelector('.mlg-swatch');
    this.button = this.el.querySelector('.mlg-primary');
    this.note = this.el.querySelector('.mlg-pebble-note');
    this.shelf = this.el.querySelector('.mlg-shelf');
    this.shelfCount = this.el.querySelector('.mlg-shelf-count');
    store.on('pebbleInPond', () => this.drawShelf());
    this.button.onclick = () => { this.button.blur(); this.onMake?.(this.values()); };
    store.on('pebbleMade', () => this.refresh());
    this.refresh();
  }
  draw() {
    for (const [k, b] of Object.entries(this.tiles)) {
      const n = this.level[k];
      b.classList.toggle('on', n > 0);
      b.style.setProperty('--a', `${[0, 35, 65, 100][n]}%`);
      b.querySelector('.mlg-dots').textContent = '●'.repeat(n) + '○'.repeat(STEPS - n);
    }
    this.preview();
  }
  values() { return Object.fromEntries(Object.entries(this.level).map(([k, n]) => [k, Math.round((n / STEPS) * 100)])); }
  preview(moods = this.values()) { this.swatch.style.background = bands(moods); }
  // every pebble made so far, newest first, with empty slots so the shelf reads as a collection
  drawShelf() {
    const list = [...this.store.state.pebbles].reverse();
    this.shelfCount.textContent = `${list.length}개`;
    const slots = list.map((p) => {
      const [, m, d] = p.date.split('-').map(Number);
      return `<div class="mlg-slot"><span class="mlg-swatch" style="background:${bands(p.moods)}"></span>
        <span>${m}/${d}</span>${p.inPond ? '<em>연못</em>' : ''}</div>`;
    });
    while (slots.length < 15 || slots.length % 5) slots.push('<div class="mlg-slot empty"></div>');
    this.shelf.innerHTML = slots.join('');
  }
  refresh() {
    const done = this.store.pebbleToday;
    this.button.disabled = !!done;
    for (const b of Object.values(this.tiles)) b.disabled = !!done;
    this.note.textContent = done ? '오늘의 조약돌을 만들었어요. 내일 또 만들어요.' : '';
    if (done?.moods) for (const k in this.level) this.level[k] = Math.round(((done.moods[k] ?? 0) / 100) * STEPS);
    this.draw();
    this.drawShelf();
  }
  set visible(v) { this.el.style.display = v ? '' : 'none'; }
}

// the same stacked bands as the pebble, bottom to top, as a CSS gradient
function bands(moods = {}) {
  const items = EMOTIONS.map((e) => ({ e, v: moods[e.key] ?? 0 })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 4);
  if (!items.length) return '#d8cbb8';
  const sum = items.reduce((a, x) => a + x.v, 0);
  let acc = 0;
  const stops = items.map((x) => { const a = acc; acc += (x.v / sum) * 100; return `${x.e.color} ${a}% ${acc}%`; });
  return `linear-gradient(0deg, ${stops.join(', ')})`;
}
