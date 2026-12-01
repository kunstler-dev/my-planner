// Weekly review, Monday to Sunday: money against the previous week, top expense categories and budgets;
// applications, habits, tasks and channel subscribers. Each finished week is saved (the newest 52).
import { state, update } from '../state.js';
import { h, icon, money, card, compact } from '../ui.js';
import { t } from '../i18n.js';
import { today, prettyDate } from '../dates.js';
import { addDaysIso } from '../planner-calc.js';
import { catLabel } from '../labels.js';
import { weekOf, weeklyReview, upsertReview } from '../productivity-calc.js';

let shownWeek = null;

const pct = (a, b) => (b ? `${a >= b ? '+' : '−'}${Math.round(Math.abs((a - b) / b) * 100)}%` : '');

function line(label, value, note) {
  return h('div', { class: 'list-row compact' }, h('div', { class: 'grow meta' }, label), h('div', { class: 'amount' }, value), note && h('span', { class: 'meta', style: { minWidth: '52px', textAlign: 'right' } }, note));
}

export function reviewView() {
  const current = weekOf(today()).start;
  shownWeek ||= current;
  const s = weeklyReview(state.data, shownWeek);
  const saved = state.data.weeklyReviews.find((w) => w.week === shownWeek);
  // A finished week is kept, so it can still be read once the data behind it changes.
  if (shownWeek < current && !saved) setTimeout(() => update((d) => (d.weeklyReviews = upsertReview(d.weeklyReviews, { week: s.start, summary: s })), { silent: true }), 0);
  const nav = (delta) => () => {
    shownWeek = addDaysIso(shownWeek, delta * 7);
    if (shownWeek > current) shownWeek = current;
    update(() => {});
  };
  const m = s.money;
  return h(
    'div',
    { class: 'page' },
    h(
      'div',
      { class: 'page-head' },
      h(
        'div',
        {},
        h('h1', {}, t('nav.review')),
        h(
          'div',
          { class: 'row' },
          h('button', { class: 'btn ghost sm icon-only', title: t('review.prev'), onclick: nav(-1) }, icon('left', 16)),
          h('span', { style: { fontWeight: 600, minWidth: '190px', textAlign: 'center' } }, `${prettyDate(s.start)} — ${prettyDate(s.end)}`),
          h('button', { class: 'btn ghost sm icon-only', title: t('review.next'), disabled: shownWeek >= current, onclick: nav(1) }, icon('right', 16)),
        ),
      ),
    ),
    h(
      'div',
      { class: 'grid cols-2', style: { alignItems: 'start' } },
      card(
        t('review.money'),
        null,
        h('div', { class: 'list' }, line(t('finance.incomes'), money(m.income), pct(m.income, m.prevIncome)), line(t('finance.expenses'), money(m.expense), pct(m.expense, m.prevExpense)), line(t('review.prevWeek'), `${money(m.prevIncome)} / ${money(m.prevExpense)}`)),
        h('div', { class: 'day-head' }, t('review.topCategories')),
        h('div', { class: 'list' }, m.top.length ? m.top.map((c) => line(catLabel(c.category), money(c.sum))) : h('p', { class: 'meta' }, '—')),
        s.budgets.length > 0 && [h('div', { class: 'day-head' }, t('review.budgets')), h('div', { class: 'list' }, s.budgets.map((b) => line(b.over ? `⚠ ${catLabel(b.category)}` : catLabel(b.category), `${Math.round(b.share * 100)}%`)))],
      ),
      card(
        t('review.work'),
        null,
        h(
          'div',
          { class: 'list' },
          line(t('review.sent'), String(s.career.sent)),
          line(t('review.replies'), String(s.career.replies)),
          line(t('review.interviews'), String(s.career.interviews)),
          line(t('review.habits'), s.habits.share != null ? `${Math.round(s.habits.share * 100)}%` : '—'),
          line(t('review.tasks'), String(s.tasks)),
          s.subscribers && line(t('channel.subscribers'), compact(s.subscribers.end), `${s.subscribers.change >= 0 ? '+' : '−'}${compact(Math.abs(s.subscribers.change))}`),
        ),
      ),
    ),
    h('p', { class: 'meta gap-t' }, t('review.savedN', { n: state.data.weeklyReviews.length })),
  );
}
