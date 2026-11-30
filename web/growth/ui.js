// HTML panels over the 3D canvas: growth status, today's goals, toasts, naming.
// The panels never touch the 3D scene; they call store actions and re-draw
// themselves when the store emits an event.
import { LEVELS, MOTIONS, GOAL_IDEAS, FOODS, levelOf, nextLevel, today } from './store.js';

export const FOOD_ICON = { leaf: '🍃', mushroom: '🍄', crystal: '💎', star: '⭐' };

const el = (tag, attrs = {}, ...children) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const c of children) if (c != null) e.append(c);
  return e;
};
const esc = (s) => s;   // text nodes are used everywhere, so no HTML escaping is needed
// Korean particles that depend on whether the last syllable has a final consonant
const batchim = (s) => { const c = s.charCodeAt(s.length - 1) - 0xac00; return c >= 0 && c <= 11171 && c % 28 !== 0; };
export const josa = (s, withB, without) => s + (batchim(s) ? withB : without);

export class GrowthUI {
  constructor(store) {
    this.store = store;
    this.root = el('div', { id: 'mlg' });
    document.body.append(this.root);

    this.status = el('div', { id: 'mlg-status', class: 'mlg-card' });
    this.goals = el('div', { id: 'mlg-goals', class: 'mlg-card' });
    this.toasts = el('div', { id: 'mlg-toasts' });
    this.inventory = el('div', { id: 'mlg-inventory' });
    this.selected = null;          // food chosen in the inventory
    this.onFeed = null;            // set by game.js: f(foodId)
    this.root.append(this.status, this.goals, this.toasts, this.inventory);

    store.on('change', () => this.render());
    this.render();
    if (!store.state.name) this.askName();
  }

  toast(text, kind = '') {
    const t = el('div', { class: `mlg-toast ${kind}` }, text);
    this.toasts.append(t);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3100);
  }

  askName() {
    const input = el('input', { type: 'text', maxlength: '12', placeholder: '몽이' });
    const done = () => { this.store.setName(input.value); modal.remove(); };
    const modal = el('div', { id: 'mlg-modal' },
      el('div', { class: 'mlg-card mlg-dialog' },
        el('h2', {}, '알이 하나 있어요'),
        el('p', {}, '곧 깨어날 것 같아요. 이름을 지어 주면 깨어나요.'),
        input,
        el('button', { class: 'mlg-primary', onclick: done }, '이름 짓기')));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(); });
    this.root.append(modal);
    setTimeout(() => input.focus(), 50);
  }

  render() {
    this.renderStatus();
    this.renderGoals();
    this.renderInventory();
  }

  // bottom bar: what was collected. Collecting and eating are separate steps:
  // choose a food here first, then read what it will do.
  renderInventory() {
    const inv = this.store.state.inventory;
    const slots = Object.entries(FOODS).map(([id, f]) => {
      const n = inv[id] ?? 0;
      return el('button', {
        class: `mlg-slot${n ? '' : ' empty'}${this.selected === id ? ' sel' : ''}`,
        title: n ? `${f.name} ${n}개` : `${f.name}: 아직 없어요`,
        onclick: () => { this.selected = this.selected === id || !n ? null : id; this.renderInventory(); },
      }, el('span', { class: 'mlg-food' }, FOOD_ICON[id]), el('span', { class: 'mlg-count' }, n ? `×${n}` : ''), el('small', {}, f.name));
    });
    const detail = this.selected && (inv[this.selected] ?? 0) > 0 ? this.foodDetail(this.selected) : null;
    if (!detail) this.selected = null;
    const s = this.store.state;
    const looks = s.unlockedLooks.map((look) => {
      const on = Object.values(s.equipped).includes(look);
      return el('button', { class: `mlg-chip${on ? ' on' : ''}`, title: on ? '눌러서 벗기' : '눌러서 입기', onclick: () => this.store.toggleLook(look) }, `${on ? '✓ ' : ''}${this.lookName(look)}`);
    });
    this.inventory.replaceChildren(detail ?? '',
      looks.length ? el('div', { class: 'mlg-card mlg-looks' }, el('b', {}, '내 외형'), ...looks) : '',
      el('div', { class: 'mlg-card mlg-bag' }, el('b', {}, '커스텀 · 취향 먹이'), ...slots));
  }

  foodDetail(id) {
    const f = FOODS[id];
    const cur = this.store.state.equipped[f.slot];
    const swap = cur && cur !== f.look ? ` (지금 ${josa(this.lookName(cur), '과', '와')} 바뀌어요)` : '';
    return el('div', { class: 'mlg-card mlg-detail' },
      el('div', {}, el('b', {}, `${FOOD_ICON[id]} ${f.name}`)),
      el('div', { class: 'mlg-sub' }, `먹으면: ${f.where}에 ${f.lookName}${swap}`),
      el('button', { class: 'mlg-primary', onclick: () => this.onFeed?.(id) }, `${josa(f.name, '을', '를')} 먹이기`));
  }

  lookName(look) {
    return Object.values(FOODS).find((f) => f.look === look)?.lookName ?? look;
  }

  renderStatus() {
    const s = this.store.state;
    const lv = levelOf(s.totalDone);
    const next = nextLevel(s.totalDone);
    const prev = lv.need;
    const pct = next ? Math.round(((s.totalDone - prev) / (next.need - prev)) * 100) : 100;
    const abilities = MOTIONS.map((m) => {
      const have = m.lv <= lv.lv, need = LEVELS.find((l) => l.lv === m.lv).need;
      return el('li', { class: have ? 'have' : 'locked', title: have ? '획득' : `성취 ${need}개에 해금` },
        el('span', { class: 'mlg-icon' }, have ? '✓' : '🔒'), ` ${m.name}`,
        have ? null : el('small', {}, ` · 성취 ${need}`));
    });
    this.status.replaceChildren(
      el('div', { class: 'mlg-name' }, s.name || '이름 없는 친구', el('span', { class: 'mlg-lv' }, `Lv.${lv.lv}`)),
      el('div', { class: 'mlg-sub' }, `누적 성취 ${s.totalDone}개`),
      el('div', { class: 'mlg-bar' }, el('div', { class: 'mlg-fill', style: `width:${pct}%` })),
      el('div', { class: 'mlg-sub' }, next ? `다음 성장(${next.ability})까지 목표 ${next.need - s.totalDone}개` : '모든 능력을 얻었어요'),
      el('div', { class: 'mlg-sub mlg-motion-head' }, '모션'),
      el('ul', { class: 'mlg-abilities' }, ...abilities),
      el('button', { class: 'mlg-ghost mlg-reset', onclick: (e) => {
        if (e.target.dataset.sure) { location.href = location.pathname + '?reset'; return; }
        e.target.dataset.sure = '1'; e.target.textContent = '정말 처음부터? 한 번 더 누르세요';
      } }, '처음부터 다시'),
    );
  }

  renderGoals() {
    const s = this.store.state;
    const d = today();
    const todays = s.goals.filter((g) => g.date === d);
    const open = todays.filter((g) => !g.done);
    const done = s.goals.filter((g) => g.done).slice(-6).reverse();

    const input = el('input', { type: 'text', maxlength: '40', placeholder: '오늘 해 볼 작은 일 (예: 물 한 잔 마시기)' });
    const add = () => { if (this.store.addGoal(input.value)) input.value = ''; };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });

    const collapsed = this.goals.classList.contains('collapsed');
    this.goals.replaceChildren(
      el('div', { class: 'mlg-head' },
        el('b', {}, '오늘의 작은 일 (퀘스트)'),
        el('button', { class: 'mlg-ghost', onclick: () => { this.goals.classList.toggle('collapsed'); } }, collapsed ? '펼치기' : '접기')),
      el('div', { class: 'mlg-body' },
        el('div', { class: 'mlg-add' }, input, el('button', { class: 'mlg-primary', onclick: add }, '추가')),
        el('div', { class: 'mlg-ideas' }, ...GOAL_IDEAS.map((t) => el('button', { class: 'mlg-chip', onclick: () => this.store.addGoal(t) }, `+ ${t}`))),
        open.length
          ? el('ul', { class: 'mlg-list' }, ...open.map((g) => el('li', {},
              el('span', {}, esc(g.title)),
              el('button', { class: 'mlg-done', onclick: () => this.store.completeGoal(g.id) }, '했어요'),
              el('button', { class: 'mlg-x', title: '지우기', onclick: () => this.store.removeGoal(g.id) }, '×'))))
          : el('p', { class: 'mlg-empty' }, todays.length ? '오늘 목표를 모두 해냈어요. 쉬어도 괜찮아요.' : '아직 목표가 없어요. 아주 작은 일이어도 좋아요.'),
        done.length ? el('div', { class: 'mlg-sub' }, '해낸 일') : null,
        done.length ? el('ul', { class: 'mlg-list done' }, ...done.map((g) => el('li', {}, el('span', {}, `✓ ${g.title}`), el('small', {}, g.date.slice(5).replace('-', '/'))))) : null,
      ),
    );
  }
}
