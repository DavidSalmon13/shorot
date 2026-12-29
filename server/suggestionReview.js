/**
 * Sends each suggestion-box message to the owner's Claude scheduled task, which reviews it and
 * pushes a summary and a recommendation to the owner's phone. Off unless both variables are set:
 *   SUGGESTION_REVIEW_URL    the task's "Fire URL" (claude.ai/code/routines, API trigger)
 *   SUGGESTION_REVIEW_TOKEN  that trigger's token
 * Along with it go the latest earlier messages, so the review can say how often the idea was asked
 * for. Only message texts are sent - no name, account, device or room. Every run spends the owner's
 * Claude usage, so there's an hourly cap for the whole server; anything over it (or that fails to
 * send) is still in /admin's Messages tab.
 */
const REVIEW_MAX_PER_HOUR = 10;
const HOUR_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 15 * 1000;
const MAX_EARLIER = 100;
const MAX_PAYLOAD = 60 * 1000; // the task accepts 65,536 characters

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

/** The text sent to the task: JSON, so a message can't pass itself off as part of the list. */
function buildPayload(message, earlier) {
  const kept = [];
  const build = () => JSON.stringify({ new_suggestion: message, earlier_suggestions: kept }, null, 1);
  for (const text of earlier.slice(0, MAX_EARLIER)) {
    kept.push(text);
    if (build().length > MAX_PAYLOAD) {
      kept.pop();
      break;
    }
  }
  return build();
}

/**
 * Sends one message for review. `loadEarlier` resolves the earlier message texts, newest first;
 * if that fails the review goes out without them. Never throws; resolves true when the task
 * accepted it.
 */
async function reviewSuggestion(message, loadEarlier = async () => [], now = Date.now()) {
  const target = endpoint();
  if (!target) return false;
  sentAt = sentAt.filter((t) => now - t < HOUR_MS);
  if (sentAt.length >= REVIEW_MAX_PER_HOUR) {
    console.log('Suggestion review skipped: hourly limit reached');
    return false;
  }
  sentAt.push(now);
  let earlier = [];
  try {
    earlier = await loadEarlier(MAX_EARLIER);
  } catch (err) {
    console.error('Loading earlier suggestions failed:', err.message);
  }
  try {
    const res = await fetch(target.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${target.token}`,
        'anthropic-version': '2023-06-01',
        'anthropic-beta': 'experimental-cc-routine-2026-04-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: buildPayload(message, earlier) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) console.error(`Suggestion review was refused: HTTP ${res.status}`);
    return res.ok;
  } catch (err) {
    console.error('Suggestion review failed:', err.message);
    return false;
  }
}

module.exports = { reviewSuggestion, buildPayload, MAX_PAYLOAD, REVIEW_MAX_PER_HOUR };
