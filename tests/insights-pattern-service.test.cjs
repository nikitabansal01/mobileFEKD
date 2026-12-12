const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function fixture(status = 200, payload = {}, onRead) {
  const auth = { currentUser: { uid: 'qa-one', getIdToken: async () => 'fixture-token' } };
  function load(filename) {
    const module = { exports: {} };
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    const deps = id => id === 'firebase/auth' ? { getAuth: () => auth } : id === 'react-native' ? { Platform: { OS: 'android' } }
      : load(path.resolve(path.dirname(filename), id + '.ts'));
    const fetch = async (_url, options) => {
      assert.equal(options.method, 'GET');
      if (onRead) onRead(auth);
      return { status, ok: status === 200, json: async () => structuredClone(payload) };
    };
    new Function('exports', 'require', 'module', 'fetch', 'process', code)(module.exports, deps, module, fetch,
      { env: { EXPO_PUBLIC_API_URL: 'https://auvrajuly15.onrender.com' } });
    return module.exports;
  }
  return load(path.join(__dirname, '../services/insightsService.ts')).insightsService;
}

const empty = { period_days: 30, category_breakdown: [], weekly_trends: [], top_liked_categories: [], insights: [] };

test('the existing patterns reward is enforced instead of replaced with free or fabricated analytics', async () => {
  await assert.rejects(fixture(403).getSymptomPatterns(), /REWARD_REQUIRED/);
});
test('valid empty activity remains empty and malformed percentages are not drawn', async () => {
  assert.deepEqual(await fixture(200, empty).getSymptomPatterns(), empty);
  const bad = { ...empty, category_breakdown: [{ category: 'food', total: 1, completed: 2, liked: 0, disliked: 0, completion_rate: 200 }] };
  await assert.rejects(fixture(200, bad).getSymptomPatterns(), /Invalid category/);
});
test('account changes discard a previously requested patterns response', async () => {
  await assert.rejects(fixture(200, empty, auth => { auth.currentUser = { uid: 'qa-two' }; }).getSymptomPatterns(), /Account changed/);
});
test('a cancelled patterns screen does not continue reading data', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(fixture(200, empty).getSymptomPatterns(controller.signal), /Cancelled/);
});
