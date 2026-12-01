/**
 * The lobby's Game History panel (replaces the old scoreboard dropdown). Two tabs:
 *   - "This lobby": the last few games finished in this room, pushed from the server in each
 *     lobbyUpdate / join payload as `roomHistory` (see server/lobby.js recordRoomGame). Shows
 *     the game and who won.
 *   - "My games": the last few games this device/account played, fetched lazily from GET
 *     /api/me (`recentGames`, see server/accounts.js). Shows your own result. Needs the
 *     database (DATABASE_URL); without it the tab shows a friendly "not available" line.
 *
 * main.js feeds the lobby tab via setLobbyHistory() and wires the tabs via initHistory().
 */

import { GAME_LABELS } from './cardRender.js';

const lobbyList = document.getElementById('history-lobby-list');
const accountList = document.getElementById('history-account-list');
const tabLobby = document.getElementById('history-tab-lobby');
const tabAccount = document.getElementById('history-tab-account');

let getClientId = () => '';

function timeAgo(ts) {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 45) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

const gameLabel = (type) => GAME_LABELS[type] || type;

function row(label, detail, ts) {
  const li = document.createElement('li');
  li.className = 'history-row';
  const g = document.createElement('span');
  g.className = 'history-game';
  g.textContent = label;
  const d = document.createElement('span');
  d.className = 'history-detail';
  d.textContent = detail;
  const t = document.createElement('span');
  t.className = 'history-time muted';
  t.textContent = timeAgo(ts);
  li.append(g, d, t);
  return li;
}

function emptyRow(list, text) {
  list.innerHTML = '';
  const li = document.createElement('li');
  li.className = 'history-empty muted';
  li.textContent = text;
  list.appendChild(li);
}

function winnersText(winners) {
  if (!winners || !winners.length) return '—';
  const shown = winners.slice(0, 2).join(', ');
  const extra = winners.length - 2;
  return `won by ${shown}${extra > 0 ? ` +${extra}` : ''}`;
}

/** Render the "This lobby" tab from the room's history (newest first). */
export function setLobbyHistory(records) {
  if (!lobbyList) return;
  if (!records || !records.length) {
    emptyRow(lobbyList, 'No games yet — play one!');
    return;
  }
  lobbyList.innerHTML = '';
  for (const r of records) {
    lobbyList.appendChild(row(gameLabel(r.gameType), winnersText(r.winners), r.endedAt));
  }
}

function myResult(r) {
  if (r.won) return 'You won';
  if (r.place && r.field) return `${ordinal(r.place)} of ${r.field}`;
  return '';
}

async function loadAccountHistory() {
  if (!accountList) return;
  if (!accountList.children.length) emptyRow(accountList, 'Loading…');
  let data;
  try {
    const res = await fetch(`/api/me?clientId=${encodeURIComponent(getClientId())}`);
    data = await res.json();
  } catch {
    emptyRow(accountList, 'Could not load your games');
    return;
  }
  // recentGames is only present when the server has a database; otherwise history is off.
  if (!data || !Array.isArray(data.recentGames)) {
    emptyRow(accountList, 'Game history is not available here');
    return;
  }
  if (!data.recentGames.length) {
    emptyRow(accountList, 'No games yet — play one!');
    return;
  }
  accountList.innerHTML = '';
  for (const r of data.recentGames) {
    const pts = r.points ? ` · ${r.points > 0 ? '+' : ''}${r.points}` : '';
    const detail = `${myResult(r)}${pts}`.trim() || '—';
    accountList.appendChild(row(gameLabel(r.gameType), detail, new Date(r.endedAt).getTime()));
  }
}

function showTab(which) {
  const lobby = which === 'lobby';
  if (tabLobby) tabLobby.classList.toggle('history-tab-active', lobby);
  if (tabAccount) tabAccount.classList.toggle('history-tab-active', !lobby);
  if (lobbyList) lobbyList.classList.toggle('hidden', !lobby);
  if (accountList) accountList.classList.toggle('hidden', lobby);
  // Fetch fresh each time the account tab is opened (a single lightweight request).
  if (!lobby) loadAccountHistory();
}

export function initHistory({ getClientId: fn } = {}) {
  if (typeof fn === 'function') getClientId = fn;
  if (tabLobby) tabLobby.addEventListener('click', () => showTab('lobby'));
  if (tabAccount) tabAccount.addEventListener('click', () => showTab('account'));
}
