const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const monthly = { identifier: '$rc_monthly', product: { identifier: 'auvra.pro.monthly', priceString: '$20.00', subscriptionPeriod: 'P1M' } };
const ready = { configured: true, purchases_enabled: true, is_pro: false, entitlement_id: 'auvra_pro' };

function load({ expoGo = false, environment = {}, response } = {}) {
  const calls = [];
  const auth = { currentUser: { uid: 'qa-one', getIdToken: async () => 'fictional-token' } };
  let configured = false;
  let sdkUser = 'qa-old';
  const sdk = {
    LOG_LEVEL: { WARN: 'warn' },
    PURCHASES_ERROR_CODE: { PURCHASE_CANCELLED_ERROR: 'cancelled', PAYMENT_PENDING_ERROR: 'pending' },
    setLogLevel: async () => {},
    isConfigured: async () => configured,
    configure: options => { calls.push(['configure', options.appUserID]); configured = true; sdkUser = options.appUserID; },
    getAppUserID: async () => sdkUser,
    logIn: async uid => { calls.push(['login', uid]); sdkUser = uid; },
    getOfferings: async () => ({ current: { availablePackages: [monthly] } }),
    getCustomerInfo: async () => ({ entitlements: { active: {} }, activeSubscriptions: [] }),
    purchasePackage: async () => { calls.push(['purchase']); return {}; },
    restorePurchases: async () => { calls.push(['restore']); return { entitlements: { active: { auvra_pro: {} } } }; },
    showManageSubscriptions: async () => {},
  };
  const deps = {
    'expo-constants': { __esModule: true, default: { executionEnvironment: expoGo ? 'storeClient' : 'standalone' }, ExecutionEnvironment: { StoreClient: 'storeClient' } },
    'firebase/auth': { getAuth: () => auth },
    'react-native': { Platform: { OS: 'android' }, Linking: { openURL: async () => {} } },
    'react-native-purchases': { __esModule: true, default: sdk },
  };
  const env = { EXPO_PUBLIC_API_URL: 'https://auvrajuly15.onrender.com', EXPO_PUBLIC_BILLING_MODE: 'live',
    EXPO_PUBLIC_REVENUECAT_ANDROID_KEY: 'goog_fictional_public_key',
    EXPO_PUBLIC_TERMS_URL: 'https://www.hormoneinsight.ai/terms',
    EXPO_PUBLIC_PRIVACY_URL: 'https://www.hormoneinsight.ai/privacy', ...environment };
  let requestCount = 0;
  const fetchStub = async (url, options) => {
    assert.equal(url, 'https://auvrajuly15.onrender.com/api/v1/billing/status');
    assert.equal(options.headers.Authorization, 'Bearer fictional-token');
    requestCount++;
    return response ? response(requestCount) : { status: 200, ok: true, json: async () => ready };
  };
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../services/billingService.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  new Function('exports', 'require', 'module', 'process', 'fetch', code)(module.exports,
    name => { assert.ok(name in deps, `Unexpected dependency ${name}`); return deps[name]; }, module, { env }, fetchStub);
  return { service: new module.exports.BillingService(), calls, auth, sdk, env,
    setConfiguredUser: uid => { configured = true; sdkUser = uid; } };
}

test('an older backend cannot authorize a charge or initialize the billing SDK', async () => {
  const { service, calls } = load({ response: () => ({ status: 404, ok: false }) });
  assert.equal((await service.getPaywallState()).available, false);
  await assert.rejects(service.purchase(monthly), /not available yet/);
  assert.deepEqual(calls, []);
});

test('Expo Go preview cannot be mistaken for a real purchase', async () => {
  const { service, calls } = load({ expoGo: true });
  assert.equal((await service.getPaywallState()).available, false);
  await assert.rejects(service.purchase(monthly), /not available yet/);
  assert.deepEqual(calls, []);
});

test('test mode refuses a live store key and requires explicit server test permission', async () => {
  const { service, calls } = load({ environment: { EXPO_PUBLIC_BILLING_MODE: 'test', EXPO_PUBLIC_REVENUECAT_TEST_KEY: 'goog_fictional_public_key' } });
  await assert.rejects(service.purchase(monthly), /not available yet/);
  assert.deepEqual(calls, []);
  const denied = load({ environment: { EXPO_PUBLIC_BILLING_MODE: 'test', EXPO_PUBLIC_REVENUECAT_TEST_KEY: 'test_fictional_key' } });
  await assert.rejects(denied.service.purchase(monthly), /not available yet/);
  assert.deepEqual(denied.calls, []);
});

test('missing legal links prevent checkout even with available store products', async () => {
  const { service, calls } = load({ environment: { EXPO_PUBLIC_PRIVACY_URL: '' } });
  const state = await service.getPaywallState();
  assert.equal(state.packages[0].product.priceString, '$20.00');
  assert.equal(state.available, false);
  await assert.rejects(service.purchase(monthly), /not available yet/);
  assert.equal(calls.some(call => call[0] === 'purchase'), false);
});

test('an already-active account is not charged again', async () => {
  const { service, calls } = load({ response: () => ({ status: 200, ok: true, json: async () => ({ ...ready, is_pro: true }) }) });
  assert.deepEqual(await service.purchase(monthly), { status: 'active', isPro: true });
  assert.deepEqual(calls, []);
});

test('receipt completion waits for server verification before granting Pro', async () => {
  const { service, calls } = load();
  assert.deepEqual(await service.purchase(monthly), { status: 'pending', isPro: false });
  assert.equal(calls.filter(call => call[0] === 'purchase').length, 1);
  assert.equal((await service.purchase(monthly)).status, 'pending');
  assert.equal(calls.filter(call => call[0] === 'purchase').length, 1);
});

test('a cancelled store purchase is a normal cancelled result', async () => {
  const { service, sdk } = load();
  sdk.purchasePackage = async () => { throw { code: 'cancelled' }; };
  assert.deepEqual(await service.purchase(monthly), { status: 'cancelled', isPro: false });
});

test('purchase and restore use the signed-in Firebase identity and server result', async () => {
  const { service, calls, setConfiguredUser } = load({ response: count => ({ status: 200, ok: true, json: async () => ({ ...ready, is_pro: count > 1 }) }) });
  setConfiguredUser('qa-old');
  assert.deepEqual(await service.restore(), { status: 'active', isPro: true });
  assert.deepEqual(calls, [['login', 'qa-one'], ['restore']]);
});

test('an account change during a purchase cannot grant the new account access', async () => {
  const { service, sdk, auth } = load();
  sdk.purchasePackage = async () => { auth.currentUser = { uid: 'qa-two' }; return {}; };
  assert.deepEqual(await service.purchase(monthly), { status: 'pending', isPro: false });
});

test('duplicate taps cannot start concurrent purchase operations', async () => {
  const { service, sdk } = load();
  let finish;
  sdk.purchasePackage = () => new Promise(resolve => { finish = resolve; });
  const first = service.purchase(monthly);
  for (let attempt = 0; attempt < 100 && !finish; attempt++) await new Promise(resolve => setImmediate(resolve));
  assert.ok(finish, 'The test purchase should have started');
  await assert.rejects(service.purchase(monthly), /already in progress/);
  finish({});
  assert.equal((await first).status, 'pending');
});
