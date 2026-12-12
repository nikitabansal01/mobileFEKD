const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function fixture(options = {}) {
  const values = new Map([['session_id', 'guest-one'], ['userName', 'QA'], ['lifestyle_focus', '["eat"]']]);
  const auth = { currentUser: { uid: 'one', email: 'fixture@example.test', getIdToken: async () => 'fixture-token' } };
  const calls = [];
  const storage = { getItem: async key => values.get(key) || null, setItem: async (key, value) => values.set(key, value),
    multiRemove: async keys => keys.forEach(key => values.delete(key)) };
  if (options.token) auth.currentUser.getIdToken = () => options.token(auth);
  function load(filename) {
    const module = { exports: {} };
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
    const required = id => id === '@react-native-async-storage/async-storage' ? { default: storage } : id === 'firebase/auth' ? { getAuth: () => auth }
      : load(path.resolve(path.dirname(filename), id + '.ts'));
    const fetcher = async (url, request) => {
      calls.push({ url, request });
      if (options.fetch) return options.fetch(url, request, auth);
      return { ok: true, status: 200, json: async () => url.endsWith('/setup/status')
        ? { has_profile: true, has_answers: true } : { message: 'Session linked successfully and deleted' } };
    };
    const timer = (fn, delay) => setTimeout(fn, options.fastTimeout ? 15 : delay);
    new Function('exports', 'require', 'module', 'fetch', 'process', 'setTimeout', code)(module.exports, required, module, fetcher,
      { env: { EXPO_PUBLIC_API_URL: 'https://auvrajuly15.onrender.com' } }, timer);
    return module.exports;
  }
  return { ...load(path.join(__dirname, '../services/signupSetupService.ts')), values, auth, calls, storage };
}
const fail = status => ({ ok: false, status, json: async () => ({}) });

test('only the exact successful link acknowledgement marks setup complete and clears temporary name/focus', async () => {
  const f = fixture();
  assert.equal((await f.completeSignupSetup(f.auth.currentUser)).status, 'linked');
  assert.equal(f.values.get('session_link_complete'), 'true');
  assert.equal(f.values.has('userName'), false);
  assert.equal(f.calls[0].request.headers.Authorization, 'Bearer fixture-token');
  assert.equal(JSON.parse(f.calls[0].request.body).user_profile.name, 'QA');
  assert.equal(await f.postAuthDestination('one'), 'MainScreenTabs');
});
test('an expired guest session preserves its identity and answers and offers recovery instead of false Home success', async () => {
  const f = fixture({ fetch: async () => fail(404) });
  const result = await f.completeSignupSetup(f.auth.currentUser);
  assert.equal(result.status, 'failed'); assert.equal(result.reason, 'expired');
  assert.equal(result.sessionId, 'guest-one'); assert.equal(f.values.get('session_id'), 'guest-one');
  assert.equal(f.values.get('userName'), 'QA'); assert.equal(f.values.get('session_link_complete'), 'failed');
  assert.equal(await f.postAuthDestination('one'), 'SignupLoadingScreen');
});
test('a missing guest ID never becomes a successful link', async () => {
  const f = fixture(); f.values.delete('session_id');
  const result = await f.completeSignupSetup(f.auth.currentUser);
  assert.equal(result.reason, 'missing'); assert.equal(result.status, 'failed'); assert.equal(f.calls.length, 0);
});
test('two overlapping setup callers share one link request', async () => {
  const f = fixture(); const user = f.auth.currentUser;
  const [a, b] = await Promise.all([f.completeSignupSetup(user), f.completeSignupSetup(user)]);
  assert.equal(a.status, 'linked'); assert.equal(b.status, 'linked'); assert.equal(f.calls.length, 1);
});
test('an ambiguous HTTP 200 does not erase health setup or claim completion', async () => {
  const f = fixture({ fetch: async () => ({ ok: true, status: 200, json: async () => ({ message: 'processing' }) }) });
  assert.equal((await f.completeSignupSetup(f.auth.currentUser)).status, 'failed');
  assert.equal(f.values.get('userName'), 'QA');
});
test('a hung token request times out and leaves a retryable failed setup', async () => {
  const f = fixture({ token: () => new Promise(() => {}), fastTimeout: true });
  assert.equal((await f.completeSignupSetup(f.auth.currentUser)).reason, 'network');
  assert.equal(f.values.get('session_link_complete'), 'failed'); assert.equal(f.calls.length, 0);
});
test('an account change before authorization prevents the old survey request', async () => {
  const f = fixture({ token: async auth => { auth.currentUser = { uid: 'two' }; return 'fixture-token'; } });
  const user = f.auth.currentUser;
  await assert.rejects(f.completeSignupSetup(user), /account changed/);
  assert.equal(f.calls.length, 0); assert.equal(f.values.has('auvra_setup_v1:two'), false);
});
test('an acknowledgement received after account change cannot mark the new account ready', async () => {
  const f = fixture({ fetch: async (_url, _request, auth) => {
    auth.currentUser = { uid: 'two' }; return { ok: true, status: 200, json: async () => ({ message: 'Session linked successfully and deleted' }) };
  } });
  const user = f.auth.currentUser;
  await assert.rejects(f.completeSignupSetup(user), /account changed/);
  assert.equal(f.values.has('auvra_setup_v1:two'), false); assert.notEqual(f.values.get('session_link_complete'), 'true');
});
test('a restarted process reads only the signed-in UID setup state', async () => {
  const f = fixture({ fetch: async () => fail(503) });
  await f.completeSignupSetup(f.auth.currentUser);
  assert.equal(await f.postAuthDestination('one'), 'SignupLoadingScreen');
  f.auth.currentUser = { uid: 'two', getIdToken: async () => 'second-token' };
  assert.equal(await f.postAuthDestination('two'), 'MainScreenTabs');
  assert.equal(f.values.has('auvra_setup_v1:two'), false);
});
test('continuing with a saved profile requires freshly confirmed owned profile AND answers', async () => {
  const f = fixture(); await f.beginSignupSetup('one');
  await f.continueWithSavedSetup(f.auth.currentUser);
  assert.equal((await f.getSignupSetup('one')).status, 'recovered');
  assert.equal(f.calls[0].request.method, 'GET'); assert.ok(f.calls[0].url.endsWith('/questions/setup/status'));
  const g = fixture({ fetch: async () => ({ ok: true, status: 200, json: async () => ({ has_profile: true, has_answers: false }) }) });
  await g.beginSignupSetup('one');
  await assert.rejects(g.continueWithSavedSetup(g.auth.currentUser), /health questions/);
  assert.notEqual(g.values.get('session_link_complete'), 'true');
});
test('legacy accounts are routed to setup only when the server confirms missing owned data', async () => {
  const f = fixture({ fetch: async () => ({ ok: true, status: 200, json: async () => ({ has_profile: true, has_answers: false }) }) });
  assert.equal(await f.postAuthDestination('one'), 'SignupLoadingScreen');
  assert.equal((await f.getSignupSetup('one')).status, 'pending');
  const unavailable = fixture({ fetch: async () => fail(404) });
  assert.equal(await unavailable.postAuthDestination('one'), 'MainScreenTabs');
});
