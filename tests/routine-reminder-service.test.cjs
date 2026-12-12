const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function fixture(options = {}) {
  const storage = new Map(Object.entries(options.storage || {}));
  const auth = { currentUser: { uid: 'one' } }; const scheduled = new Map(); const calls = [];
  const notifications = {
    AndroidImportance: { DEFAULT: 3 }, SchedulableTriggerInputTypes: { DAILY: 'daily', TIME_INTERVAL: 'timeInterval' },
    setNotificationHandler() {},
    setNotificationChannelAsync: async () => {},
    getPermissionsAsync: async () => ({ granted: options.granted !== false, canAskAgain: true }),
    requestPermissionsAsync: async () => { calls.push('permission'); if (options.permission) return options.permission(auth); return { granted: false }; },
    scheduleNotificationAsync: async value => { if (options.schedule) await options.schedule(value, auth); scheduled.set(value.identifier, value); calls.push('schedule'); return value.identifier; },
    cancelScheduledNotificationAsync: async id => { scheduled.delete(id); calls.push('cancel:' + id); },
    dismissNotificationAsync: async () => {},
  };
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../services/routineReminderService.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const requireStub = id => id.includes('async-storage') ? { default: { getItem: async key => storage.get(key) || null, setItem: async (key, value) => { if (options.storeFails) throw Error('storage failed'); storage.set(key, value); } } }
    : id === 'expo-notifications' ? notifications : id === 'firebase/auth' ? { getAuth: () => auth } : { Platform: { OS: 'android' } };
  new Function('exports', 'require', 'module', code)(module.exports, requireStub, module);
  return { ...module.exports, storage, auth, scheduled, calls };
}
const enabled = { enabled: true, hour: 20, minute: 0 };

test('an enabled reminder persists for the current account and schedules generic local content', async () => {
  const f = fixture(); await f.setRoutineReminder('one', enabled);
  assert.deepEqual(JSON.parse(f.storage.get('auvra:routine-reminder:one')), enabled);
  const reminder = f.scheduled.get('auvra-daily-routine'); assert.equal(reminder.trigger.hour, 20);
  assert.equal(JSON.stringify(reminder.content).includes('one'), false);
});
test('denied notification permission never saves an enabled preference or schedules anything', async () => {
  const f = fixture({ granted: false }); await assert.rejects(f.setRoutineReminder('one', enabled), /phone settings/);
  assert.equal(f.scheduled.size, 0); assert.equal(f.storage.size, 0);
});
test('signing out cancels Auvras reminders and a different account cannot inherit the setting', async () => {
  const f = fixture(); await f.setRoutineReminder('one', enabled); f.auth.currentUser = null; await f.syncRoutineReminder();
  assert.equal(f.scheduled.size, 0); f.auth.currentUser = { uid: 'two' }; await f.syncRoutineReminder();
  assert.equal(f.scheduled.size, 0); assert.equal((await f.getRoutineReminder('one')).enabled, true);
});
test('account change during the permission prompt prevents scheduling for the old account', async () => {
  const f = fixture({ granted: false, permission: async auth => { auth.currentUser = { uid: 'two' }; return { granted: true }; } });
  await assert.rejects(f.setRoutineReminder('one', enabled), /account changed/); assert.equal(f.scheduled.size, 0); assert.equal(f.storage.size, 0);
});
test('storage failure after scheduling removes the notification instead of leaving a hidden enabled reminder', async () => {
  const f = fixture({ storeFails: true }); await assert.rejects(f.setRoutineReminder('one', enabled), /storage failed/);
  assert.equal(f.scheduled.size, 0);
});
test('turning a reminder off does not request permission and cancels previews too', async () => {
  const f = fixture(); await f.previewRoutineReminder('one'); await f.setRoutineReminder('one', { ...enabled, enabled: false });
  assert.equal(f.scheduled.size, 0); assert.equal(f.calls.includes('permission'), false);
});
test('revoking OS permission displays the saved reminder as off without prompting at startup', async () => {
  const f = fixture({ granted: false, storage: { 'auvra:routine-reminder:one': JSON.stringify(enabled) } });
  assert.equal((await f.getRoutineReminderStatus('one')).enabled, false); await f.syncRoutineReminder();
  assert.equal(f.scheduled.size, 0); assert.equal(f.calls.includes('permission'), false);
});
test('concurrent time changes serialize so the last accepted preference matches the scheduled reminder', async () => {
  const f = fixture(); await Promise.all([f.setRoutineReminder('one', enabled), f.setRoutineReminder('one', { ...enabled, hour: 9 })]);
  assert.equal(f.scheduled.get('auvra-daily-routine').trigger.hour, 9);
  assert.equal(JSON.parse(f.storage.get('auvra:routine-reminder:one')).hour, 9);
});
