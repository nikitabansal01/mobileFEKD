const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../utils/planFeedback.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const actual = { exports: {} };
new Function('exports', 'require', 'module', code)(actual.exports, require, actual);
const { hasAcknowledgedPlan, acknowledgePlan } = actual.exports;

test('feedback acknowledgement survives screen instances and stays scoped to account and plan', async () => {
  const values = new Map();
  const storage = { getItem: async key => values.get(key) ?? null, setItem: async (key, value) => { values.set(key, value); } };
  assert.equal(await hasAcknowledgedPlan(storage, 'qa-one', 20), false);
  await acknowledgePlan(storage, 'qa-one', 20);
  assert.equal(await hasAcknowledgedPlan(storage, 'qa-one', 20), true);
  assert.equal(await hasAcknowledgedPlan(storage, 'qa-two', 20), false);
  assert.equal(await hasAcknowledgedPlan(storage, 'qa-one', 21), false);
  await acknowledgePlan(storage, 'qa-one', 21);
  assert.equal(await hasAcknowledgedPlan(storage, 'qa-one', 21), true);
  assert.equal(values.size, 1);
});

test('server acknowledgement suppresses a prompt on another installation even when local storage is unavailable', async () => {
  const unavailable = { getItem: async () => { throw new Error('unavailable'); } };
  assert.equal(await hasAcknowledgedPlan(unavailable, 'qa-one', 20, true), true);
  assert.equal(await hasAcknowledgedPlan(unavailable, 'qa-one', 20, false), false);
  const stale = { getItem: async () => '20' };
  assert.equal(await hasAcknowledgedPlan(stale, 'qa-one', 20, false), false);
  const empty = { getItem: async () => null };
  assert.equal(await hasAcknowledgedPlan(empty, 'qa-one', 21, false), false);
});
