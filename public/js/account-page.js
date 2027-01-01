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
import { ICON } from './shared/icons.js';

const STATS = ['SPD', 'COM', 'STR', 'TAC', 'NRV', 'DEC'];

const guestEl = document.getElementById('acct-guest');
const googleBtnEl = document.getElementById('acct-google-btn');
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
const historyEl = document.getElementById('acct-history');
const historyBodyEl = document.getElementById('acct-history-body');
const bluffEl = document.getElementById('acct-bluff');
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
const storeGridEl = document.getElementById('store-grid');
const storeErrorEl = document.getElementById('store-error');
const storeTabsEl = document.getElementById('store-tabs');
const settingsEl = document.getElementById('acct-settings');
const titleEl = document.getElementById('acct-title');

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
    label: 'Wear',
    match: (item) => item.type === 'cosmetic',
  },
  {
    id: 'onetime',
    label: 'Use',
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
    showError('Check your connection');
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
  // The stickers are one sideways-scrolling strip: keep its place across re-renders, and
  // start with the current sticker in view.
  const firstTime = !stickerGridEl.childElementCount;
  const { scrollLeft } = stickerGridEl;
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
  const selected = stickerGridEl.querySelector('.selected');
  stickerGridEl.scrollLeft = firstTime && selected
    ? selected.offsetLeft - (stickerGridEl.clientWidth - selected.offsetWidth) / 2
    : scrollLeft;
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
    renderStore(); // the frame samples show this sticker
  } catch (err) {
    stickerErrorEl.textContent = 'Check your connection';
    stickerErrorEl.classList.remove('hidden');
  }
}

// --- AI spank video opt-in (server/spankConsent.js) -------------------------------------
// Only the person in the photo can turn it on: it applies to a sticker this account uploaded.

function renderSpankVideo(st) {
  spankBoxEl.classList.toggle('hidden', !st);
  if (!st) return;
  spankToggleEl.checked = !!st.optedIn;
  if (!st.ownSticker) spankNoteEl.textContent = 'Upload your own photo in the lobby first.';
  else spankNoteEl.textContent = st.optedIn ? 'Turn off to delete the clip.' : 'Use only a photo of you.';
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
  if (on) {
    spankToggleEl.checked = false; // stays off until confirmed
    const ok = await confirmDialog('Only if your sticker is a photo of you.', {
      title: 'Turn on AI spank clips?',
      confirmLabel: 'Turn on',
    });
    if (!ok) return;
    spankToggleEl.checked = true;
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
  tabsEl.querySelectorAll('button').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
    b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  });
  titleEl.textContent = { profile: 'Account', store: 'Shop', howto: 'Help' }[tab];
  tabProfileEl.classList.toggle('hidden', tab !== 'profile');
  tabStoreEl.classList.toggle('hidden', tab !== 'store');
  tabHowtoEl.classList.toggle('hidden', tab !== 'howto');
}

// The tab bar is always there (Help is for everyone); only the Store button comes and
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
}

// A toast, so it's seen wherever the page is scrolled to.
let storeErrorTimer = null;
function storeError(msg) {
  clearTimeout(storeErrorTimer);
  storeErrorEl.textContent = msg || '';
  storeErrorEl.classList.toggle('hidden', !msg);
  if (msg) storeErrorTimer = setTimeout(() => storeError(''), 3000);
}

function renderWallet(balance) {
  // null (not a number) means no wallet to show at all - no account, or BETTING_ENABLED
  // is off (see server/accounts.js's /api/me and /api/auth/google).
  walletEl.classList.toggle('hidden', balance == null);
  if (balance != null) walletEl.textContent = `${ICON.coin} ${balance.toLocaleString('en-US')}`;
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

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function shopButton(className, text, onClick) {
  const btn = el('button', className, text);
  btn.type = 'button';
  btn.addEventListener('click', onClick);
  return btn;
}

function buyButton(item) {
  const btn = shopButton('shop-buy', `${ICON.coin} ${item.price.toLocaleString('en-US')}`, () => buyStoreItem(item.id));
  btn.setAttribute('aria-label', `Buy ${item.name}, ${item.price} coins`);
  btn.disabled = storeData.balance < item.price;
  return btn;
}

// Packs with several looks show each one for real (your sticker in the frame, your name in
// the color), so nothing needs describing. Before you own the pack they're just samples.
function variantRow(item, owned) {
  const wrap = el('div', `shop-looks shop-looks-${item.slot}`);
  const equipped = storeData.equipped[item.slot];
  for (const v of item.variants) {
    const on = equipped === v;
    // Tapping the equipped choice again un-equips it.
    const btn = shopButton(`shop-look${on ? ' on' : ''}`, null, () => equipStoreItem(item.slot, on ? null : v));
    btn.setAttribute('aria-label', TITLE_LABELS[v] || v);
    btn.setAttribute('aria-pressed', String(on));
    btn.disabled = !owned;
    if (item.slot === 'frame') {
      const face = el('span', 'shop-face');
      if (myAccountSticker) {
        const img = el('img');
        img.src = `images/stickers/${myAccountSticker}`;
        img.alt = '';
        face.appendChild(img);
      }
      btn.appendChild(face);
      applyCosmetics({ avatar: face }, { frame: v });
    } else if (item.slot === 'nameColor') {
      const name = el('span', '', 'Aa');
      btn.appendChild(name);
      applyCosmetics({ name }, { nameColor: v });
    } else {
      btn.textContent = TITLE_LABELS[v] || v;
    }
    wrap.appendChild(btn);
  }
  return wrap;
}

// Grand Entrance / Winner's Podium are room-wide moments, so the Store lets anyone play
// them locally first - to see what they're buying, or to check their phone shows them.
const PREVIEWABLE = new Set(['entrance.grand', 'podium.confetti']);

function previewButton(item) {
  const btn = shopButton('shop-play', ICON.play, () => {
    const me = cardNameEl.textContent.trim() || 'You';
    if (item.id === 'entrance.grand') {
      previewCosmeticEffect({ kind: 'entrance', name: me, cosmetics: storeData.equipped || {} });
    } else {
      previewCosmeticEffect({ kind: 'podium', names: [me] });
    }
  });
  btn.setAttribute('aria-label', `Preview ${item.name}`);
  return btn;
}

/** A buy-once look: one row, with its variants underneath. */
function wearRow(item) {
  const owned = inventoryCount(item.id) > 0;
  const manyLooks = (item.variants || []).length > 1;
  const row = el('div', 'shop-row');
  const info = el('div', 'shop-info');
  info.append(el('div', 'shop-name', item.name), el('div', 'shop-desc', item.description));
  row.append(el('span', 'shop-icon', ICON[item.icon]), info);
  if (PREVIEWABLE.has(item.id)) row.append(previewButton(item));
  if (!owned) {
    row.append(buyButton(item));
  } else if (item.slot && !manyLooks) {
    const [v] = item.variants;
    const on = storeData.equipped[item.slot] === v;
    const btn = shopButton(`shop-equip${on ? ' on' : ''}`, on ? 'Equipped' : 'Equip', () => equipStoreItem(item.slot, on ? null : v));
    btn.setAttribute('aria-pressed', String(on));
    row.append(btn);
  } else {
    row.append(el('span', 'shop-owned', '✓ Owned'));
  }
  if (manyLooks) row.append(variantRow(item, owned));
  return row;
}

/** A gag: a small tile with its picture, name and price; the badge counts what you have. */
function useTile(item) {
  const n = inventoryCount(item.id);
  const tile = el('div', 'shop-tile');
  tile.append(el('span', 'shop-tile-icon', ICON[item.icon]), el('div', 'shop-name', item.name), buyButton(item));
  if (n) {
    const count = el('span', 'shop-count', `×${n}`);
    count.setAttribute('aria-label', `You have ${n}`);
    tile.append(count);
  }
  return tile;
}

function renderStore() {
  if (!storeData) return;
  renderWallet(storeData.balance);
  renderStoreTabs();
  const section = STORE_SECTIONS.find((s) => s.id === storeSection) || STORE_SECTIONS[0];
  const wear = section.id === 'lifetime';
  storeGridEl.className = wear ? 'shop-list' : 'shop-grid';
  // Swap the cards in one step and put the page back where it was: emptying the grid first
  // shortens the page, which can throw a player at the bottom of the list back up.
  const { scrollX, scrollY } = window;
  const items = storeData.items.filter(section.match);
  if (!wear) items.sort((a, b) => a.price - b.price);
  storeGridEl.replaceChildren(...items.map(wear ? wearRow : useTile));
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
    renderStore();
    // The Premium Sticker Pack frees every badge-locked sticker (server does the same) -
    // reflect it in the Profile tab's sticker grid right away.
    if (itemId === 'stickerpack.premium') {
      lockedStickers = new Set();
      renderStickerGrid();
    }
  } catch (err) {
    storeError('Check your connection');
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
    storeError('Check your connection');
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

/** One row per game: name, games won out of games played, and that share as a bar. */
function renderHistory(byGame) {
  const rows = Object.entries(byGame || {}).sort((a, b) => b[1].played - a[1].played);
  historyEl.classList.toggle('hidden', !rows.length);
  historyBodyEl.replaceChildren(...rows.map(([type, s]) => {
    const li = el('li');
    const bar = el('span', 'acct-bar-track');
    const fill = el('span');
    fill.style.width = `${(100 * s.won) / s.played}%`;
    bar.append(fill);
    const record = el('span', 'acct-record');
    record.append(el('b', '', s.won), `/${s.played}`);
    li.append(el('span', 'acct-game', GAME_LABELS[type] || type), record, bar);
    return li;
  }));
}

/** A big number, what it is, and a small line under it. */
function statTile(value, label, sub) {
  const tile = el('div', 'acct-stat');
  tile.append(el('b', '', value), el('span', '', label));
  if (sub) tile.append(el('small', '', sub));
  return tile;
}

// Lifetime Bluff stats (server/bluffStats.js); the Help tab has a line for each.
function renderBluffStats(stats) {
  const { ranking, luck, calls, luckVsSkill: lvs } = stats || {};
  const pct = (x) => `${Math.round(x * 100)}%`;
  const tiles = [];
  if (ranking) tiles.push(statTile(pct(ranking.share), `${ICON.medal} Outlasted`, `${ranking.beaten} of ${ranking.faced}`));
  if (luck) tiles.push(statTile(luck.avg.toFixed(2), `${ICON.clover} Cards`, luck.bestHand && `Best: ${luck.bestHand}`));
  if (calls && calls.made) tiles.push(statTile(pct(calls.accuracy), `${ICON.target} Right calls`, `${calls.correct} of ${calls.made}`));
  if (calls && calls.called) tiles.push(statTile(pct(calls.caughtShare), `${ICON.masks} Caught`, `${calls.caught} of ${calls.called}`));
  if (lvs && lvs.label) tiles.push(statTile(`${lvs.diff > 0 ? '+' : ''}${lvs.diff.toFixed(2)}`, `${ICON.brain} Skill`));
  else if (lvs) tiles.push(statTile('–', `${ICON.brain} Skill`, `Play ${lvs.needed - lvs.matches} more`));
  bluffStatsEl.replaceChildren(...tiles);
  bluffEl.classList.toggle('hidden', !tiles.length);
}

function render(user, card, balance) {
  guestEl.classList.toggle('hidden', !!user || !signInEnabled);
  settingsEl.classList.toggle('hidden', !user);
  signOutBtn.classList.toggle('hidden', !user);
  deleteBtn.classList.toggle('hidden', !user);
  // Shows which Google account this is - the one ADMIN_EMAILS has to list.
  emailEl.classList.toggle('hidden', !(user && user.email));
  if (user && user.email) emailEl.textContent = user.email;
  else if (signInEnabled) renderGoogleButton();

  renderWallet(balance);
  renderRatingCard(user, card);
  refreshAdminBtn(!!user);

  const played = (card && card.gamesPlayed) || 0;
  summaryEl.replaceChildren(...(played
    ? [statTile(played, 'Played'), statTile(card.wins, 'Won'), statTile(card.points, 'Points')]
    : [el('p', 'muted', 'Play your first game')]));

  renderHistory((card && card.byGame) || {});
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
    return showError('Check your connection');
  }
  refresh();
});

deleteBtn.addEventListener('click', async () => {
  showError('');
  const ok = await confirmDialog(
    'Erases your account, games and stats forever.',
    { title: 'Delete account?', confirmLabel: 'Delete forever', danger: true }
  );
  if (!ok) return;
  try {
    const res = await fetch('/api/account', { method: 'DELETE' });
    const data = await res.json();
    if (!data.ok) return showError(data.error || 'Could not delete your account');
    if (window.google) window.google.accounts.id.disableAutoSelect();
  } catch (err) {
    return showError('Check your connection');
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
    showError('Check your connection');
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
      tabsEl.classList.add('hidden');
      tabProfileEl.replaceChildren(el('p', 'muted', 'Accounts are off on this server.'));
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
