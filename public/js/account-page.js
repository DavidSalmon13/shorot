/**
 * Standalone account page (public/account.html) - opened in the same window from the
 * lobby's 👤 button (so an installed app keeps its sign-in), no socket/room involved. Shows match history, badges, rivals and, for
 * signed-in players, the FIFA Ultimate Team-style rating card. See
 * docs/specs/account-page-specs.md for the full design; server side is server/accounts.js
 * (+ server/ratings.js for the card's stats).
 *
 * Identity: the device's clientId from localStorage (same value main.js uses, read
 * directly since it's the same origin) plus the shorot_session cookie (shared
 * cross-tab) for sign-in state.
 */

import { confirmDialog } from './shared/confirmDialog.js';
import { GAME_LABELS, renderBadges, renderRivals } from './shared/cardRender.js';
import { applyCosmetics, TITLE_LABELS } from './shared/cosmetics.js';
import { previewCosmeticEffect } from './shared/cosmeticEffects.js';

const STATS = ['SPD', 'COM', 'STR', 'TAC', 'NRV', 'DEC'];

const guestEl = document.getElementById('acct-guest');
const googleBtnEl = document.getElementById('acct-google-btn');
const nameEl = document.getElementById('acct-name');
const emailEl = document.getElementById('acct-email');
const walletEl = document.getElementById('acct-wallet');
const ratingCardEl = document.getElementById('acct-rating-card');
const ratingLockedEl = document.getElementById('acct-rating-locked');
const cardStickerEl = document.getElementById('acct-card-sticker');
const ovrEl = document.getElementById('acct-ovr');
const cardNameEl = document.getElementById('acct-card-name');
const stickerSwitcherEl = document.getElementById('acct-sticker-switcher');
const stickerGridEl = document.getElementById('acct-sticker-grid');
const stickerErrorEl = document.getElementById('acct-sticker-error');
const summaryEl = document.getElementById('acct-summary');
const spankBoxEl = document.getElementById('acct-spank-video');
const spankToggleEl = document.getElementById('acct-spank-toggle');
const spankNoteEl = document.getElementById('acct-spank-note');
const spankErrorEl = document.getElementById('acct-spank-error');
const historyBodyEl = document.getElementById('acct-history-body');
const bluffHeadingEl = document.getElementById('acct-bluff-heading');
const bluffStatsEl = document.getElementById('acct-bluff-stats');
const badgesHeadingEl = document.getElementById('acct-badges-heading');
const badgesGridEl = document.getElementById('acct-badges');
const badgeDetailEl = document.getElementById('acct-badge-detail');
const rivalsHeadingEl = document.getElementById('acct-rivals-heading');
const rivalsListEl = document.getElementById('acct-rivals');
const signOutBtn = document.getElementById('acct-signout-btn');
const adminBtn = document.getElementById('acct-admin-btn');
const deleteBtn = document.getElementById('acct-delete-btn');
const errorEl = document.getElementById('acct-error');
const tabsEl = document.getElementById('acct-tabs');
const tabProfileEl = document.getElementById('tab-profile');
const tabStoreEl = document.getElementById('tab-store');
const tabHowtoEl = document.getElementById('tab-howto');
const storeTabBtn = document.querySelector('#acct-tabs [data-tab="store"]');
const storeBalanceEl = document.getElementById('store-balance');
const storeGridEl = document.getElementById('store-grid');
const storeErrorEl = document.getElementById('store-error');
const storeTabsEl = document.getElementById('store-tabs');
const storeHintEl = document.getElementById('store-section-hint');

function getClientId() {
  return localStorage.getItem('imposterClientId') || '';
}

function showError(msg) {
  errorEl.textContent = msg || '';
  errorEl.classList.toggle('hidden', !msg);
}

let googleClientId = null;
let signInEnabled = false;
let lockedStickers = new Set();
let allStickers = [];
let myAccountSticker = null;
// Store (docs/specs/store-specs.md): { items, inventory, equipped, balance } or null.
let storeData = null;

// Store sections, one tab each. To add a section later, add an entry here with a `match`
// that picks its items from the catalog.
const STORE_SECTIONS = [
  {
    id: 'lifetime',
    label: '♾️ Lifetime',
    hint: 'Buy once, keep forever. Equip and switch them for free.',
    match: (item) => item.type === 'cosmetic',
  },
  {
    id: 'onetime',
    label: '🎯 One-time',
    hint: 'Each one plays once in a room. Stock up and use them during games.',
    match: (item) => item.type === 'consumable',
  },
];
let storeSection = STORE_SECTIONS[0].id;

async function loadGoogleScript() {
  if (window.google && window.google.accounts) return;
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Could not load Google sign-in'));
    document.head.appendChild(s);
  });
  window.google.accounts.id.initialize({ client_id: googleClientId, callback: onGoogleCredential });
}

async function renderGoogleButton() {
  try {
    await loadGoogleScript();
    if (googleBtnEl.childElementCount) return;
    window.google.accounts.id.renderButton(googleBtnEl, {
      theme: 'filled_black',
      size: 'large',
      shape: 'pill',
      text: 'continue_with',
    });
  } catch (err) {
    showError(err.message);
  }
}

async function onGoogleCredential({ credential }) {
  showError('');
  try {
    const res = await fetch('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential, clientId: getClientId() }),
    });
    const data = await res.json();
    if (!data.ok) return showError(data.error || 'Sign-in failed');
    render(data.user, data.card, data.balance);
  } catch (err) {
    showError('Sign-in failed, check your connection');
  }
}

function renderRatingCard(user, card) {
  const signedIn = !!user;
  ratingCardEl.classList.toggle('hidden', !signedIn);
  ratingLockedEl.classList.toggle('hidden', signedIn);
  stickerSwitcherEl.classList.toggle('hidden', !signedIn);
  if (!signedIn) return;

  const ratings = (card && card.ratings) || { ovr: 60, tier: 'bronze', stats: {} };
  // "Strong gold" (OVR 85+) is a brighter variant of the same gold tier, not a separate
  // one - see docs/specs/account-page-specs.md.
  const strongGold = ratings.tier === 'gold' && ratings.ovr >= 85;
  ratingCardEl.className = `rating-card rating-card-${ratings.tier}${strongGold ? ' rating-card-gold-strong' : ''}`;
  ovrEl.textContent = ratings.ovr;
  ovrEl.classList.toggle('rating-ovr-long', ratings.ovr >= 100);
  cardNameEl.textContent = user.name;
  myAccountSticker = user.sticker || null;
  cardStickerEl.src = myAccountSticker ? `images/stickers/${myAccountSticker}` : '';
  cardStickerEl.classList.toggle('hidden', !myAccountSticker);
  for (const stat of STATS) {
    document.getElementById(`acct-stat-${stat}`).textContent = ratings.stats[stat] ?? 60;
  }
  renderStickerGrid();
}

function renderStickerGrid() {
  stickerGridEl.innerHTML = '';
  for (const file of allStickers) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sticker-option';
    btn.classList.toggle('selected', file === myAccountSticker);
    const img = document.createElement('img');
    img.src = `images/stickers/${file}`;
    img.alt = '';
    btn.appendChild(img);
    if (lockedStickers.has(file)) {
      btn.classList.add('locked');
      const lock = document.createElement('span');
      lock.className = 'sticker-lock';
      lock.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
      btn.appendChild(lock);
    }
    btn.addEventListener('click', () => chooseSticker(file));
    stickerGridEl.appendChild(btn);
  }
}

async function chooseSticker(sticker) {
  stickerErrorEl.classList.add('hidden');
  const next = sticker === myAccountSticker ? null : sticker;
  try {
    const res = await fetch('/api/account/sticker', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sticker: next }),
    });
    const data = await res.json();
    if (!data.ok) {
      stickerErrorEl.textContent = data.error || 'Could not update your sticker';
      stickerErrorEl.classList.remove('hidden');
      return;
    }
    myAccountSticker = data.sticker;
    loadSpankVideo();
    cardStickerEl.src = myAccountSticker ? `images/stickers/${myAccountSticker}` : '';
    cardStickerEl.classList.toggle('hidden', !myAccountSticker);
    renderStickerGrid();
  } catch (err) {
    stickerErrorEl.textContent = 'Could not update your sticker, check your connection';
    stickerErrorEl.classList.remove('hidden');
  }
}

// --- AI spank video opt-in (server/spankConsent.js) -------------------------------------
// Only the person in the photo can turn it on: it applies to a sticker this account uploaded.

function renderSpankVideo(st) {
  spankBoxEl.classList.toggle('hidden', !st);
  if (!st) return;
  spankToggleEl.checked = !!st.optedIn;
  if (!st.ownSticker) {
    spankNoteEl.textContent = 'Only works with a photo of you that you uploaded yourself while signed in. '
      + 'Upload one in the lobby sticker picker and pick it as your sticker.';
  } else {
    spankNoteEl.textContent = st.optedIn
      ? 'On. Your clip is made the first time someone spanks you (a few minutes). Turning it off deletes it.'
      : 'Off. Turn it on only if your sticker is a photo of you.';
  }
}

async function loadSpankVideo() {
  try {
    const res = await fetch('/api/account/spank-video');
    const data = await res.json();
    renderSpankVideo(data.ok ? data : null);
  } catch {
    renderSpankVideo(null);
  }
}

spankToggleEl.addEventListener('change', async () => {
  const on = spankToggleEl.checked;
  if (on && !confirm('Turn on the AI spank video? Only do this if your sticker is a photo of you.')) {
    spankToggleEl.checked = false;
    return;
  }
  spankErrorEl.classList.add('hidden');
  try {
    const res = await fetch('/api/account/spank-video', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ on }),
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Could not update the setting');
    renderSpankVideo(data);
  } catch (err) {
    spankToggleEl.checked = !on;
    spankErrorEl.textContent = err.message || 'Could not update the setting';
    spankErrorEl.classList.remove('hidden');
  }
});

// --- Store tab --------------------------------------------------------------------------

function switchTab(tab) {
  tabsEl.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  tabProfileEl.classList.toggle('hidden', tab !== 'profile');
  tabStoreEl.classList.toggle('hidden', tab !== 'store');
  tabHowtoEl.classList.toggle('hidden', tab !== 'howto');
}

// The tab bar is always there (How it works is for everyone); only the Store button comes and
// goes, and leaving the store hidden while it's open drops back to the profile.
function setStoreAvailable(available) {
  storeTabBtn.classList.toggle('hidden', !available);
  if (!available && storeTabBtn.classList.contains('active')) switchTab('profile');
}

tabsEl.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));

// The lobby's Store button links to /account.html?tab=store (optionally &section=onetime).
const urlParams = new URLSearchParams(window.location.search);
const wantsStore = urlParams.get('tab') === 'store';
if (STORE_SECTIONS.some((s) => s.id === urlParams.get('section'))) storeSection = urlParams.get('section');

function renderStoreTabs() {
  storeTabsEl.innerHTML = '';
  for (const section of STORE_SECTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(section.id === storeSection));
    btn.className = section.id === storeSection ? 'active' : '';
    btn.textContent = section.label;
    btn.addEventListener('click', () => {
      if (storeSection === section.id) return;
      storeSection = section.id;
      storeError('');
      renderStore();
    });
    storeTabsEl.appendChild(btn);
  }
  const current = STORE_SECTIONS.find((s) => s.id === storeSection);
  storeHintEl.textContent = current ? current.hint : '';
}

function storeError(msg) {
  storeErrorEl.textContent = msg || '';
  storeErrorEl.classList.toggle('hidden', !msg);
}

// Fetches the catalog + this account's inventory/equipped/balance, reveals the tab bar,
// and renders. Guests or a store-off server just leave the tab bar hidden (profile only).
async function loadStore() {
  try {
    const res = await fetch('/api/store');
    const data = await res.json();
    if (!data.enabled || !data.signedIn) {
      storeData = null;
      setStoreAvailable(false);
      return;
    }
    storeData = data;
    setStoreAvailable(true);
    renderStore();
    if (wantsStore) switchTab('store');
    applyCardCosmetics();
  } catch (err) {
    setStoreAvailable(false);
  }
}

function inventoryCount(itemId) {
  const row = (storeData.inventory || []).find((r) => r.itemId === itemId);
  return row ? row.quantity : 0;
}

function variantLabel(slot, v) {
  if (slot === 'title') return TITLE_LABELS[v] || v;
  if (v.includes('.')) return 'Equip'; // single-look slots (podium / board skin / entrance)
  return v.charAt(0).toUpperCase() + v.slice(1);
}

function buyButton(item, label) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'store-buy-btn';
  btn.textContent = `${label || 'Buy'} · 🪙 ${item.price}`;
  btn.disabled = storeData.balance < item.price;
  btn.addEventListener('click', () => buyStoreItem(item.id));
  return btn;
}

function variantRow(item) {
  const wrap = document.createElement('div');
  wrap.className = 'store-variants';
  const equipped = storeData.equipped[item.slot];
  for (const v of item.variants) {
    const chip = document.createElement('button');
    chip.type = 'button';
    const on = equipped === v;
    chip.className = 'store-variant' + (on ? ' store-variant-on' : '');
    chip.textContent = v.includes('.') ? (on ? 'Equipped ✓' : 'Equip') : variantLabel(item.slot, v);
    // Tapping the equipped choice again un-equips it.
    chip.addEventListener('click', () => equipStoreItem(item.slot, on ? null : v));
    wrap.appendChild(chip);
  }
  return wrap;
}

// Grand Entrance / Winner's Podium are room-wide moments, so the Store lets anyone play
// them locally first - to see what they're buying, or to check their phone shows them.
const PREVIEWABLE = new Set(['entrance.grand', 'podium.confetti']);

function previewButton(item) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'store-variant store-preview-btn';
  btn.textContent = '▶ Preview';
  btn.addEventListener('click', () => {
    const me = (cardNameEl && cardNameEl.textContent.trim()) || 'You';
    if (item.id === 'entrance.grand') {
      previewCosmeticEffect({ kind: 'entrance', name: me, cosmetics: storeData.equipped || {} });
    } else {
      previewCosmeticEffect({ kind: 'podium', names: [me] });
    }
  });
  return btn;
}

function storeCard(item) {
  const owned = inventoryCount(item.id) > 0;
  const card = document.createElement('div');
  card.className = 'store-card' + (owned ? ' store-card-owned' : '');

  const icon = document.createElement('div');
  icon.className = 'store-card-icon';
  icon.textContent = item.icon;
  const name = document.createElement('div');
  name.className = 'store-card-name';
  name.textContent = item.name;
  const desc = document.createElement('div');
  desc.className = 'store-card-desc';
  desc.textContent = item.description;
  card.append(icon, name, desc);
  if (PREVIEWABLE.has(item.id)) card.append(previewButton(item));

  if (item.type === 'consumable') {
    const qty = document.createElement('div');
    qty.className = 'store-card-qty';
    const n = inventoryCount(item.id);
    qty.textContent = n ? `You have ${n}` : 'None yet';
    card.append(qty, buyButton(item, owned ? 'Buy more' : 'Buy'));
  } else if (!owned) {
    card.append(buyButton(item));
  } else {
    const tag = document.createElement('div');
    tag.className = 'store-owned-tag';
    tag.textContent = 'Owned';
    card.append(tag);
    if (item.slot) card.append(variantRow(item));
    if (item.id === 'stickerpack.premium') {
      const note = document.createElement('div');
      note.className = 'store-card-qty';
      note.textContent = 'Premium stickers unlocked';
      card.append(note);
    }
  }
  return card;
}

function renderStore() {
  if (!storeData) return;
  storeBalanceEl.textContent = `🪙 ${storeData.balance} token${storeData.balance === 1 ? '' : 's'}`;
  renderStoreTabs();
  const section = STORE_SECTIONS.find((s) => s.id === storeSection) || STORE_SECTIONS[0];
  // Swap the cards in one step and put the page back where it was: emptying the grid first
  // shortens the page, which can throw a player at the bottom of the list back up.
  const { scrollX, scrollY } = window;
  storeGridEl.replaceChildren(...storeData.items.filter(section.match).map(storeCard));
  window.scrollTo(scrollX, scrollY);
}

async function buyStoreItem(itemId) {
  storeError('');
  try {
    const res = await fetch('/api/store/buy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId }),
    });
    const data = await res.json();
    if (!data.ok) return storeError(data.error || 'Could not buy that');
    storeData.inventory = data.inventory;
    storeData.balance = data.balance;
    walletEl.textContent = `🪙 ${data.balance} token${data.balance === 1 ? '' : 's'}`;
    renderStore();
    // The Premium Sticker Pack frees every badge-locked sticker (server does the same) -
    // reflect it in the Profile tab's sticker grid right away.
    if (itemId === 'stickerpack.premium') {
      lockedStickers = new Set();
      renderStickerGrid();
    }
  } catch (err) {
    storeError('Could not buy that, check your connection');
  }
}

async function equipStoreItem(slot, value) {
  storeError('');
  try {
    const res = await fetch('/api/store/equip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot, value }),
    });
    const data = await res.json();
    if (!data.ok) return storeError(data.error || 'Could not equip that');
    storeData.equipped = data.equipped;
    renderStore();
    applyCardCosmetics();
  } catch (err) {
    storeError('Could not equip that, check your connection');
  }
}

// Live-previews the equipped cosmetics on the account's own rating card (frame on the
// sticker photo, color on the name, title chip after it). Clears only the cosmetic-* classes
// first (not the whole className, which carries rating-photo/rating-name and the `hidden`
// state renderRatingCard sets), so un-equipping reverts cleanly.
function clearCosmeticClasses(el) {
  [...el.classList].forEach((c) => c.startsWith('cosmetic-') && el.classList.remove(c));
}
function applyCardCosmetics() {
  clearCosmeticClasses(cardStickerEl);
  // A framed sticker photo is wrapped (see applyCosmetics) - clear the wrapper's frame too.
  const wrap = cardStickerEl.parentElement;
  if (wrap && wrap.classList.contains('cosmetic-avatar-wrap')) {
    [...wrap.classList].forEach((c) => c.startsWith('cosmetic-frame') && wrap.classList.remove(c));
  }
  clearCosmeticClasses(cardNameEl);
  const oldChip = cardNameEl.parentElement && cardNameEl.parentElement.querySelector('.cosmetic-title');
  if (oldChip) oldChip.remove();
  if (storeData && storeData.equipped) {
    applyCosmetics({ avatar: cardStickerEl, name: cardNameEl }, storeData.equipped);
  }
}

function renderHistoryTable(byGame) {
  historyBodyEl.innerHTML = '';
  const rows = Object.entries(byGame || {}).sort((a, b) => b[1].played - a[1].played);
  for (const [type, s] of rows) {
    const tr = document.createElement('tr');
    const label = document.createElement('td');
    label.textContent = GAME_LABELS[type] || type;
    const played = document.createElement('td');
    played.textContent = s.played;
    const won = document.createElement('td');
    won.textContent = s.won;
    const lost = document.createElement('td');
    lost.textContent = s.played - s.won;
    tr.append(label, played, won, lost);
    historyBodyEl.appendChild(tr);
  }
}

// Lifetime Bluff stats (server/bluffStats.js); the "How it works" tab explains each line.
const LUCK_VS_SKILL_LINES = {
  above: '🧠 You play above your cards',
  even: '⚖️ You play to your cards',
  below: '🎲 Your results are below your cards',
};

function renderBluffStats(stats) {
  const lines = [];
  // "1 match" / "3 matches" (only used with words ending in "match").
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 'es'}`;
  if (stats && stats.ranking) {
    const r = stats.ranking;
    lines.push({
      main: `🏅 You outlast ${Math.round(r.share * 100)}% of the players you sit with`,
      sub: `${r.beaten} of ${r.faced} opponents, over ${plural(r.matches, 'match')}`,
    });
  }
  if (stats && stats.luck) {
    const l = stats.luck;
    lines.push({
      main: `🍀 Hand strength: ${l.avg.toFixed(2)} on average`,
      sub: `${l.hands === 1 ? '1 hand' : `${l.hands} hands`}${l.bestHand ? ` · best: ${l.bestHand}` : ''}`,
    });
  }
  const calls = stats && stats.calls;
  if (calls && calls.made) {
    lines.push({
      main: `🎯 Your bluff calls are right ${Math.round(calls.accuracy * 100)}% of the time`,
      sub: `${calls.correct} right of ${calls.made} called`,
    });
  }
  if (calls && calls.called) {
    lines.push({
      main: `🎭 Caught bluffing ${Math.round(calls.caughtShare * 100)}% of the times you were called`,
      sub: `${calls.caught} caught of ${calls.called} times called`,
    });
  }
  const lvs = stats && stats.luckVsSkill;
  if (lvs && lvs.label) {
    const sign = lvs.diff > 0 ? '+' : '';
    lines.push({
      main: LUCK_VS_SKILL_LINES[lvs.label],
      sub: `Results ${lvs.results.toFixed(2)} vs cards ${lvs.cards.toFixed(2)} (${sign}${lvs.diff.toFixed(2)})`,
    });
  } else if (lvs) {
    const left = lvs.needed - lvs.matches;
    lines.push({ main: '⚖️ Luck vs skill', sub: `Play ${plural(left, 'more match')} to see it` });
  }

  bluffStatsEl.innerHTML = '';
  for (const line of lines) {
    const li = document.createElement('li');
    const main = document.createElement('span');
    main.className = 'bluff-stats-main';
    main.textContent = line.main;
    const sub = document.createElement('span');
    sub.className = 'bluff-stats-sub muted';
    sub.textContent = line.sub;
    li.append(main, sub);
    bluffStatsEl.appendChild(li);
  }
  bluffHeadingEl.classList.toggle('hidden', !lines.length);
  bluffStatsEl.classList.toggle('hidden', !lines.length);
}

function render(user, card, balance) {
  guestEl.classList.toggle('hidden', !!user || !signInEnabled);
  nameEl.classList.toggle('hidden', !user);
  signOutBtn.classList.toggle('hidden', !user);
  deleteBtn.classList.toggle('hidden', !user);
  if (user) nameEl.textContent = user.name;
  // Shows which Google account this is - the one ADMIN_EMAILS has to list.
  emailEl.classList.toggle('hidden', !(user && user.email));
  if (user && user.email) emailEl.textContent = `Signed in as ${user.email}`;
  else if (signInEnabled) renderGoogleButton();

  // null (not a number) means no wallet to show at all - no account, or BETTING_ENABLED
  // is off (see server/accounts.js's /api/me and /api/auth/google).
  walletEl.classList.toggle('hidden', balance == null);
  if (balance != null) walletEl.textContent = `🪙 ${balance} token${balance === 1 ? '' : 's'}`;

  renderRatingCard(user, card);
  refreshAdminBtn(!!user);

  const played = (card && card.gamesPlayed) || 0;
  if (!played) {
    summaryEl.textContent = user ? 'No games recorded yet - go play!' : 'Play a game to start your history.';
  } else {
    const wins = card.wins === 1 ? '1 win' : `${card.wins} wins`;
    const games = played === 1 ? '1 game' : `${played} games`;
    summaryEl.textContent = user
      ? `${games} · ${wins} · ${card.points} pts`
      : `On this device: ${games} · ${wins} · ${card.points} pts`;
  }

  renderHistoryTable((card && card.byGame) || {});
  renderBluffStats(card && card.bluffStats);
  renderBadges(badgesGridEl, badgesHeadingEl, badgeDetailEl, (card && card.badges) || []);
  renderRivals(rivalsListEl, rivalsHeadingEl, (card && card.rivals) || []);

  lockedStickers = new Set((card && card.lockedStickers) || []);

  if (user) loadSpankVideo();
  else renderSpankVideo(null);

  // Store tab: only for signed-in players, and only where the server has it enabled.
  if (user) {
    loadStore();
  } else {
    storeData = null;
    setStoreAvailable(false);
  }
}

// Only the account(s) in the server's ADMIN_EMAILS see this - the installed app has no
// address bar, so this is how the owner gets to /admin.
async function refreshAdminBtn(signedIn) {
  let admin = false;
  if (signedIn) {
    try {
      admin = !!(await (await fetch('/api/admin/me')).json()).admin;
    } catch (err) {
      // No admin button is the safe fallback.
    }
  }
  adminBtn.classList.toggle('hidden', !admin);
}

adminBtn.addEventListener('click', () => {
  window.location.href = '/admin';
});

// The installed app has no browser back button; the lobby's saved session rejoins the room.
document.getElementById('acct-back-btn').addEventListener('click', () => {
  window.location.href = '/';
});

signOutBtn.addEventListener('click', async () => {
  showError('');
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
    if (window.google) window.google.accounts.id.disableAutoSelect();
  } catch (err) {
    return showError('Sign-out failed, check your connection');
  }
  refresh();
});

deleteBtn.addEventListener('click', async () => {
  showError('');
  const ok = await confirmDialog(
    'Your account, all your game history and stats will be erased for good. This cannot be undone.',
    { title: 'Delete your account?', confirmLabel: 'Delete forever', danger: true }
  );
  if (!ok) return;
  try {
    const res = await fetch('/api/account', { method: 'DELETE' });
    const data = await res.json();
    if (!data.ok) return showError(data.error || 'Could not delete your account');
    if (window.google) window.google.accounts.id.disableAutoSelect();
  } catch (err) {
    return showError('Could not delete your account, check your connection');
  }
  refresh();
});

async function refresh() {
  try {
    const res = await fetch(`/api/me?clientId=${encodeURIComponent(getClientId())}`);
    const data = await res.json();
    if (data.ok === false) return showError(data.error);
    render(data.user, data.card, data.balance);
  } catch (err) {
    showError('Could not load your account, check your connection');
  }
}

async function init() {
  try {
    const stickersRes = await fetch('/api/stickers');
    allStickers = ((await stickersRes.json()).stickers) || [];
  } catch (err) {
    allStickers = [];
  }
  try {
    const res = await fetch('/api/auth/config');
    const config = await res.json();
    if (!config.history) {
      const screen = document.querySelector('.account-screen');
      const backBtn = document.getElementById('acct-back-btn');
      screen.innerHTML =
        '<h1 class="account-title">My Account</h1><p class="muted">Accounts aren\'t set up for this server.</p>';
      // Keep the way back to the lobby (same element, so its click handler survives).
      screen.prepend(backBtn);
      return;
    }
    signInEnabled = !!config.enabled;
    googleClientId = config.googleClientId;
    await refresh();
  } catch (err) {
    showError('Could not reach the server');
  }
}

init();
