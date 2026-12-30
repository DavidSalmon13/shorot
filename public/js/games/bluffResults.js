/**
 * Bluff's game-over results: a podium for the top three, this match's highlights, and a table of
 * every player's stats. Everything comes from the bluffState gameover payload: `ranking`, `seats`,
 * `handLuck` and `callStats` (server/games/bluff.js; no callStats = no bluff calls recorded).
 */
import { iconForName } from '../shared/playerIcon.js';
import { ICON } from '../shared/icons.js';

let shownKey = null; // what's on screen, so a repeated push doesn't replay the podium

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/** The rows sharing the highest `value`, or null when nobody is above zero. */
function leaders(rows, value) {
  const best = Math.max(0, ...rows.map(value));
  if (!best) return null;
  return { best, names: rows.filter((r) => value(r) === best).map((r) => r.name) };
}

const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** [{ title, who, detail }] for the stats somebody stood out in. */
export function matchHighlights({ handLuck = [], callStats = [] }) {
  const out = [];
  const add = (title, top, detail) => {
    if (!top) return;
    const { names } = top;
    out.push({ title, who: names.length > 2 ? `${names.length} players tied` : names.join(' & '), detail: detail(top) });
  };
  add(`${ICON.clover} Best cards`, leaders(handLuck, (r) => r.avg), (t) => `${t.best.toFixed(2)} average hand`);
  add(`${ICON.biceps} Best single hand`, leaders(handLuck, (r) => r.bestHandScore || 0), (t) =>
    handLuck.find((r) => r.name === t.names[0]).bestHand);
  add(`${ICON.megaphone} Called on the most`, leaders(callStats, (r) => r.timesCalled), (t) => times(t.best));
  add(`${ICON.masks} Caught bluffing the most`, leaders(callStats, (r) => r.caught), (t) => times(t.best));
  add(`${ICON.target} Best bluff catcher`, leaders(callStats, (r) => r.correct), (t) =>
    t.best === 1 ? '1 right call' : `${t.best} right calls`);
  return out;
}

function podium(ranking, seats) {
  const box = el('div', 'bf-podium');
  // Second on the left, the winner in the middle, third on the right.
  [2, 1, 3].forEach((place) => {
    const row = ranking[place - 1];
    if (!row) return;
    const seat = seats.find((s) => s.name === row.name);
    const face = el('div', 'bf-podium-face');
    if (seat && seat.sticker) {
      const img = el('img');
      img.src = `images/stickers/${seat.sticker}`;
      img.alt = '';
      face.append(img);
    } else {
      face.textContent = iconForName(row.name);
    }
    const block = el('div', 'bf-podium-block');
    block.append(el('span', 'bf-podium-rank', place), el('span', 'bf-podium-points', `${row.points} pts`));
    const column = el('div', `bf-podium-place bf-podium-${place}`);
    column.append(face, el('div', 'bf-podium-name', row.name), block);
    box.append(column);
  });
  return box;
}

function statsTable({ ranking, handLuck = [], callStats = [] }) {
  const box = el('div', 'bf-match-stats');
  const table = el('table');
  const head = el('tr');
  ['Player', 'Avg hand', 'Calls right', 'Called on', 'Caught'].forEach((t) => head.append(el('th', '', t)));
  const body = el('tbody');
  ranking.forEach(({ name }, i) => {
    const hand = handLuck.find((r) => r.name === name);
    const calls = callStats.find((r) => r.name === name);
    const tr = el('tr');
    [
      `${i + 1}. ${name}`,
      hand ? hand.avg.toFixed(2) : '–',
      calls && calls.calls ? `${calls.correct}/${calls.calls}` : '–',
      calls ? calls.timesCalled : '–',
      calls ? calls.caught : '–',
    ].forEach((text) => tr.append(el('td', '', text)));
    body.append(tr);
  });
  const thead = el('thead');
  thead.append(head);
  table.append(thead, body);
  box.append(el('h2', 'scoreboard-heading', 'This game'), table);
  return box;
}

/** Fills `box` from the gameover payload; the podium starts rising after `delay` ms. */
export function renderBluffResults(box, data, delay = 0) {
  const { ranking = [], seats = [] } = data;
  const key = JSON.stringify([ranking, data.handLuck, data.callStats, seats.map((s) => s.sticker)]);
  if (key === shownKey) return;
  shownKey = key;

  const stand = podium(ranking, seats);
  stand.style.setProperty('--podium-delay', `${Math.round(delay)}ms`);
  const highlights = el('div', 'bf-highlights');
  matchHighlights(data).forEach(({ title, who, detail }) => {
    const card = el('div', 'bf-highlight');
    card.append(el('div', 'bf-highlight-title', title), el('div', 'bf-highlight-who', who), el('div', 'bf-highlight-detail', detail));
    highlights.append(card);
  });
  box.replaceChildren(stand, highlights, statsTable(data));
}

export function clearBluffResults(box) {
  shownKey = null;
  box.replaceChildren();
}
