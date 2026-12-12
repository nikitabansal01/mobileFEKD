const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../utils/actionCompletion.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const actual = { exports: {} };
new Function('exports', 'require', 'module', code)(actual.exports, require, actual);
const { completeActionAndRefresh } = actual.exports;

test('failed completion cannot report success or refresh Home', async () => {
  let reads = 0;
  const result = await completeActionAndRefresh(42, {
    completeAssignment: async id => { assert.equal(id, 42); return false; },
    getTodayAssignments: async () => { reads++; },
    getCyclePhase: async () => { reads++; },
  });
  assert.equal(result.assignmentCompleted, false);
  assert.equal(result.success, false);
  assert.equal(reads, 0);
});

test('successful completion survives a failed optional refresh', async () => {
  const cycle = { cycle_info: { cycle_day: 11 } };
  const result = await completeActionAndRefresh(42, {
    completeAssignment: async () => true,
    getTodayAssignments: async () => { throw new Error('offline'); },
    getCyclePhase: async () => cycle,
  });
  assert.equal(result.assignmentCompleted, true);
  assert.equal(result.todayAssignments, null);
  assert.equal(result.cyclePhaseData, cycle);
});

test('completion waits for acknowledgement before reporting it saved', async () => {
  let acknowledge;
  let resolved = false;
  let reads = 0;
  const completion = completeActionAndRefresh(42, {
    completeAssignment: () => new Promise(resolve => { acknowledge = resolve; }),
    getTodayAssignments: async () => { reads++; return null; },
    getCyclePhase: async () => null,
  }).then(result => { resolved = true; return result; });
  await Promise.resolve();
  assert.equal(resolved, false);
  assert.equal(reads, 0);
  acknowledge(true);
  assert.equal((await completion).assignmentCompleted, true);
});

test('unexpected write errors cannot unlock the gift', async () => {
  await assert.rejects(completeActionAndRefresh(42, {
    completeAssignment: async () => { throw new Error('network failure'); },
    getTodayAssignments: async () => null,
    getCyclePhase: async () => null,
  }), /network failure/);
});
