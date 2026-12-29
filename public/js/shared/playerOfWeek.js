/**
 * The lobby's "Player of the week" card (#potw): last week's winner and this week's front-runners,
 * from GET /api/player-of-week (server/playerOfWeek.js). Stays hidden while nobody has qualified,
 * or when the server has no database. The avatar carries no data-player on purpose: that marks
 * where Store gags land, and the winner may not even be in the room.
 */
import { emojiForName } from './playerEmoji.js';

const box = document.getElementById('potw');

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function winnerRow(p) {
  const row = el('div', 'potw-winner');
  let avatar;
  if (p.sticker) {
    avatar = el('img', 'potw-avatar');
    avatar.src = `images/stickers/${p.sticker}`;
    avatar.alt = '';
  } else {
    avatar = el('span', 'potw-avatar', emojiForName(p.name));
  }
  const info = el('div', 'potw-info');
  const wins = p.wins === 1 ? '1 win' : `${p.wins} wins`;
  info.append(
    el('span', 'potw-heading', '⭐ Player of the week'),
    el('span', 'potw-name', p.name),
    el('span', 'potw-detail', `+${p.score} points · ${wins} in ${p.games} games`)
  );
  row.append(avatar, info);
  return row;
}

function render({ winner, leaders }) {
  box.replaceChildren();
  if (winner) box.append(winnerRow(winner));
  if (leaders.length) {
    box.append(el('p', 'potw-race-title', winner ? 'This week so far' : '⭐ Player of the week: the race so far'));
    const list = el('ol', 'potw-race');
    leaders.forEach((p, i) => {
      const li = el('li');
      li.append(el('span', '', `${i + 1}. ${p.name}`), el('span', '', `+${p.score}`));
      list.append(li);
    });
    box.append(list);
  }
  box.classList.toggle('hidden', !winner && !leaders.length);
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
