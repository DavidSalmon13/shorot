/**
 * Bluff: the host's "how did they win the round?" sheet. Each answer names the other player in
 * the call (the neighbour by seat order, from the server's `matchups`), so one tap settles who
 * lost a card and records the bluff call for the stats.
 */

let closeOpenSheet = null;

/**
 * matchup = { calledOn, calledBy }. Resolves { how: 'called' | 'wasCalled', loser },
 * { how: 'lost' } (the tapped player lost instead), or null when dismissed.
 */
export function roundResultSheet(name, { calledOn, calledBy }) {
  if (closeOpenSheet) closeOpenSheet(null);

  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'confirm-overlay';
    const panel = document.createElement('div');
    panel.className = 'confirm-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', `How did ${name} win the round?`);

    function onKey(e) {
      if (e.key === 'Escape') close(null);
    }
    function close(result) {
      if (closeOpenSheet !== close) return;
      closeOpenSheet = null;
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      resolve(result);
    }

    const title = document.createElement('h2');
    title.className = 'confirm-title';
    title.textContent = `${name} won the round`;
    panel.appendChild(title);

    const option = (main, loser, result) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bf-result-option';
      const mainEl = document.createElement('span');
      mainEl.className = 'bf-result-main';
      mainEl.textContent = main;
      const sub = document.createElement('span');
      sub.className = 'bf-result-sub';
      sub.textContent = `${loser} loses a card`;
      btn.append(mainEl, sub);
      btn.addEventListener('click', () => close(result));
      panel.appendChild(btn);
      return btn;
    };
    const first = option(`${name} called bluff on ${calledOn}`, calledOn, { how: 'called', loser: calledOn });
    option(`${calledBy} called bluff on ${name}`, calledBy, { how: 'wasCalled', loser: calledBy });

    const row = document.createElement('div');
    row.className = 'btn-row';
    const secondary = (label, result) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'secondary';
      btn.textContent = label;
      btn.addEventListener('click', () => close(result));
      row.appendChild(btn);
    };
    secondary('Cancel', null);
    // For rounds that ended some other way: takes a card without guessing at a bluff call.
    secondary(`${name} lost instead`, { how: 'lost' });
    panel.appendChild(row);

    overlay.appendChild(panel);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close(null);
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(overlay);
    closeOpenSheet = close;
    first.focus();
  });
}

/** Leaving the table (or the round moving on) dismisses the sheet. */
export function closeRoundResultSheet() {
  if (closeOpenSheet) closeOpenSheet(null);
}
