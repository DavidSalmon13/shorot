/**
 * Sends each suggestion-box message to the owner's Claude scheduled task, which reviews it and
 * pushes a summary and a recommendation to the owner's phone. Off unless both variables are set:
 *   SUGGESTION_REVIEW_URL    the task's "Fire URL" (claude.ai/code/routines, API trigger)
 *   SUGGESTION_REVIEW_TOKEN  that trigger's token
 * Only the message text is sent - no name, account, device or room. Every run spends the owner's
 * Claude usage, so there's an hourly cap for the whole server; anything over it (or that fails to
 * send) is still in /admin's Messages tab.
 */
const REVIEW_MAX_PER_HOUR = 10;
const HOUR_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 15 * 1000;

let sentAt = [];

/** The configured endpoint, or null. Only Anthropic's API may receive the token. */
function endpoint() {
  const { SUGGESTION_REVIEW_URL: url, SUGGESTION_REVIEW_TOKEN: token } = process.env;
  if (!url || !token) return null;
  if (!url.startsWith('https://api.anthropic.com/')) {
    console.error('SUGGESTION_REVIEW_URL must start with https://api.anthropic.com/ - suggestion reviews are off');
    return null;
  }
  return { url, token };
}

/** Sends one message for review. Never throws; resolves true when the task accepted it. */
async function reviewSuggestion(message, now = Date.now()) {
  const target = endpoint();
  if (!target) return false;
  sentAt = sentAt.filter((t) => now - t < HOUR_MS);
  if (sentAt.length >= REVIEW_MAX_PER_HOUR) {
    console.log('Suggestion review skipped: hourly limit reached');
    return false;
  }
  sentAt.push(now);
  try {
    const res = await fetch(target.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${target.token}`,
        'anthropic-version': '2023-06-01',
        'anthropic-beta': 'experimental-cc-routine-2026-04-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: `Suggestion from a player: ${message}` }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) console.error(`Suggestion review was refused: HTTP ${res.status}`);
    return res.ok;
  } catch (err) {
    console.error('Suggestion review failed:', err.message);
    return false;
  }
}

module.exports = { reviewSuggestion, REVIEW_MAX_PER_HOUR };
