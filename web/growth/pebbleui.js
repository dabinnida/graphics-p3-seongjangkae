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
      <div class="mlg-sub mlg-pebble-note"></div>`;
    root.append(this.el);
    this.tiles = Object.fromEntries([...this.el.querySelectorAll('.mlg-mood')].map((b) => [b.dataset.k, b]));
    for (const [k, b] of Object.entries(this.tiles)) b.onclick = () => { b.blur(); this.level[k] = (this.level[k] + 1) % (STEPS + 1); this.draw(); };
    this.swatch = this.el.querySelector('.mlg-swatch');
    this.button = this.el.querySelector('.mlg-primary');
    this.note = this.el.querySelector('.mlg-pebble-note');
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
  // the same stacked bands as the pebble, bottom to top, as a CSS gradient
  preview(moods = this.values()) {
    const items = EMOTIONS.map((e) => ({ e, v: moods[e.key] ?? 0 })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 4);
    if (!items.length) { this.swatch.style.background = '#d8cbb8'; return; }
    const sum = items.reduce((a, x) => a + x.v, 0);
    let acc = 0;
    const stops = items.map((x) => { const a = acc; acc += (x.v / sum) * 100; return `${x.e.color} ${a}% ${acc}%`; });
    this.swatch.style.background = `linear-gradient(0deg, ${stops.join(', ')})`;
  }
  refresh() {
    const done = this.store.pebbleToday;
    this.button.disabled = !!done;
    for (const b of Object.values(this.tiles)) b.disabled = !!done;
    this.note.textContent = done ? '오늘의 조약돌을 만들었어요. 내일 또 만들어요.' : '';
    if (done?.moods) for (const k in this.level) this.level[k] = Math.round(((done.moods[k] ?? 0) / 100) * STEPS);
    this.draw();
  }
  set visible(v) { this.el.style.display = v ? '' : 'none'; }
}
