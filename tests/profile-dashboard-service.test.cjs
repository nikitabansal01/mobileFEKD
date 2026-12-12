const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function fixture(options = {}) {
  const auth = { currentUser: { uid: 'one', displayName: 'Account name', email: 'fixture@example.test', getIdToken: async () => 'token' } };
  const calls = [];
  const payloads = { cycle: { cycle_info: { user_name: 'Saved name' } }, health: { concerns: ['Adult Acne'], diagnosis: [], top_concern: 'Adult Acne' },
    personalization: { profile_density: 37.5, known_traits: [{ id: 'sleep', label: 'Sleep routine', source: 'explicit' }] },
    activity: { total_completed: 2, current_streak: 1, longest_streak: 1 }, badges: [], ...options.payloads };
  if (options.token) auth.currentUser.getIdToken = () => options.token(auth);
  async function fetchStub(url, request) {
    calls.push(url); assert.equal(request.method || 'GET', 'GET'); assert.equal(request.headers.Authorization, 'Bearer token');
    const key = url.includes('/cycle/') ? 'cycle' : url.includes('/users/') ? 'health' : url.includes('/personalization/') ? 'personalization' : url.includes('/insights/') ? 'activity' : 'badges';
    if (options.onFetch) await options.onFetch(key, auth);
    return { ok: !options.failed?.includes(key), json: async () => payloads[key] };
  }
  function load(filename) {
    const module = { exports: {} };
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
    const requireStub = id => id === 'firebase/auth' ? { getAuth: () => auth } : load(path.resolve(path.dirname(filename), id + '.ts'));
    new Function('exports', 'require', 'module', 'fetch', 'process', code)(module.exports, requireStub, module, fetchStub, { env: { EXPO_PUBLIC_API_URL: 'https://auvrajuly15.onrender.com' } });
    return module.exports;
  }
  return { ...load(path.join(__dirname, '../services/profileDashboardService.ts')), auth, calls };
}

test('Profile reads saved density, name and activity without purchases or generating a plan', async () => {
  const { loadProfileDashboard, calls } = fixture();
  const data = await loadProfileDashboard(new AbortController().signal);
  assert.equal(data.name, 'Saved name'); assert.equal(data.personalization.profile_density, 37.5);
  assert.equal(data.activity.total_completed, 2); assert.equal(calls.length, 5);
  assert.equal(calls.some(url => /billing|generate|refresh/.test(url)), false);
});
test('a rewards failure cannot prevent loading the health profile', async () => {
  const { loadProfileDashboard } = fixture({ failed: ['badges'] });
  const data = await loadProfileDashboard(new AbortController().signal);
  assert.equal(data.badges, null); assert.equal(data.health.concerns[0], 'Adult Acne');
  assert.deepEqual(data.unavailable, ['badges']);
});
test('malformed or missing profile counts stay unavailable rather than becoming zero', async () => {
  const { loadProfileDashboard } = fixture({ payloads: { activity: { total_completed: '2' }, personalization: { profile_density: 150, known_traits: [] }, health: { concerns: {}, diagnosis: [] } } });
  const data = await loadProfileDashboard(new AbortController().signal);
  assert.equal(data.activity, null); assert.equal(data.personalization, null); assert.equal(data.health, null);
});
test('account change before authorization prevents every profile request', async () => {
  const { loadProfileDashboard, calls } = fixture({ token: async auth => { auth.currentUser = { uid: 'two' }; return 'token'; } });
  await assert.rejects(loadProfileDashboard(new AbortController().signal), /account changed/); assert.equal(calls.length, 0);
});
test('account change during requests discards the prior accounts result', async () => {
  const { loadProfileDashboard } = fixture({ onFetch: async (key, auth) => { if (key === 'health') auth.currentUser = { uid: 'two' }; } });
  await assert.rejects(loadProfileDashboard(new AbortController().signal), /account changed/);
});
test('leaving Profile cancels authorization even when Firebase is waiting', async () => {
  const { loadProfileDashboard, calls } = fixture({ token: () => new Promise(() => {}) });
  const controller = new AbortController(); const pending = loadProfileDashboard(controller.signal); controller.abort();
  await assert.rejects(pending, /Cancelled/); assert.equal(calls.length, 0);
});
