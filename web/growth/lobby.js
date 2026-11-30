// Home as a lobby (the screen before going out to play): the screen is split in two.
// Left: the creature alone on its floor (main.js shifts the camera's view with
// setViewOffset so the creature sits in the middle of the left half).
// Right: one square panel with tabs for quests, taste food, the mood pebble and motions.
// The existing panels are moved into the tabs while at home and moved back when leaving.
export class Lobby {
  constructor(root, store, tabs) {
    this.root = root;
    this.tabs = tabs;                      // [{ label, el }]
    this.el = document.createElement('div');
    this.el.id = 'mlg-lobby';
    this.el.className = 'mlg-card';
    this.bar = document.createElement('div');
    this.bar.className = 'mlg-tabs';
    this.pane = document.createElement('div');
    this.pane.className = 'mlg-pane';
    this.el.append(this.bar, this.pane);
    this.title = document.createElement('div');
    this.title.id = 'mlg-lobby-title';
    root.append(this.el, this.title);
    this.current = 0;
    for (const [i, t] of tabs.entries()) {
      const b = document.createElement('button');
      b.textContent = t.label;
      b.onclick = () => { b.blur(); this.select(i); };
      this.bar.append(b);
    }
    const title = () => {
      const lv = store.level.lv;
      this.title.innerHTML = `<b>${store.state.name || '알'}</b><span class="mlg-lv">Lv.${lv}</span>`;
    };
    store.on('change', title);
    title();
  }

  select(i) {
    this.current = i;
    [...this.bar.children].forEach((b, k) => b.classList.toggle('on', k === i));
    for (const [k, t] of this.tabs.entries()) t.el.style.display = k === i ? '' : 'none';
  }

  enter() {
    for (const t of this.tabs) this.pane.append(t.el);
    this.select(this.current);
    document.body.classList.add('lobby');
  }

  leave() {
    for (const t of this.tabs) { t.el.style.display = ''; this.root.append(t.el); }
    document.body.classList.remove('lobby');
  }
}
