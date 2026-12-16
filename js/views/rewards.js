import * as db from '../db.js';
import { h, mount, header, modal, toast, confirmBox, numberInput } from '../ui.js';
import { xpState } from '../store.js';
import { XP, MICRO_XP_PER_DAY } from '../xp.js';
import { todayKey, pretty } from '../dates.js';

export function levelBar(state, { compact = false } = {}) {
  const { level } = state;
  const pct = Math.round((level.into / level.need) * 100);
  return h('a', { class: `level-card ${compact ? 'compact' : ''}`, href: '#/rewards' },
    h('div', { class: 'level-badge' }, h('span', { class: 'level-num' }, level.level), h('span', { class: 'level-lbl' }, 'LVL')),
    h('div', { class: 'level-body' },
      h('div', { class: 'row between' },
        h('b', {}, level.title),
        h('span', { class: 'row tight' },
          state.badges ? h('span', { class: 'points-pill badge-pill' }, `🏅 ${state.badges.reduce((a, f) => a + f.earned, 0)}`) : null,
          h('span', { class: 'points-pill' }, `🪙 ${state.points.toLocaleString()}`))),
      h('div', { class: 'xp-track' }, h('div', { class: 'xp-fill', style: { width: `${pct}%` } })),
      h('div', { class: 'muted small' }, `${level.into} / ${level.need} XP to level ${level.level + 1}${state.thisWeek ? ` · +${state.thisWeek} this week` : ''}`)));
}

export async function renderRewards(root) {
  const state = await xpState();
  const rewards = (await db.all('rewards')).filter((r) => !r.archived).sort((a, b) => a.cost - b.cost);
  const purchases = (await db.all('purchases')).sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
  const recent = state.events.slice(-25).reverse();

  const buy = async (r) => {
    if (state.points < r.cost) { toast(`Need ${r.cost - state.points} more points`, 'bad'); return; }
    if (!(await confirmBox(`Spend ${r.cost} points on "${r.name}"?`, 'Claim it'))) return;
    await db.put('purchases', { rewardId: r.id, name: r.name, icon: r.icon, cost: r.cost, date: todayKey() });
    await modal((close) => [
      h('div', { class: 'celebrate' }, r.icon || '🎁'),
      h('h2', { class: 'center' }, 'Reward earned!'),
      h('p', { class: 'center' }, `Enjoy your ${r.name}. You worked for it.`),
      h('button', { class: 'btn primary wide', onclick: () => close() }, 'Heck yeah'),
    ]);
    renderRewards(root);
  };

  mount(root,
    header('Rewards', { back: true }),
    h('main', { class: 'page' },
      levelBar(state),
      h('a', { class: 'card list-row sync-card', href: '#/badges' },
        h('span', {}, '🏅 Badge cabinet', h('div', { class: 'muted small' },
          `${state.badges.reduce((a, f) => a + f.earned, 0)} of ${state.badges.reduce((a, f) => a + f.tiers.length, 0)} earned · free achievements`)),
        h('span', { class: 'muted' }, '›')),
      h('div', { class: 'grid2' },
        h('div', { class: 'card stat' }, h('div', { class: 'muted small' }, 'Total XP'), h('div', { class: 'stat-num' }, state.total.toLocaleString())),
        h('div', { class: 'card stat' }, h('div', { class: 'muted small' }, 'Points to spend'), h('div', { class: 'stat-num' }, `🪙 ${state.points.toLocaleString()}`))),

      h('section', { class: 'card' },
        h('div', { class: 'row between' }, h('h3', {}, 'Shop'),
          h('button', { class: 'btn ghost small', onclick: async () => { if (await editReward(null)) renderRewards(root); } }, '+ Reward')),
        rewards.length ? rewards.map((r) => {
          const can = state.points >= r.cost;
          const pct = Math.min(100, Math.round((Math.max(0, state.points) / r.cost) * 100));
          return h('div', { class: 'reward' },
            h('div', { class: 'goal-icon' }, r.icon || '🎁'),
            h('button', { class: 'link grow left reward-body', onclick: async () => { if (await editReward(r)) renderRewards(root); } },
              h('div', { class: 'goal-name' }, r.name),
              h('div', { class: 'xp-track thin' }, h('div', { class: `xp-fill ${can ? 'ready' : ''}`, style: { width: `${pct}%` } })),
              h('div', { class: 'muted small' }, can ? 'Ready to claim!' : `${r.cost - state.points} points to go`)),
            h('button', { class: `btn small ${can ? 'primary' : 'ghost'}`, onclick: () => buy(r) }, `🪙 ${r.cost}`));
        }) : h('p', { class: 'muted' }, 'Add rewards you actually want: a cheat meal, new gear, a game. Price them so they take real effort.')),

      h('section', { class: 'card' },
        h('h3', {}, 'How to earn'),
        h('div', { class: 'earn-grid small' },
          h('span', {}, 'Goal hit for a day'), h('b', {}, `+${XP.goalDay}`),
          h('span', {}, 'Weekly target met'), h('b', {}, `+${XP.weekTarget}`),
          h('span', {}, 'Lifting workout'), h('b', {}, `+${XP.workout}`),
          h('span', {}, 'Cardio (once a day)'), h('b', {}, `+${XP.cardio}`),
          h('span', {}, `Bodyweight workout (first ${MICRO_XP_PER_DAY} a day)`), h('b', {}, `+${XP.micro}`),
          h('span', {}, 'New top weight'), h('b', {}, `+${XP.pr}`),
          h('span', {}, 'Long-term goal milestone'), h('b', {}, `+${XP.milestone}`),
          h('span', {}, 'Long-term goal reached'), h('b', {}, `+${XP.bigGoal}`)),
        h('p', { class: 'muted small' }, 'Every XP is also a point to spend. Both count from your start date (see Settings).')),

      recent.length ? h('section', { class: 'card' },
        h('h3', {}, 'Recent XP'),
        recent.map((e) => h('div', { class: 'list-row static' },
          h('span', {}, e.label, h('div', { class: 'muted small' }, pretty(e.date))),
          h('b', { class: 'up' }, `+${e.xp}`)))) : null,

      purchases.length ? h('section', { class: 'card' },
        h('h3', {}, 'Claimed'),
        purchases.slice(0, 30).map((p) => h('div', { class: 'list-row static' },
          h('span', {}, `${p.icon || '🎁'} ${p.name}`, h('div', { class: 'muted small' }, pretty(p.date))),
          h('span', { class: 'row tight' },
            h('span', { class: 'muted' }, `−${p.cost}`),
            h('button', {
              class: 'icon-btn small', 'aria-label': 'Undo', title: 'Undo (refund points)',
              onclick: async () => { if (await confirmBox(`Undo "${p.name}" and get ${p.cost} points back?`, 'Undo')) { await db.remove('purchases', p.id); renderRewards(root); } },
            }, '↶'))))) : null));
}

async function editReward(reward) {
  const r = reward ? { ...reward } : { name: '', icon: '🎁', cost: 500 };
  return modal((close) => {
    const name = h('input', { value: r.name, placeholder: 'e.g. Cheat meal' });
    const icon = h('input', { value: r.icon || '', maxlength: 4, class: 'icon-input' });
    const cost = numberInput(r.cost, (v) => { r.cost = v; });
    return [
      h('h3', {}, reward ? 'Edit reward' : 'New reward'),
      h('div', { class: 'row' }, h('label', { class: 'field' }, 'Icon', icon), h('label', { class: 'field grow' }, 'Reward', name)),
      h('label', { class: 'field' }, 'Price (points)', cost),
      h('p', { class: 'muted small' }, 'Rough guide: a solid week (4 workouts + goals hit) is about 300–500 points.'),
      h('div', { class: 'row between' },
        reward ? h('button', { class: 'btn ghost danger-text', onclick: async () => { await db.put('rewards', { ...r, archived: true }); close(true); } }, 'Remove') : h('span'),
        h('span', { class: 'row tight' },
          h('button', { class: 'btn ghost', onclick: () => close(false) }, 'Cancel'),
          h('button', {
            class: 'btn primary',
            onclick: async () => {
              r.name = name.value.trim(); r.icon = icon.value.trim();
              if (!r.name) { toast('Name the reward', 'bad'); return; }
              if (!(r.cost > 0)) { toast('Set a price', 'bad'); return; }
              await db.put('rewards', r);
              close(true);
            },
          }, 'Save'))),
    ];
  });
}
