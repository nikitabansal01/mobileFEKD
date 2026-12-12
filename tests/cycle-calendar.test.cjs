const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function fixture(options = {}) {
  const auth = { currentUser: { uid: 'one', getIdToken: async () => 'fixture-token' } }; const calls = [];
  if (options.token) auth.currentUser.getIdToken = () => options.token(auth);
  const payload = options.payload || { cycle_info: { user_name: 'QA', cycle_day: 11, phase: 'Follicular phase',
    as_of_date: '2026-10-11', timezone: 'Asia/Kolkata', last_period_start: '2026-10-01', last_period_timezone: 'Asia/Kolkata', can_update_period: true } };
  function load(filename) {
    const module = { exports: {} };
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
    const requireStub = id => id === 'firebase/auth' ? { getAuth: () => auth } : load(path.resolve(path.dirname(filename), id + '.ts'));
    async function fetchStub(url, request) {
      calls.push({ url, request }); if (options.onFetch) await options.onFetch(auth, request);
      return { ok: options.status === undefined, status: options.status || 200, json: async () => payload };
    }
    new Function('exports', 'require', 'module', 'fetch', 'process', code)(module.exports, requireStub, module, fetchStub, { env: { EXPO_PUBLIC_API_URL: 'https://auvrajuly15.onrender.com' } });
    return module.exports;
  }
  return { ...load(path.join(__dirname, '../services/cycleCalendarService.ts')), ...load(path.join(__dirname, '../utils/cycleCalendar.ts')), auth, calls };
}

test('a reported start marks only that real date, never the first of every month or a made-up bleeding duration', () => {
  const { calendarObservation } = fixture();
  const data = { last_period_start: '2026-10-01', as_of_date: '2026-10-11', phase: 'Follicular phase' };
  assert.equal(calendarObservation('2026-10-01', data).reportedStart, true);
  assert.equal(calendarObservation('2026-10-02', data).reportedStart, false);
  assert.equal(calendarObservation('2026-11-01', data).reportedStart, false);
});
test('a phase estimate appears only on its actual snapshot date, never as a monthly forecast', () => {
  const { calendarObservation } = fixture();
  const data = { as_of_date: '2026-10-11', phase: 'Follicular phase' };
  assert.equal(calendarObservation('2026-10-11', data).phase, 'Follicular phase');
  assert.equal(calendarObservation('2026-10-12', data).phase, null);
  assert.equal(calendarObservation('2026-10-11', { phase: 'Follicular phase' }).phase, null);
});
test('January 31 navigates to February instead of skipping the month', () => {
  const { shiftCalendarMonth, calendarKey } = fixture();
  assert.equal(calendarKey(shiftCalendarMonth(new Date(2026, 0, 31), 1)), '2026-02-01');
  assert.equal(calendarKey(shiftCalendarMonth(new Date(2026, 0, 31), -1)), '2025-12-01');
});
test('date selection rejects invalid dates and future days using the server snapshot date', () => {
  const { canSavePeriodDate } = fixture();
  assert.equal(canSavePeriodDate('2026-10-11', '2026-10-10'), false);
  assert.equal(canSavePeriodDate('2026-02-29', '2026-10-10'), false);
  assert.equal(canSavePeriodDate('2024-02-29', '2026-10-10'), true);
});
test('older Render responses leave editing disabled and the reported date unknown', async () => {
  const f = fixture({ payload: { cycle_info: { user_name: 'QA', cycle_day: 11, phase: 'Follicular phase' } } });
  const data = await f.loadCycleCalendar(new AbortController().signal);
  assert.equal(data.can_update_period, false); assert.equal(data.last_period_start, null);
  assert.equal(f.calls[0].request.method, 'GET'); assert.ok(f.calls[0].url.endsWith('/cycle/phase'));
});
test('saving sends only the selected date to the authenticated account and requires a matching acknowledgement', async () => {
  const f = fixture(); const data = await f.savePeriodStart('2026-10-01', new AbortController().signal);
  assert.equal(data.last_period_start, '2026-10-01');
  const { request, url } = f.calls[0]; assert.ok(url.endsWith('/cycle/period')); assert.equal(request.method, 'PUT');
  assert.deepEqual(JSON.parse(request.body), { last_period_start: '2026-10-01' });
  assert.equal(request.headers.Authorization, 'Bearer fixture-token');
  await assert.rejects(f.savePeriodStart('2026-10-02', new AbortController().signal), /could not be confirmed/);
});
test('an unavailable edit endpoint cannot be reported as a successful save', async () => {
  const f = fixture({ status: 405 });
  await assert.rejects(f.savePeriodStart('2026-10-01', new AbortController().signal), /not available/);
});
test('switching account before the token resolves prevents both reads and writes', async () => {
  const f = fixture({ token: async auth => { auth.currentUser = { uid: 'two' }; return 'fixture-token'; } });
  await assert.rejects(f.savePeriodStart('2026-10-01', new AbortController().signal), /account changed/);
  assert.equal(f.calls.length, 0);
});
test('a response arriving after an account switch is discarded', async () => {
  const f = fixture({ onFetch: async auth => { auth.currentUser = { uid: 'two' }; } });
  await assert.rejects(f.loadCycleCalendar(new AbortController().signal), /account changed/);
});
test('closing the calendar cancels a pending authorization request', async () => {
  const f = fixture({ token: () => new Promise(() => {}) }); const controller = new AbortController();
  const pending = f.loadCycleCalendar(controller.signal); controller.abort();
  await assert.rejects(pending, /Cancelled/); assert.equal(f.calls.length, 0);
});
