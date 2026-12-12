const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function fixture(overrides = {}) {
  const calls = [];
  const auth = { currentUser: { uid: 'qa-one', getIdToken: async () => 'fixture-token' } };
  const payloads = {
    trends: [{ id: 'checkin-one', date: '2026-10-11', concern: 'Adult Acne', severity: 3, wellbeing: null,
      factors_positive: ['Improved sleep'], factors_negative: [] }],
    profile: { concerns: ['Adult Acne'], top_concern: 'Adult Acne' },
    summary: { total_completed: 2, current_streak: 1, longest_streak: 1 },
    cycle: { cycle_info: { cycle_day: 11, phase: 'Follicular phase', as_of_date: '2026-10-11' } },
    assignments: { date: '2026-10-11', assignments: {}, total_assignments: 4, completed_assignments: 0, hormone_stats: {} },
    ...overrides.payloads,
  };
  if (overrides.token) auth.currentUser.getIdToken = () => overrides.token(auth);
  async function fetchStub(url, options) {
    assert.equal(options.method || 'GET', 'GET');
    calls.push(url);
    const key = url.includes('/weekly-checkin/') ? 'trends' : url.includes('/profile/') ? 'profile'
      : url.includes('/insights/') ? 'summary' : url.includes('/cycle/') ? 'cycle' : 'assignments';
    if (overrides.onFetch) await overrides.onFetch(key, auth, options);
    return { ok: !overrides.failed?.includes(key), json: async () => structuredClone(payloads[key]) };
  }
  function load(filename) {
    const module = { exports: {} };
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    const requireStub = id => id === 'firebase/auth' ? { getAuth: () => auth }
      : load(path.resolve(path.dirname(filename), id + '.ts'));
    new Function('exports', 'require', 'module', 'fetch', 'process', code)(module.exports, requireStub, module, fetchStub,
      { env: { EXPO_PUBLIC_API_URL: 'https://auvrajuly15.onrender.com' } });
    return module.exports;
  }
  const service = load(path.join(__dirname, '../services/personalInsightsService.ts'));
  return { ...service, auth, calls, payloads };
}

test('Insights uses five authenticated read endpoints and never generates a plan or fetches duplicate global factors', async () => {
  const { loadInsightsData, calls } = fixture();
  const data = await loadInsightsData(new AbortController().signal);
  assert.equal(calls.length, 5);
  assert.ok(calls.includes('https://auvrajuly15.onrender.com/api/v1/weekly-checkin/trends?weeks=104'));
  assert.ok(calls.includes('https://auvrajuly15.onrender.com/api/v1/new-scheduling/assignments/2026-10-11'));
  assert.equal(calls.some(url => /generate|refresh|assignments\/today|correlations/.test(url)), false);
  assert.equal(data.summary.total_completed, 2);
  assert.deepEqual(data.trends[0].factors_positive, ['Improved sleep']);
});

test('a partial API failure preserves other real sections without replacing missing records with zeros', async () => {
  const { loadInsightsData } = fixture({ failed: ['trends'] });
  const data = await loadInsightsData(new AbortController().signal);
  assert.equal(data.trends, null);
  assert.equal(data.summary.total_completed, 2);
  assert.deepEqual(data.failedSections, ['trends']);
});

test('malformed payloads are unavailable, while valid empty history remains an empty history', async () => {
  const bad = fixture({ payloads: { trends: [{ date: 'not-a-date' }], summary: { total_completed: '2' } } });
  const data = await bad.loadInsightsData(new AbortController().signal);
  assert.equal(data.trends, null);
  assert.equal(data.summary, null);
  const empty = fixture({ payloads: { trends: [] } });
  assert.deepEqual((await empty.loadInsightsData(new AbortController().signal)).trends, []);
});

test('the dated plan read uses the cycle snapshots user-local date rather than the phones date', async () => {
  const { loadInsightsData, calls } = fixture({ payloads: {
    cycle: { cycle_info: { cycle_day: 10, phase: 'Follicular phase', as_of_date: '2026-10-10' } },
    assignments: { date: '2026-10-10', assignments: {}, total_assignments: 0, completed_assignments: 0 },
  } });
  const data = await loadInsightsData(new AbortController().signal);
  assert.ok(calls.some(url => url.endsWith('/assignments/2026-10-10')));
  assert.equal(data.asOfDate, '2026-10-10');
});

test('a response for the wrong plan date cannot appear as the requested days progress', async () => {
  const { loadInsightsData } = fixture({ payloads: { assignments: { date: '2026-10-09', assignments: {}, total_assignments: 4, completed_assignments: 4 } } });
  const data = await loadInsightsData(new AbortController().signal);
  assert.equal(data.assignments, null);
  assert.ok(data.failedSections.includes('assignments'));
});

test('switching account while the token is pending prevents all reads', async () => {
  const { loadInsightsData, calls } = fixture({ token: async auth => { auth.currentUser = { uid: 'qa-two' }; return 'fixture-token'; } });
  await assert.rejects(loadInsightsData(new AbortController().signal), /account changed/);
  assert.equal(calls.length, 0);
});

test('switching account during a request discards the old accounts complete result', async () => {
  const { loadInsightsData } = fixture({ onFetch: async (key, auth) => { if (key === 'profile') auth.currentUser = { uid: 'qa-two' }; } });
  await assert.rejects(loadInsightsData(new AbortController().signal), /account changed/);
});

test('leaving the screen cancels even a token request that has not resolved', async () => {
  const { loadInsightsData, calls } = fixture({ token: () => new Promise(() => {}) });
  const controller = new AbortController();
  const pending = loadInsightsData(controller.signal);
  controller.abort();
  await assert.rejects(pending, /Cancelled/);
  assert.equal(calls.length, 0);
});
