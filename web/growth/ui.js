// HTML panels over the 3D canvas: growth status, today's goals, toasts, naming.
// The panels never touch the 3D scene; they call store actions and re-draw
// themselves when the store emits an event.
import { LEVELS, GOAL_IDEAS, levelOf, nextLevel, today } from './store.js';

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

export class GrowthUI {
  constructor(store) {
    this.store = store;
    this.root = el('div', { id: 'mlg' });
    document.body.append(this.root);

    this.status = el('div', { id: 'mlg-status', class: 'mlg-card' });
    this.goals = el('div', { id: 'mlg-goals', class: 'mlg-card' });
    this.toasts = el('div', { id: 'mlg-toasts' });
    this.root.append(this.status, this.goals, this.toasts);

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
        el('h2', {}, '새 친구가 태어났어요'),
        el('p', {}, '아직 아무 특징이 없는 작은 생명체예요. 이름을 지어 주세요.'),
        input,
        el('button', { class: 'mlg-primary', onclick: done }, '이름 짓기')));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(); });
    this.root.append(modal);
    setTimeout(() => input.focus(), 50);
  }

  render() {
    this.renderStatus();
    this.renderGoals();
  }

  renderStatus() {
    const s = this.store.state;
    const lv = levelOf(s.totalDone);
    const next = nextLevel(s.totalDone);
    const prev = lv.need;
    const pct = next ? Math.round(((s.totalDone - prev) / (next.need - prev)) * 100) : 100;
    const abilities = LEVELS.map((l) => {
      const have = l.lv <= lv.lv;
      return el('li', { class: have ? 'have' : 'locked', title: have ? '획득' : `성취 ${l.need}개에 해금` },
        el('span', { class: 'mlg-icon' }, have ? '●' : '🔒'), ` ${l.ability}`,
        have ? null : el('small', {}, ` · 성취 ${l.need}`));
    });
    this.status.replaceChildren(
      el('div', { class: 'mlg-name' }, s.name || '이름 없는 친구', el('span', { class: 'mlg-lv' }, `Lv.${lv.lv}`)),
      el('div', { class: 'mlg-sub' }, `누적 성취 ${s.totalDone}개`),
      el('div', { class: 'mlg-bar' }, el('div', { class: 'mlg-fill', style: `width:${pct}%` })),
      el('div', { class: 'mlg-sub' }, next ? `다음 성장(${next.ability})까지 목표 ${next.need - s.totalDone}개` : '모든 능력을 얻었어요'),
      el('ul', { class: 'mlg-abilities' }, ...abilities),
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
        el('b', {}, '오늘의 작은 목표'),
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
