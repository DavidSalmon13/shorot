/**
 * Room badges (server/roomBadges.js): the player with the highest Player Card level in the room
 * wears a 👑 crown, the lowest a כובע טמבל (tembel hat). The server sends name -> 'crown' |
 * 'tembel' in the join/reconnect payload (`playerBadges`) and a `playerBadges` event whenever the
 * holders change, in the lobby or mid-game.
 *
 * The hat follows the player everywhere without any game module knowing about it: a
 * MutationObserver re-decorates whatever is on screen after each render -
 *   - avatars: any element with data-player="<name>" (lobby roster, Bluff seats) gets the hat
 *     drawn on top of it (wrapped in .room-badge-wrap, since an <img> can't hold children);
 *   - names: any leaf element whose whole text is the player's name (game lists, team chips,
 *     scoreboards, results) gets a small hat icon in front of it, via a class + ::before, so the
 *     element's textContent (which games read back) never changes.
 * Warfront's live screen is skipped: it re-renders 5x a second and has no name chips to badge.
 * Styles live in public/style.css (".room-badge-*").
 */

const LABELS = {
  crown: 'Highest level in the room',
  tembel: 'כובע טמבל - lowest level in the room',
};
const SKIP_SELECTOR = '#wf-screen, #potw, #store-fx-layer, #reaction-float-layer, input, textarea, select, option, script, style';

let badges = {};
let scheduled = false;
let observer = null;

function badgeFor(name) {
  return Object.prototype.hasOwnProperty.call(badges, name) ? badges[name] : null;
}

/** The element a hat sits on: the avatar, or the cosmetics wrapper an <img> avatar was put in. */
function hatTarget(avatar) {
  const parent = avatar.parentElement;
  return parent && parent.classList.contains('cosmetic-avatar-wrap') ? parent : avatar;
}

function decorateAvatar(avatar) {
  const badge = badgeFor(avatar.dataset.player);
  const target = hatTarget(avatar);
  let wrap = target.parentElement && target.parentElement.classList.contains('room-badge-wrap') ? target.parentElement : null;
  const current = wrap && wrap.querySelector(':scope > .room-badge-hat');
  if (current && current.dataset.badge === badge) return;
  if (current) current.remove();
  if (!badge) return;
  if (!wrap) {
    wrap = document.createElement('span');
    wrap.className = 'room-badge-wrap';
    target.parentNode.insertBefore(wrap, target);
    wrap.appendChild(target);
  }
  const hat = document.createElement('span');
  hat.className = `room-badge-hat room-badge-hat-${badge}`;
  hat.dataset.badge = badge;
  hat.title = LABELS[badge];
  hat.setAttribute('aria-hidden', 'true');
  wrap.appendChild(hat);
}

function setNameBadge(el, badge) {
  if ((el.dataset.roomBadge || null) === badge) return;
  el.classList.remove('room-badge-name', 'room-badge-name-crown', 'room-badge-name-tembel');
  if (badge) {
    el.classList.add('room-badge-name', `room-badge-name-${badge}`);
    el.dataset.roomBadge = badge;
  } else {
    delete el.dataset.roomBadge;
  }
}

function scanRoot(root, wanted) {
  for (const avatar of root.querySelectorAll('[data-player]')) {
    if (!avatar.closest(SKIP_SELECTOR)) decorateAvatar(avatar);
  }
  if (!Object.keys(badges).length) return;
  // Leaf elements whose whole text is a badged name.
  for (const el of root.querySelectorAll('span, div, li, p, b, strong, em, td, button, label, h2, h3, h4')) {
    if (el.childElementCount) continue;
    const badge = badgeFor(el.textContent.trim());
    // The lobby roster already shows the hat on the avatar, so its names stay plain.
    if (!badge || el.closest(SKIP_SELECTOR) || el.closest('[data-player], #lobby-list')) continue;
    wanted.set(el, badge);
  }
}

function scan() {
  scheduled = false;
  const wanted = new Map();
  const roots = [
    document.querySelector('.app-header'),
    ...document.querySelectorAll('.app-main > .screen:not(.hidden)'),
  ].filter(Boolean);
  for (const root of roots) scanRoot(root, wanted);
  // Clear names that lost their badge (or whose text changed), then set the wanted ones.
  for (const el of document.querySelectorAll('.room-badge-name')) {
    if (!wanted.has(el)) setNameBadge(el, null);
  }
  for (const [el, badge] of wanted) setNameBadge(el, badge);
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(scan);
}

function onMutations(records) {
  // Ignore our own class/wrap changes and Warfront's live re-renders; anything else may have
  // drawn a player somewhere new.
  for (const r of records) {
    const node = r.target.nodeType === 1 ? r.target : r.target.parentElement;
    if (!node || node.closest('#wf-screen, #store-fx-layer, #reaction-float-layer')) continue;
    if (r.type === 'attributes' && !node.classList.contains('screen')) continue;
    if (r.type === 'childList' && node.classList.contains('room-badge-wrap')) continue;
    schedule();
    return;
  }
}

/** Starts watching the page. Call once at boot. */
export function initRoomBadges() {
  if (observer) return;
  observer = new MutationObserver(onMutations);
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class'],
  });
}

/** Replaces the room's badge holders (name -> 'crown' | 'tembel') and redraws. */
export function setRoomBadges(next) {
  badges = next && typeof next === 'object' ? { ...next } : {};
  schedule();
}
