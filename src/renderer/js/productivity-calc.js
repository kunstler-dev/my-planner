// Productivity (pure, unit-tested): habits that check themselves and the weekly review.
import { addDaysIso, weekStart, budgetStatus } from './planner-calc.js';
import { totals, byCategory, inMonth } from './finance-calc.js';

// ---- habits that check themselves ----

/**
 * Habit rules (habit.auto): { kind: 'apply' } an application got its sent date that day; { kind: 'spend' } at
 * least one operation that day; { kind: 'noSpend', category } no expense in the category that day (checked for
 * yesterday); { kind: 'tasks', n } n tasks done that day. Rules of removed features (e.g. 'project') never match.
 */
export function habitRuleMet(rule, data, date) {
  if (!rule?.kind) return false;
  if (rule.kind === 'apply') return (data.career?.applications || []).some((a) => a.sentAt === date);
  if (rule.kind === 'spend') return (data.finance || []).some((e) => e.date === date);
  if (rule.kind === 'noSpend') return !(data.finance || []).some((e) => e.type === 'expense' && e.date === date && e.category === rule.category);
  if (rule.kind === 'tasks') return (data.tasks || []).filter((x) => x.done && x.doneAt === date).length >= Math.max(1, Number(rule.n) || 1);
  return false;
}

/**
 * Days to check now: [{ habitId, date }]. «No spending» looks at yesterday (the day is over), the others at today.
 * A day the user unchecked by hand (habit.autoOff) is never checked again by the rule.
 */
export function autoHabitMarks(data, today) {
  const out = [];
  for (const hb of data.habits || []) {
    if (!hb.auto?.kind) continue;
    const date = hb.auto.kind === 'noSpend' ? addDaysIso(today, -1) : today;
    if ((hb.days || []).includes(date) || (hb.autoOff || []).includes(date)) continue;
    if (hb.auto.kind === 'noSpend' && hb.createdAt && date < hb.createdAt) continue;
    if (habitRuleMet(hb.auto, data, date)) out.push({ habitId: hb.id, date });
  }
  return out;
}

// ---- weekly review ----

const inRange = (d, from, to) => !!d && d >= from && d <= to;

const subscribersAt = (snapshots, date) => [...(snapshots || [])].filter((s) => s.date <= date).sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.subscribers ?? null;

/** The week (Monday–Sunday) that contains `date`. */
export const weekOf = (date) => {
  const start = weekStart(date);
  return { start, end: addDaysIso(start, 6) };
};

/** Everything the weekly review shows for the week starting on Monday `start`. */
export function weeklyReview(data, start) {
  const end = addDaysIso(start, 6);
  const prevStart = addDaysIso(start, -7);
  const prevEnd = addDaysIso(start, -1);
  const week = (data.finance || []).filter((e) => inRange(e.date, start, end));
  const prev = (data.finance || []).filter((e) => inRange(e.date, prevStart, prevEnd));
  const t = totals(week);
  const p = totals(prev);
  const apps = data.career?.applications || [];
  const habits = data.habits || [];
  const habitDays = habits.reduce((s, hb) => s + (hb.days || []).filter((d) => inRange(d, start, end)).length, 0);
  const subs = (data.channels || []).reduce(
    (acc, c) => {
      const a = subscribersAt(c.snapshots, prevEnd);
      const b = subscribersAt(c.snapshots, end);
      if (b != null) acc.end += b;
      if (a != null && b != null) acc.change += b - a;
      return acc;
    },
    { end: 0, change: 0 },
  );
  return {
    start,
    end,
    money: { income: t.income, expense: t.expense, prevIncome: p.income, prevExpense: p.expense, top: byCategory(week, 'expense').slice(0, 3) },
    budgets: budgetStatus(inMonth(data.finance || [], end.slice(0, 7)), data.budgets || {}),
    career: {
      sent: apps.filter((a) => inRange(a.sentAt, start, end)).length,
      replies: apps.filter((a) => ['interview', 'offer', 'rejected'].includes(a.status) && inRange(a.statusAt, start, end)).length,
      interviews: apps.filter((a) => a.status === 'interview' && inRange(a.statusAt, start, end)).length,
    },
    habits: { share: habits.length ? habitDays / (habits.length * 7) : null, done: habitDays, possible: habits.length * 7 },
    tasks: (data.tasks || []).filter((x) => x.done && inRange(x.doneAt, start, end)).length,
    subscribers: (data.channels || []).length ? subs : null,
  };
}

/** Keeps the newest 52 saved weeks, one per Monday. */
export function upsertReview(list, entry) {
  const rest = (list || []).filter((x) => x.week !== entry.week);
  return [...rest, entry].sort((a, b) => a.week.localeCompare(b.week)).slice(-52);
}
