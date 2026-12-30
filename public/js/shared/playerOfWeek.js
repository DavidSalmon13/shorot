/**
 * The lobby's weekly top three (#potw): one table for last week and one for this week, from
 * GET /api/player-of-week (server/playerOfWeek.js). Stays hidden while nobody has qualified in
 * either week, or when the server has no database.
 */
import { ICON } from './icons.js';

const box = document.getElementById('potw');
const MEDALS = [ICON.gold, ICON.silver, ICON.bronze];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function weekTable(title, players, emptyText) {
  const card = el('div', 'potw-week');
  card.append(el('h2', 'potw-title', title));
  if (!players.length) {
    card.append(el('p', 'potw-empty', emptyText));
    return card;
  }
  const table = el('table', 'potw-table');
  const body = el('tbody');
  players.forEach((p, i) => {
    const row = el('tr');
    const wins = p.wins === 1 ? '1 win' : `${p.wins} wins`;
    row.title = `${p.name}: ${p.score} points, ${wins} in ${p.games === 1 ? '1 game' : `${p.games} games`}`;
    row.append(el('td', 'potw-rank', MEDALS[i]), el('td', 'potw-name', p.name), el('td', 'potw-score', p.score));
    body.append(row);
  });
  table.append(body);
  card.append(table);
  return card;
}

function render({ lastWeek = [], thisWeek = [] }) {
  box.replaceChildren(
    weekTable('Last week', lastWeek, 'No games to rank'),
    weekTable('This week', thisWeek, 'Win a game to get in')
  );
  box.classList.toggle('hidden', !lastWeek.length && !thisWeek.length);
}

/** Re-reads the standings; called at startup and whenever the lobby comes back. */
export async function refreshPlayerOfWeek() {
  if (!box) return;
  try {
    const res = await fetch('/api/player-of-week');
    if (res.ok) render(await res.json());
  } catch (err) {
    // Offline or server restarting - keep what's showing.
  }
}

export function initPlayerOfWeek() {
  refreshPlayerOfWeek();
}
