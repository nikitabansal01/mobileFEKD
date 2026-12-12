const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function fixture(payloadChange, requestChange) {
  const auth = { currentUser: { uid: 'one', getIdToken: async () => 'fixture-token' } }; const calls = [];
  const payload = { month: '2026-10', cycle_info: { user_name: 'QA', cycle_day: 11, phase: 'Follicular phase', as_of_date: '2026-10-11', last_period_start: '2026-10-01', can_update_period: true },
    days: Array.from({ length: 31 }, (_, index) => ({ date: `2026-10-${String(index + 1).padStart(2, '0')}`, cycle_day: index % 28 + 1,
      phase: 'Follicular phase', is_projection: index + 1 > 11, reported_period_start: index === 0 })) };
  if (payloadChange) payloadChange(payload);
  function load(filename) {
    const module = { exports: {} }; const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
    const requireStub = id => id === 'firebase/auth' ? { getAuth: () => auth } : load(path.resolve(path.dirname(filename), id + '.ts'));
    const fetchStub = async (url, request) => { calls.push({ url, request }); if (requestChange) requestChange(auth); return { ok: true, json: async () => payload }; };
    new Function('exports', 'require', 'module', 'fetch', 'process', code)(module.exports, requireStub, module, fetchStub, { env: { EXPO_PUBLIC_API_URL: 'https://auvrajuly15.onrender.com' } });
    return module.exports;
  }
  return { ...load(path.join(__dirname, '../services/cycleCalendarService.ts')), payload, auth, calls };
}

test('the original calendar reads one authenticated server month without generating plans or storing phases', async () => {
  const f = fixture(); const result = await f.loadCycleCalendarMonth('2026-10', new AbortController().signal);
  assert.equal(result.days.length, 31); assert.equal(result.days[0].reported_period_start, true);
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].request.method, 'GET');
  assert.ok(f.calls[0].url.endsWith('/cycle/calendar?year=2026&month=10'));
  assert.equal(f.calls[0].request.headers.Authorization, 'Bearer fixture-token');
});
test('a reply for a different month is discarded rather than colouring the selected month', async () => {
  const f = fixture(payload => { payload.month = '2026-09'; });
  await assert.rejects(f.loadCycleCalendarMonth('2026-10', new AbortController().signal), /could not be loaded/);
});
test('missing or duplicated calendar days are unavailable instead of filled with invented phase values', () => {
  const f = fixture(); f.payload.days.pop();
  assert.throws(() => f.parseCycleCalendarMonth(f.payload, '2026-10'), /incomplete/);
  f.payload.days.push(f.payload.days[0]);
  assert.throws(() => f.parseCycleCalendarMonth(f.payload, '2026-10'), /could not be loaded/);
});
test('estimated future phases cannot be labelled as recorded period starts', () => {
  const f = fixture(payload => { payload.days[14].reported_period_start = true; });
  assert.throws(() => f.parseCycleCalendarMonth(f.payload, '2026-10'), /could not be confirmed/);
});
test('an incorrect future/past classification is rejected', () => {
  const f = fixture(payload => { payload.days[14].is_projection = false; });
  assert.throws(() => f.parseCycleCalendarMonth(f.payload, '2026-10'), /dates could not be confirmed/);
});
test('the calendars current day cannot contradict the Home snapshot in the same reply', () => {
  const f = fixture(payload => { payload.days[10].phase = 'Luteal phase'; });
  assert.throws(() => f.parseCycleCalendarMonth(f.payload, '2026-10'), /current cycle estimate/);
});
test('a month response arriving after sign-in changes cannot populate the other accounts calendar', async () => {
  const f = fixture(undefined, auth => { auth.currentUser = { uid: 'two' }; });
  await assert.rejects(f.loadCycleCalendarMonth('2026-10', new AbortController().signal), /account changed/);
});
