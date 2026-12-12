const path = require('node:path');

function validateNativeConfig(env, variant) {
  const errors = [];
  const mode = env.EXPO_PUBLIC_BILLING_MODE || 'off';
  if (!['off', 'test', 'live'].includes(mode)) errors.push('EXPO_PUBLIC_BILLING_MODE must be off, test, or live');
  if ((env.EXPO_PUBLIC_API_URL || '').replace(/\/$/, '') !== 'https://auvrajuly15.onrender.com') {
    errors.push('EXPO_PUBLIC_API_URL must point to the verified AUVRA Render backend');
  }
  for (const field of ['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'APP_ID']) {
    if (!env[`EXPO_PUBLIC_FIREBASE_${field}`]?.trim()) errors.push(`EXPO_PUBLIC_FIREBASE_${field} is required`);
  }
  if (variant === 'release') {
    if (mode === 'test' || Object.entries(env).some(([key, value]) => key.startsWith('EXPO_PUBLIC_REVENUECAT_') && value?.startsWith('test_'))) {
      errors.push('RevenueCat Test Store requires the qa build; test keys cannot ship in release');
    }
  } else if (variant !== 'qa') {
    errors.push('Expected qa or release build variant');
  }
  if (mode === 'test' && !env.EXPO_PUBLIC_REVENUECAT_TEST_KEY?.startsWith('test_')) {
    errors.push('Test billing requires a public RevenueCat Test Store key');
  }
  if (mode === 'live') {
    if (!env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY?.startsWith('goog_')) errors.push('Live Android billing requires a public Google RevenueCat key');
    for (const field of ['TERMS_URL', 'PRIVACY_URL']) {
      try {
        if (new URL(env[`EXPO_PUBLIC_${field}`]).protocol !== 'https:') throw new Error();
      } catch {
        errors.push(`EXPO_PUBLIC_${field} must be a published HTTPS policy URL`);
      }
    }
  }
  return errors;
}

if (require.main === module) {
  const root = path.resolve(__dirname, '..');
  const expoEnv = require(require.resolve('@expo/env', { paths: [require.resolve('expo/package.json')] }));
  expoEnv.loadProjectEnv(root, { mode: process.env.NODE_ENV || 'production', silent: true });
  const errors = validateNativeConfig(process.env, process.argv[2]);
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else {
    console.log(`AUVRA ${process.argv[2]} configuration verified (no values printed)`);
  }
}

module.exports = { validateNativeConfig };
