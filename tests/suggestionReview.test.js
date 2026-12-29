const test = require('node:test');
const assert = require('node:assert/strict');
const { reviewSuggestion, REVIEW_MAX_PER_HOUR } = require('../server/suggestionReview');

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
  assert.equal(await reviewSuggestion('more games', 1e9), true);
  const [url, opts] = f.mock.calls[0].arguments;
  assert.equal(url, URL_OK);
  assert.equal(opts.headers.Authorization, 'Bearer tok');
  assert.deepEqual(JSON.parse(opts.body), { text: 'Suggestion from a player: more games' });
});

test('does nothing when not configured, or pointed anywhere but Anthropic', async (t) => {
  const f = setup(t, { token: '' });
  assert.equal(await reviewSuggestion('hi', 2e9), false);
  process.env.SUGGESTION_REVIEW_TOKEN = 'tok';
  process.env.SUGGESTION_REVIEW_URL = 'https://api.anthropic.com.evil.example/fire';
  assert.equal(await reviewSuggestion('hi', 2e9), false);
  assert.equal(f.mock.callCount(), 0);
});

test('a refusal or a network error is swallowed', async (t) => {
  setup(t, { reply: async () => ({ ok: false, status: 401 }) });
  assert.equal(await reviewSuggestion('hi', 3e9), false);
  global.fetch.mock.mockImplementation(async () => { throw new Error('offline'); });
  assert.equal(await reviewSuggestion('hi', 3e9), false);
});

test('stops at the hourly limit and starts again an hour later', async (t) => {
  const f = setup(t);
  for (let i = 0; i < REVIEW_MAX_PER_HOUR + 3; i++) await reviewSuggestion('hi', 4e9 + i);
  assert.equal(f.mock.callCount(), REVIEW_MAX_PER_HOUR);
  assert.equal(await reviewSuggestion('hi', 4e9 + 60 * 60 * 1000 + 100), true);
});
