/**
 * The player's own lifetime Bluff stats on the lobby's Bluff row: average hand strength and the
 * share of opponents they outlast (server/bluffStats.js, delivered in /api/me's card.bluffStats).
 * Called from shared/account.js's refreshCard - on startup and every time the lobby comes back -
 * so the numbers follow each finished match. The account page's "How it works" tab explains them.
 *
 * The stats sit in their own span inside #choose-bluff-btn: Afterglow shows it as a line under the
 * player count, the Night Arcade skin pins it to the right of the row (like the "?" button), since
 * that skin's tile is a two-column grid that public/js/shared/fitTileNames.js measures.
 */

// "🍀 Hand 0.42": the word sits in its own span so narrow phones can drop it (theme-arcade.css).
import { ICON } from './icons.js';

function line(icon, label, value) {
  const el = document.createElement('span');
  const word = document.createElement('span');
  word.className = 'game-tile-stats-label';
  word.textContent = `${label} `;
  el.append(`${icon} `, word, value);
  return el;
}

export function renderBluffTileStats(stats) {
  const tile = document.getElementById('choose-bluff-btn');
  if (!tile) return;
  let box = tile.querySelector('.game-tile-stats');
  const luck = stats && stats.luck;
  const ranking = stats && stats.ranking;
  if (!luck && !ranking) {
    if (box) box.remove();
    tile.classList.remove('has-tile-stats');
    return;
  }
  if (!box) {
    box = document.createElement('span');
    box.className = 'game-tile-stats';
    tile.appendChild(box);
  }
  box.replaceChildren();
  const said = [];
  if (luck) {
    box.appendChild(line(ICON.clover, 'Hand', luck.avg.toFixed(2)));
    said.push(`your average hand strength is ${luck.avg.toFixed(2)}`);
  }
  if (ranking) {
    const pct = Math.round(ranking.share * 100);
    box.appendChild(line(ICON.medal, 'Beat', `${pct}%`));
    said.push(`you outlast ${pct}% of the players you sit with`);
  }
  box.title = `Your Bluff stats: ${said.join(', and ')}.`;
  tile.classList.add('has-tile-stats');
}
