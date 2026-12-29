/**
 * Screen routing helpers shared by lobby and every game module.
 */

const generatingTitle = document.getElementById('generating-title');
const generatingSubtitle = document.getElementById('generating-subtitle');
const bgControls = document.getElementById('bg-controls');
const reactionRow = document.getElementById('reaction-row');
const storeActionRow = document.getElementById('store-action-row');
const lobbyBar = document.getElementById('lobby-bar');

export const screens = {
  join: document.getElementById('join-screen'),
  restoring: document.getElementById('restoring-screen'),
  lobby: document.getElementById('lobby-screen'),
  voting: document.getElementById('voting-screen'),
  generating: document.getElementById('generating-screen'),
  game: document.getElementById('game-screen'),
  imposterReporting: document.getElementById('imposter-reporting-screen'),
  imposterAccusing: document.getElementById('imposter-accuse-screen'),
  imposterResults: document.getElementById('imposter-results-screen'),
  teamSelect: document.getElementById('team-select-screen'),
  codenames: document.getElementById('codenames-screen'),
  codenamesGameover: document.getElementById('codenames-gameover-screen'),
  tensSeconds: document.getElementById('ts-screen'),
  menifot: document.getElementById('mf-screen'),
  musicTimeline: document.getElementById('mt-screen'),
  allInOrFold: document.getElementById('aiof-screen'),
  mindMeld: document.getElementById('mm-screen'),
  bluff: document.getElementById('bf-screen'),
  warfrontTeam: document.getElementById('wf-team-screen'),
  warfront: document.getElementById('wf-screen'),
  warfrontOver: document.getElementById('wf-gameover-screen'),
};

export function showScreen(name) {
  // Null-safe: the service worker can briefly pair this module with a cached index.html
  // that predates a screen (e.g. #restoring-screen).
  Object.values(screens).forEach((el) => el && el.classList.add('hidden'));
  screens[name].classList.remove('hidden');
  const atEntry = name === 'join' || name === 'restoring';
  bgControls.classList.toggle('hidden', atEntry);
  if (lobbyBar) lobbyBar.classList.toggle('hidden', name !== 'lobby');
  if (reactionRow) reactionRow.classList.toggle('hidden', atEntry);
  // The store tray hides on entry screens too; when shown, it still collapses via :empty
  // (CSS) for guests / players with no charges.
  if (storeActionRow) {
    storeActionRow.classList.toggle('hidden', atEntry);
    dockStoreTray(name === 'lobby');
  }
}

// In the lobby the store tray sits at the top left of the lobby itself, above the player
// count (it scrolls with the page); on every other screen it floats in the bottom-right corner.
const storeTrayHome = storeActionRow && { parent: storeActionRow.parentNode, next: storeActionRow.nextSibling };
const lobbyTopRow = document.querySelector('#lobby-screen .lobby-top-row');

function dockStoreTray(inLobby) {
  if (!lobbyTopRow) return;
  const docked = storeActionRow.parentNode === lobbyTopRow.parentNode;
  if (inLobby && !docked) lobbyTopRow.parentNode.insertBefore(storeActionRow, lobbyTopRow);
  else if (!inLobby && docked) storeTrayHome.parent.insertBefore(storeActionRow, storeTrayHome.next);
  storeActionRow.classList.toggle('store-action-row-docked', inLobby);
}

export function showGenerating(game) {
  if (game === 'codenames' || game === 'imposterBoard') {
    generatingTitle.textContent = 'Building the board…';
    generatingSubtitle.textContent = 'Asking ChatGPT for 25 words.';
  } else if (game === 'musictimeline') {
    generatingTitle.textContent = 'Picking a song…';
    generatingSubtitle.textContent = 'Asking ChatGPT for a song.';
  } else if (game === 'warfront') {
    generatingTitle.textContent = 'Building the battlefield…';
    generatingSubtitle.textContent = 'Asking ChatGPT to draw a map.';
  } else if (game === 'mindmeld') {
    generatingTitle.textContent = 'Thinking of a question…';
    generatingSubtitle.textContent = 'Asking ChatGPT to come up with a question.';
  } else {
    generatingTitle.textContent = 'Picking a word…';
    generatingSubtitle.textContent = 'Asking ChatGPT to come up with a word and hint.';
  }
  showScreen('generating');
}

/**
 * Marks `picked` as the selected chip among `buttons` right away, before the server
 * confirms - otherwise the highlight lags a full network round trip behind the tap.
 * The next state update from the server re-applies the real selection either way.
 */
export function selectChip(buttons, picked) {
  buttons.forEach((btn) => btn.classList.toggle('selected', btn === picked));
}
