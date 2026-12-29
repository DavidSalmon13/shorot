const test = require('node:test');
const assert = require('node:assert/strict');
const { reviewSuggestion, buildPayload, MAX_PAYLOAD, REVIEW_MAX_PER_HOUR } = require('../server/suggestionReview');

const URL_OK = 'https://api.anthropic.com/v1/claude_code/routines/trig_x/fire';
function setup(t, { url = URL_OK, token = 'tok', reply = async () => ({ ok: true, status: 200 }) } = {}) {
  process.env.SUGGESTION_REVIEW_URL = url;
  process.env.SUGGESTION_REVIEW_TOKEN = token;
  t.after(() => {
    delete process.env.SUGGESTION_REVIEW_URL;
    delete process.env.SUGGESTION_REVIEW_TOKEN;
  });
  t.mock.method(console, 'error', () => {});
  t.mock.method(console, 'log', () => {});
  return t.mock.method(global, 'fetch', reply);
}

test('sends the message, with the token, to the configured task', async (t) => {
  const f = setup(t);
  assert.equal(await reviewSuggestion('more games', async () => ['a timer', 'new games please'], 1e9), true);
  const [url, opts] = f.mock.calls[0].arguments;
  assert.equal(url, URL_OK);
  assert.equal(opts.headers.Authorization, 'Bearer tok');
  assert.deepEqual(JSON.parse(JSON.parse(opts.body).text), {
    new_suggestion: 'more games',
    earlier_suggestions: ['a timer', 'new games please'],
  });
});

test('does nothing when not configured, or pointed anywhere but Anthropic', async (t) => {
  const f = setup(t, { token: '' });
  assert.equal(await reviewSuggestion('hi', undefined, 2e9), false);
  process.env.SUGGESTION_REVIEW_TOKEN = 'tok';
  process.env.SUGGESTION_REVIEW_URL = 'https://api.anthropic.com.evil.example/fire';
  assert.equal(await reviewSuggestion('hi', undefined, 2e9), false);
  assert.equal(f.mock.callCount(), 0);
});

test('a refusal or a network error is swallowed', async (t) => {
  setup(t, { reply: async () => ({ ok: false, status: 401 }) });
  assert.equal(await reviewSuggestion('hi', undefined, 3e9), false);
  global.fetch.mock.mockImplementation(async () => { throw new Error('offline'); });
  assert.equal(await reviewSuggestion('hi', undefined, 3e9), false);
});

test('stops at the hourly limit and starts again an hour later', async (t) => {
  const f = setup(t);
  for (let i = 0; i < REVIEW_MAX_PER_HOUR + 3; i++) await reviewSuggestion('hi', undefined, 4e9 + i);
  assert.equal(f.mock.callCount(), REVIEW_MAX_PER_HOUR);
  assert.equal(await reviewSuggestion('hi', undefined, 4e9 + 60 * 60 * 1000 + 100), true);
});

test('still sends the review when the earlier messages cannot be loaded', async (t) => {
  const f = setup(t);
  assert.equal(await reviewSuggestion('hi', async () => { throw new Error('db down'); }, 6e9), true);
  assert.deepEqual(JSON.parse(JSON.parse(f.mock.calls[0].arguments[1].body).text).earlier_suggestions, []);
});

test('long earlier messages are cut off, newest kept, to fit the size limit', () => {
  const earlier = Array.from({ length: 150 }, (_, i) => `${i} ${'"x'.repeat(490)}`);
  const text = buildPayload('hi', earlier);
  assert.ok(text.length <= MAX_PAYLOAD);
  const kept = JSON.parse(text).earlier_suggestions;
  assert.ok(kept.length > 10);
  assert.deepEqual(kept, earlier.slice(0, kept.length));
  assert.equal(JSON.parse(buildPayload('hi', Array(150).fill('a'))).earlier_suggestions.length, 100);
});
