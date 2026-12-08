import { h, toast } from '../ui.js';
import { XP } from '../xp.js';
import { dayValue, daySuccess, weekStatus, streaks, describeGoal } from '../goals.js';
import { setGoalValue } from '../store.js';
import { todayKey, DAY_SHORT } from '../dates.js';

/** One goal with its control for `date`, weekly dots and streak. Calls onChange() after a write. */
export function goalRow(goal, date, ctx, onChange) {
  const value = dayValue(goal, date, ctx);
  const ok = daySuccess(goal, value);
  const week = weekStatus(goal, date, ctx);
  const st = streaks(goal, ctx);
  const auto = goal.auto === 'workout' && ctx.workoutDates.has(date);

  const write = async (v) => {
    await setGoalValue(goal.id, date, v);
    if (navigator.vibrate) navigator.vibrate(12);
    const nowOk = daySuccess(goal, v);
    const earns = !(goal.type === 'limit' && (goal.target === null || goal.target === undefined || goal.target === ''));
    if (earns && nowOk && !ok) {
      const weekly = week.done + 1 === week.target;
      toast(weekly ? `+${XP.goalDay + XP.weekTarget} XP · weekly target hit! 🔥` : `+${XP.goalDay} XP`, 'good');
    }
    onChange();
  };

  let control;
  if (goal.type === 'check') {
    control = h('button', {
      class: `check big ${ok ? 'on' : ''}`, disabled: auto, 'aria-label': `Mark ${goal.name} done`,
      title: auto ? 'Done automatically: workout logged' : '',
      onclick: () => write(ok ? null : 1),
    }, '✓');
  } else {
    const n = value === null ? null : Number(value);
    control = h('div', { class: 'stepper' },
      h('button', { class: 'step', 'aria-label': 'Less', onclick: () => write(n === null || n <= 0 ? (n === 0 ? null : 0) : n - 1) }, '−'),
      h('button', {
        class: `step-val ${ok ? 'ok' : (n !== null ? 'bad' : '')}`,
        'aria-label': 'Set value',
        onclick: async () => {
          const raw = prompt(`${goal.name}: enter a number (blank to clear)`, n ?? '');
          if (raw === null) return;
          write(raw.trim() === '' ? null : Number(raw));
        },
      }, n === null ? '–' : String(n)),
      h('button', { class: 'step', 'aria-label': 'More', onclick: () => write((n ?? 0) + 1) }, '+'));
  }

  const today = todayKey();
  return h('div', { class: `goal ${ok ? 'is-ok' : ''}` },
    h('div', { class: 'goal-icon' }, goal.icon || '•'),
    h('div', { class: 'goal-body' },
      h('div', { class: 'goal-name' }, goal.name),
      h('div', { class: 'muted small' }, describeGoal(goal)),
      h('div', { class: 'week-dots' },
        week.days.map((d, i) => h('span', {
          class: `dot ${d.ok ? 'ok' : ''} ${d.date === date ? 'sel' : ''} ${d.date > today ? 'future' : ''}`,
          title: DAY_SHORT[i],
        }, DAY_SHORT[i][0])),
        h('span', { class: `week-count ${week.met ? 'met' : ''}` }, `${week.done}/${week.target}`),
        st.current > 0 ? h('span', { class: 'streak', title: `Best: ${st.best} weeks` }, `🔥 ${st.current}w`) : null)),
    control);
}
