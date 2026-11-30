// 《기분 조약돌》 panel: one slider per emotion (each emotion has its own colour), then
// make today's pebble (once a day). The panel only asks the store; the 3D show listens
// to the store's 'pebbleMade' event (see game.js).
import { EMOTIONS } from './store.js';

export class PebblePanel {
  constructor(root, store) {
    this.store = store;
    this.el = document.createElement('div');
    this.el.id = 'mlg-pebble';
    this.el.className = 'mlg-card';
    this.el.innerHTML = `<div class="mlg-head"><b>기분 조약돌</b><small>하루 1회</small></div>
      <div class="mlg-sub">오늘 어떤 마음이 얼마나 있었나요? 없으면 0이어도 괜찮아요.</div>
      ${EMOTIONS.map((e) => `<label class="mlg-slider"><span><i style="background:${e.color}"></i>${e.name}</span>
        <input type="range" min="0" max="100" value="0" data-k="${e.key}" style="--track:linear-gradient(90deg,#f3ecef,${e.color})"></label>`).join('')}
      <div class="mlg-pebble-row"><span class="mlg-swatch"></span><button class="mlg-primary">조약돌 만들기</button></div>
      <div class="mlg-sub mlg-pebble-note"></div>`;
    root.append(this.el);
    this.inputs = Object.fromEntries([...this.el.querySelectorAll('input')].map((i) => [i.dataset.k, i]));
    this.swatch = this.el.querySelector('.mlg-swatch');
    this.button = this.el.querySelector('button');
    this.note = this.el.querySelector('.mlg-pebble-note');
    this.el.addEventListener('input', () => this.preview());
    this.button.onclick = () => { this.button.blur(); this.onMake?.(this.values()); };
    store.on('pebbleMade', () => this.refresh());
    this.refresh();
  }
  values() { return Object.fromEntries(Object.entries(this.inputs).map(([k, i]) => [k, Number(i.value)])); }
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
    for (const i of Object.values(this.inputs)) i.disabled = !!done;
    this.note.textContent = done ? '오늘의 조약돌을 만들었어요. 내일 또 만들어요.' : '';
    if (done?.moods) for (const [k, i] of Object.entries(this.inputs)) i.value = done.moods[k] ?? 0;
    this.preview();
  }
  set visible(v) { this.el.style.display = v ? '' : 'none'; }
}
