/**
 * Host-only drag-to-swap for Bluff's round-table seats: press a seat, drag it onto
 * another and let go, and the two players trade places (the server's bfSwapSeats), so
 * the table on screen can match how people are really sitting.
 *
 * A press that doesn't move past DRAG_THRESHOLD_PX stays an ordinary tap (the host's
 * "mark this player as the round's loser"); the click that follows a real drag is
 * swallowed so a drag never also marks a loser.
 */

const DRAG_THRESHOLD_PX = 8;

let drag = null; // { seatEl, name, container, swap, pointerId, startX, startY, moved, target }
let swallowClickUntil = 0;
let onDragEnd = null;

/** A seat is pressed or being dragged - re-rendering now would yank it from under the finger. */
export function isSeatDragActive() {
  return !!drag;
}

/** Called after every press or drag ends (or is cancelled), e.g. to flush a deferred render. */
export function setSeatDragEndHandler(fn) {
  onDragEnd = fn;
}

/** The seat under the finger, looking past the dragged seat itself (it's under it too). */
function seatUnder(x, y, container) {
  for (const el of document.elementsFromPoint(x, y)) {
    const seat = el.closest('.bf-seat');
    if (seat && seat !== drag.seatEl && container.contains(seat)) return seat;
  }
  return null;
}

function setTarget(seat) {
  if (drag.target === seat) return;
  if (drag.target) drag.target.classList.remove('bf-seat-drop-target');
  drag.target = seat;
  if (seat) seat.classList.add('bf-seat-drop-target');
}

// Moves and releases are followed on the window, so a drag always ends even if its seat is
// removed from the page or the pointer outruns it.
function onMove(e) {
  if (!drag || e.pointerId !== drag.pointerId) return;
  const dx = e.clientX - drag.startX;
  const dy = e.clientY - drag.startY;
  if (!drag.moved) {
    if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
    drag.moved = true;
    drag.seatEl.classList.add('bf-seat-dragging');
  }
  e.preventDefault();
  drag.seatEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  setTarget(seatUnder(e.clientX, e.clientY, drag.container));
}

function onUp(e) {
  if (drag && e.pointerId === drag.pointerId) finish(true);
}

function onCancel(e) {
  if (drag && e.pointerId === drag.pointerId) finish(false);
}

function finish(dropped) {
  const d = drag;
  drag = null;
  window.removeEventListener('pointermove', onMove);
  window.removeEventListener('pointerup', onUp);
  window.removeEventListener('pointercancel', onCancel);
  if (d.target) d.target.classList.remove('bf-seat-drop-target');
  d.seatEl.classList.remove('bf-seat-dragging');
  d.seatEl.style.transform = '';
  if (d.moved) swallowClickUntil = Date.now() + 400;
  if (d.moved && dropped && d.target) d.swap(d.name, d.target.dataset.seatName);
  // A tap's click comes right after the release: let it reach the seat before any re-render.
  setTimeout(() => {
    if (!drag && onDragEnd) onDragEnd();
  }, d.moved ? 0 : 60);
}

/**
 * Makes one rendered seat draggable. `container` holds every seat (drop targets);
 * `swap(a, b)` is called with the two player names when a drag lands on another seat.
 */
export function makeSeatDraggable(seatEl, name, container, swap) {
  seatEl.dataset.seatName = name;
  seatEl.classList.add('bf-seat-draggable');

  seatEl.addEventListener('pointerdown', (e) => {
    if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag = { seatEl, name, container, swap, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false, target: null };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  });

  // With a mouse, the browser would otherwise start its own drag of the seat's photo and
  // cancel ours.
  seatEl.addEventListener('dragstart', (e) => e.preventDefault());

  // Capture phase, so the avatar button's "mark loser" never sees a drag's click.
  seatEl.addEventListener(
    'click',
    (e) => {
      if (Date.now() < swallowClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );
}
