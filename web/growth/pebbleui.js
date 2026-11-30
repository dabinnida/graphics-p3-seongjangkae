// 《기분 조약돌》 panel: pick today's colour with R, G, B sliders, plus size and
// bumpiness, then make the pebble (once a day). The panel only asks the store;
// the 3D show listens to the store's 'pebbleMade' event (see game.js).
const SLIDERS = [
  { key: 'r', label: 'R', max: 255, value: 150, track: 'linear-gradient(90deg,#000,#f00)' },
  { key: 'g', label: 'G', max: 255, value: 170, track: 'linear-gradient(90deg,#000,#0f0)' },
  { key: 'b', label: 'B', max: 255, value: 230, track: 'linear-gradient(90deg,#000,#00f)' },
  { key: 'size', label: '크기', max: 100, value: 50, track: '#e9dde5' },
  { key: 'bump', label: '울퉁불퉁', max: 100, value: 40, track: '#e9dde5' },
];

export class PebblePanel {
  constructor(root, store) {
    this.store = store;
    this.el = document.createElement('div');
    this.el.id = 'mlg-pebble';
    this.el.className = 'mlg-card';
    this.el.innerHTML = `<div class="mlg-head"><b>기분 조약돌</b><small>하루 1회</small></div>
      <div class="mlg-sub">오늘 기분은 어떤 색인가요?</div>
      ${SLIDERS.map((s) => `<label class="mlg-slider"><span>${s.label}</span>
        <input type="range" min="0" max="${s.max}" value="${s.value}" data-k="${s.key}" style="--track:${s.track}"></label>`).join('')}
      <div class="mlg-pebble-row"><span class="mlg-swatch"></span><button class="mlg-primary">조약돌 만들기</button></div>
      <div class="mlg-sub mlg-pebble-note"></div>`;
    root.append(this.el);
    this.inputs = Object.fromEntries([...this.el.querySelectorAll('input')].map((i) => [i.dataset.k, i]));
    this.swatch = this.el.querySelector('.mlg-swatch');
    this.button = this.el.querySelector('button');
    this.note = this.el.querySelector('.mlg-pebble-note');
    this.el.addEventListener('input', () => this.preview());
    this.button.onclick = () => {
      this.button.blur();
      const v = this.values();
      this.onMake?.({ color: [v.r, v.g, v.b], size: v.size / 100, bump: v.bump / 100 });
    };
    store.on('pebbleMade', () => this.refresh());
    this.preview();
    this.refresh();
  }
  values() { return Object.fromEntries(Object.entries(this.inputs).map(([k, i]) => [k, Number(i.value)])); }
  preview() { const v = this.values(); this.swatch.style.background = `rgb(${v.r},${v.g},${v.b})`; }
  refresh() {
    const done = this.store.pebbleToday;
    this.button.disabled = !!done;
    for (const i of Object.values(this.inputs)) i.disabled = !!done;
    this.note.textContent = done ? '오늘의 조약돌을 만들었어요. 내일 또 만들어요.' : '';
    if (done) {
      const [r, g, b] = done.color;
      this.inputs.r.value = r; this.inputs.g.value = g; this.inputs.b.value = b;
      this.preview();
    }
  }
  set visible(v) { this.el.style.display = v ? '' : 'none'; }
}
