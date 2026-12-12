const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function loadService(platform = 'ios') {
  const plain = new Map();
  const secure = new Map();
  let secureWriteFails = false;
  const auth = { currentUser: null };
  const deps = {
    '@react-native-async-storage/async-storage': {
      getItem: async key => plain.get(key) ?? null,
      setItem: async (key, value) => { plain.set(key, value); },
      removeItem: async key => { plain.delete(key); },
    },
    'expo-secure-store': {
      getItemAsync: async key => secure.get(key) ?? null,
      setItemAsync: async (key, value) => {
        if (secureWriteFails) throw new Error('unavailable');
        secure.set(key, value);
      },
      deleteItemAsync: async key => { secure.delete(key); },
    },
    'react-native': { Platform: { OS: platform } },
    'firebase/auth': { signOut: async () => { auth.currentUser = null; } },
    '@/config/firebase': { auth, signInWithEmail: async () => { throw new Error('Unexpected sign-in'); } },
    './sessionService': { clearSession: async () => {} },
  };
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../services/authService.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  const requireStub = key => {
    assert.ok(key in deps, `Unexpected dependency ${key}`);
    return deps[key];
  };
  new Function('exports', 'require', 'module', 'console', code)(module.exports, requireStub, module, {
    log() {}, error() {},
  });
  return { service: module.exports.default, plain, secure, auth, failWrite: () => { secureWriteFails = true; } };
}

test('native remember me uses secure storage and never a plaintext password', async () => {
  const { service, plain, secure } = loadService();
  await service.saveCredentials('qa@example.com', 'fictional-test-password', true);
  assert.equal(plain.has('auth_saved_password'), false);
  assert.equal(secure.get('auth_saved_password'), 'fictional-test-password');
  assert.deepEqual(await service.getSavedCredentials(), { email: 'qa@example.com', password: 'fictional-test-password' });
});

test('web remembers email without persisting a reusable password', async () => {
  const { service, plain, secure } = loadService('web');
  await service.saveCredentials('qa@example.com', 'fictional-test-password', true);
  assert.equal(plain.has('auth_saved_password'), false);
  assert.equal(secure.size, 0);
  assert.equal(await service.getSavedCredentials(), null);
  assert.equal(await service.getSavedEmail(), 'qa@example.com');
});

test('an old plaintext password is removed even with an active Firebase session', async () => {
  const { service, plain, auth } = loadService();
  plain.set('auth_saved_password', 'old-test-password');
  auth.currentUser = { uid: 'qa-user' };
  assert.equal((await service.attemptAutoLogin()).success, true);
  assert.equal(plain.has('auth_saved_password'), false);
});

test('failed secure storage does not fall back to plaintext or report remember me enabled', async () => {
  const { service, plain, failWrite } = loadService();
  plain.set('auth_saved_password', 'old-test-password');
  failWrite();
  await service.saveCredentials('qa@example.com', 'fictional-test-password', true);
  assert.equal(plain.has('auth_saved_password'), false);
  assert.equal(await service.isRememberMeEnabled(), false);
});

test('disabling remember me removes both old and secure passwords', async () => {
  const { service, plain, secure } = loadService();
  await service.saveCredentials('qa@example.com', 'fictional-test-password', true);
  await service.saveCredentials('qa@example.com', 'fictional-test-password', false);
  assert.equal(plain.has('auth_saved_password'), false);
  assert.equal(secure.size, 0);
  assert.equal(await service.getSavedCredentials(), null);
});

test('explicit logout clears the secure password and preserves only the remembered email', async () => {
  const { service, plain, secure } = loadService();
  await service.saveCredentials('qa@example.com', 'fictional-test-password', true);
  await service.setLoggedIn('qa-user');
  await service.logout();
  assert.equal(secure.size, 0);
  assert.equal(plain.has('auth_saved_password'), false);
  assert.equal(plain.has('auth_is_logged_in'), false);
  assert.equal(await service.getSavedEmail(), 'qa@example.com');
});
