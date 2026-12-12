const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(name, directory = path.join(__dirname, '../utils')) {
  const filename = path.resolve(directory, name + '.ts');
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const actual = { exports: {} };
  new Function('exports', 'require', 'module', code)(actual.exports, id => load(id, path.dirname(filename)), actual);
  return actual.exports;
}
const { severityRecords, severitySummary, questRecords, concernOptions, checkinRecords,
  recordedFactors, availableInsightMonths, severityGeometry } = load('insightRecords');

test('ratings stay scoped to the selected concern and calendar month', () => {
  const rows = [
    { date: '2026-10-11', concern: 'Adult Acne', severity: 3 },
    { date: '2026-09-30', concern: 'Adult Acne', severity: 7 },
    { date: '2026-10-04', concern: 'Fatigue', severity: 8 },
    { date: '2026-10-01', concern: 'adult acne', severity: 5 },
  ];
  assert.deepEqual(severityRecords(rows, 'Adult Acne', '2026-10').map(r => r.severity), [5, 3]);
});

test('missing, invalid and out-of-range ratings never become plotted zeroes', () => {
  const rows = [null, 0, 10, 3.5, '3'].map(severity => ({ date: '2026-10-11', concern: 'Acne', severity }));
  rows.push({ date: '2026-02-30', concern: 'Acne', severity: 3 });
  assert.deepEqual(severityRecords(rows, 'Acne', '2026-10'), []);
  assert.deepEqual(severityRecords(null, 'Acne', '2026-10'), []);
});

test('one rating does not invent a before/after improvement', () => {
  assert.match(severitySummary([{ date: '2026-10-11', severity: 3 }]), /One self-reported rating: 3\/9/);
  assert.match(severitySummary([]), /No severity ratings recorded/);
});

test('quest counts keep real zero completions and reject inconsistent totals', () => {
  const quests = questRecords({
    insulin: { total: 2, completed: 0 },
    androgens: { total: 2, completed: 1 },
    invalid: { total: 2, completed: 3 },
    empty: { total: 0, completed: 0 },
  });
  assert.deepEqual(quests.map(q => [q.title, q.progress, q.total]), [['Insulin', 0, 2], ['Androgens', 1, 2]]);
  assert.deepEqual(questRecords(undefined), []);
  assert.deepEqual(questRecords({ broken: null }), []);
});

test('concern choices retain recorded history, normalize aliases and keep an unnamed concern distinct', () => {
  const options = concernOptions({ top_concern: 'Adult Acne', concerns: ['adult_acne', 'Fatigue', 'None of the above'] }, [
    { date: '2026-10-11', concern: null, severity: 3 }, { date: '2026-09-11', concern: 'Bloating', severity: 5 },
  ]);
  assert.deepEqual(options, ['Adult Acne', 'Fatigue', 'Unspecified concern', 'Bloating']);
});

test('the same check-in cannot double the count and future records do not enter the current snapshot', () => {
  const row = { id: 'one', date: '2026-10-11', concern: 'Adult Acne', severity: 3 };
  const rows = [row, { ...row }, { ...row, id: 'future', date: '2026-10-31' }];
  assert.equal(checkinRecords(rows, 'adult_acne', '2026-10', '2026-10-11').length, 1);
});

test('factor history uses the selected records and never depends on wellbeing being filled', () => {
  const rows = [
    { id: 'one', date: '2026-10-11', concern: 'Adult Acne', severity: 3, wellbeing: null,
      factors_positive: ['Improved sleep', 'improved_sleep'], factors_negative: [] },
    { id: 'two', date: '2026-10-04', concern: 'Adult Acne', severity: 4,
      factors_positive: [], factors_negative: ['Improved sleep'] },
    { id: 'other', date: '2026-10-04', concern: 'Fatigue', factors_positive: ['Caffeine'], factors_negative: [] },
  ];
  const result = recordedFactors(checkinRecords(rows, 'Adult Acne', '2026-10'));
  assert.equal(result.detailsAvailable, true);
  assert.deepEqual(result.mentions, [{ key: 'improved sleep', label: 'Improved sleep', helpful: 1, difficult: 1, checkins: 2 }]);
  assert.equal(recordedFactors([{ date: '2026-10-11' }]).detailsAvailable, false);
});

test('empty recent months remain selectable without inventing records', () => {
  const months = availableInsightMonths([{ date: '2024-01-15' }, { date: '2027-01-01' }], '2026-10-11');
  assert.equal(months[0], '2026-10');
  assert.ok(months.includes('2026-09') && months.includes('2024-01'));
  assert.equal(months.includes('2027-01'), false);
  assert.deepEqual(severityRecords([], 'Acne', '2026-09'), []);
});

test('chart spacing reflects actual calendar gaps, including leap February, and uses the 1–9 scale', () => {
  const points = severityGeometry([
    { date: '2024-02-01', severity: 1 }, { date: '2024-02-08', severity: 5 }, { date: '2024-02-29', severity: 9 },
  ], '2024-02', 332);
  assert.deepEqual(points.map(point => [point.x, point.y]), [[30, 146], [100, 79], [310, 12]]);
  const single = severityGeometry([{ date: '2026-10-11', severity: 3 }], '2026-10', 332);
  assert.equal(single.length, 1);
  assert.ok(Number.isFinite(single[0].x) && Number.isFinite(single[0].y));
});

test('the existing cycle illustration and day marker share exactly 28 days of dimensionless data', () => {
  const { EDUCATIONAL_CYCLE_DATA, ILLUSTRATIVE_CYCLE_DAYS, illustrativeHormoneValue } = load('illustrativeCycle');
  assert.equal(ILLUSTRATIVE_CYCLE_DAYS, 28);
  for (const series of Object.values(EDUCATIONAL_CYCLE_DATA)) assert.equal(series.length, 56);
  assert.equal(illustrativeHormoneValue(29, 'estrogen'), null);
  assert.equal(illustrativeHormoneValue(0, 'estrogen'), null);
  const values = EDUCATIONAL_CYCLE_DATA.estrogen;
  assert.equal(illustrativeHormoneValue(11, 'estrogen'), (values[20].value + values[21].value) / 2);
});
