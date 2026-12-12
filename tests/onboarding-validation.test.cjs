const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

// Load the actual TypeScript helpers using the project's existing compiler.
function loadHelper(name) {
  const file = path.join(__dirname, '..', 'utils', name + '.ts');
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const module = { exports: {} };
  const localRequire = (id) => id.startsWith('./') ? loadHelper(id.slice(2)) : require(id);
  new Function('exports', 'require', 'module', code)(module.exports, localRequire, module);
  return module.exports;
}

const { parseCalendarDate, isCalendarDateWithinBounds } = loadHelper('calendarDate');
const { isQuestionAnswered } = loadHelper('onboardingValidation');
const today = new Date(2026, 9, 10, 12);

test('stored dates remain on the same local calendar day', () => {
  for (const input of ['10/01/2026', '2026-10-01']) {
    const date = parseCalendarDate(input);
    assert.deepEqual([date.getFullYear(), date.getMonth(), date.getDate()], [2026, 9, 1]);
  }
});

test('impossible dates cannot be normalized into an answer', () => {
  for (const input of ['02/30/2026', '2026-02-29', '13/01/2026', '10/00/2026', '', null, undefined]) {
    assert.equal(parseCalendarDate(input), undefined);
  }
  assert.equal(parseCalendarDate('02/29/2024').getDate(), 29);
});

test('date bounds include the whole boundary day', () => {
  assert.equal(isCalendarDateWithinBounds(new Date(2026, 9, 10, 23, 59), undefined, today), true);
  assert.equal(isCalendarDateWithinBounds(new Date(2026, 9, 11), undefined, today), false);
  assert.equal(isCalendarDateWithinBounds(new Date(2026, 0, 1), new Date(2026, 0, 1, 18)), true);
  assert.equal(isCalendarDateWithinBounds(new Date(2025, 11, 31), new Date(2026, 0, 1)), false);
  assert.equal(isCalendarDateWithinBounds(new Date('invalid')), false);
});

test('a period answer must be past or today, or explicitly unknown', () => {
  const question = { key: 'lastPeriodDate', inputType: 'date', notSureText: "I'm not sure" };
  for (const input of ['10/31/2026', '02/30/2026', '', undefined]) {
    assert.equal(isQuestionAnswered(question, input, today), false);
  }
  for (const input of ['10/01/2026', '10/10/2026', null]) {
    assert.equal(isQuestionAnswered(question, input, today), true);
  }
});

test('all lifestyle inputs are required despite their heading styling', () => {
  const questions = ['workoutIntensity', 'sleepDuration', 'stressLevel'].map(key => ({
    key, inputType: 'single-choice', isSubheading: true,
  }));
  const answers = { workoutIntensity: 'Moderate', sleepDuration: '7-8 hours' };
  assert.equal(questions.every(q => isQuestionAnswered(q, answers[q.key], today)), false);
  answers.stressLevel = 'Moderate';
  assert.equal(questions.every(q => isQuestionAnswered(q, answers[q.key], today)), true);
  assert.equal(isQuestionAnswered(questions[2], null, today), false);
});

test('optional concern groups and explicit unknown choices keep working', () => {
  assert.equal(isQuestionAnswered({ key: 'birthControl', inputType: 'multiple-choice', isSubheading: true }, undefined), true);
  assert.equal(isQuestionAnswered({ key: 'periodDescription', inputType: 'single-choice', notSureText: "I'm not sure" }, null), true);
  assert.equal(isQuestionAnswered({ key: 'name', inputType: 'text' }, '   '), false);
  assert.equal(isQuestionAnswered({ key: 'age', inputType: 'number' }, 28), true);
  assert.equal(isQuestionAnswered({ key: 'age', inputType: 'number' }, Infinity), false);
});
