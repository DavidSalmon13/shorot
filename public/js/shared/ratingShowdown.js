/**
 * The end-of-game rating "showdown": animates the per-game rating line items in, ticks the number
 * from before → after, then (if the OVR crossed a ten) plays a rank-up/down flourish. Reused by
 * every game that opts into ratings; today only Bluff calls it. Pure DOM + fx.js, no network.
 */
import { sfx } from '../fx.js';
import { GAME_LABELS } from './cardRender.js';

const fmt = (n) => (Number.isInteger(n) ? `${n}` : n.toFixed(1));
const signed = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt(Math.abs(n))}`;

/** payload = the `gameShowdown` event body: { gameType, game:{before,after,delta,items}, ovr }. */
export function playRatingShowdown(mountEl, payload) {
  if (!mountEl || !payload || !payload.game) return;
  const { gameType, game, ovr } = payload;
  mountEl.innerHTML = '';
  mountEl.classList.remove('hidden');

  const title = document.createElement('div');
  title.className = 'rs-title';
  title.textContent = `${GAME_LABELS[gameType] || gameType} rating`;

  const num = document.createElement('div');
  num.className = 'rs-number';
  num.textContent = fmt(game.before);

  const list = document.createElement('ul');
  list.className = 'rs-items';
  game.items.forEach((it, i) => {
    const li = document.createElement('li');
    li.className = `rs-item ${it.points >= 0 ? 'rs-pos' : 'rs-neg'}`;
    li.style.animationDelay = `${i * 180}ms`;
    const label = document.createElement('span');
    label.textContent = it.label;
    const pts = document.createElement('span');
    pts.className = 'rs-pts';
    pts.textContent = signed(it.points);
    li.append(label, pts);
    list.appendChild(li);
  });

  mountEl.append(title, num, list);

  const startDelay = game.items.length * 180 + 250;
  setTimeout(() => {
    tickNumber(num, game.before, game.after, game.delta, () => {
      if (ovr && (ovr.rankUp || ovr.rankDown)) playRankFlourish(mountEl, ovr);
    });
  }, startDelay);
}

function tickNumber(el, from, to, delta, done) {
  const steps = Math.round(Math.abs(to - from) / 0.5);
  const finish = () => {
    el.textContent = fmt(to);
    el.classList.add(delta >= 0 ? 'rs-up' : 'rs-down');
    (delta >= 0 ? sfx.scoreUp : sfx.scoreDown)();
    done && done();
  };
  if (steps <= 0) return finish();
  const dir = to > from ? 0.5 : -0.5;
  let i = 0;
  const timer = setInterval(() => {
    i += 1;
    el.textContent = fmt(Math.round((from + dir * i) * 2) / 2);
    sfx.tick();
    if (i >= steps) {
      clearInterval(timer);
      finish();
    }
  }, 160);
}

function playRankFlourish(mountEl, ovr) {
  const up = ovr.rankUp;
  const el = document.createElement('div');
  el.className = `rank-flourish ${up ? 'rank-flourish-up' : 'rank-flourish-down'}`;
  el.innerHTML =
    `<div class="rank-flourish-label">${up ? 'RANK UP!' : 'RANK DOWN'}</div>` +
    `<div class="rank-flourish-ovr">${ovr.after}</div>`;
  mountEl.appendChild(el);
  if (up) sfx.fanfare();
  else sfx.lose();
}
