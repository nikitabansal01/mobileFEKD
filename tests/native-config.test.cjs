const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateNativeConfig } = require('../scripts/check-native-config.cjs');
const configured = {
  EXPO_PUBLIC_API_URL: 'https://auvrajuly15.onrender.com',
  EXPO_PUBLIC_FIREBASE_API_KEY: 'fixture', EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'fixture',
  EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'fixture', EXPO_PUBLIC_FIREBASE_APP_ID: 'fixture',
};

test('packaged builds reject missing auth and a localhost API', () => {
  assert.equal(validateNativeConfig(configured, 'release').length, 0);
  assert.ok(validateNativeConfig({ ...configured, EXPO_PUBLIC_API_URL: 'http://localhost:8000' }, 'qa').length);
  assert.ok(validateNativeConfig({ ...configured, EXPO_PUBLIC_FIREBASE_API_KEY: '' }, 'release').length);
});
test('test billing is restricted to the debuggable QA build', () => {
  const testEnv = { ...configured, EXPO_PUBLIC_BILLING_MODE: 'test', EXPO_PUBLIC_REVENUECAT_TEST_KEY: 'test_fixture' };
  assert.equal(validateNativeConfig(testEnv, 'qa').length, 0);
  assert.ok(validateNativeConfig(testEnv, 'release').length);
  assert.ok(validateNativeConfig({ ...testEnv, EXPO_PUBLIC_BILLING_MODE: 'off' }, 'release').length);
  assert.ok(validateNativeConfig({ ...testEnv, EXPO_PUBLIC_REVENUECAT_TEST_KEY: 'goog_fixture' }, 'qa').length);
});
test('live billing requires the Android public key and real policy URLs', () => {
  const live = { ...configured, EXPO_PUBLIC_BILLING_MODE: 'live', EXPO_PUBLIC_REVENUECAT_ANDROID_KEY: 'goog_fixture', EXPO_PUBLIC_TERMS_URL: 'https://example.com/terms', EXPO_PUBLIC_PRIVACY_URL: 'https://example.com/privacy' };
  assert.equal(validateNativeConfig(live, 'release').length, 0);
  assert.ok(validateNativeConfig({ ...live, EXPO_PUBLIC_REVENUECAT_ANDROID_KEY: 'sk_fixture' }, 'release').length);
  assert.ok(validateNativeConfig({ ...live, EXPO_PUBLIC_TERMS_URL: 'file:///terms' }, 'release').length);
});
