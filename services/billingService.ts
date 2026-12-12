import Constants, { ExecutionEnvironment } from 'expo-constants';
import { getAuth } from 'firebase/auth';
import { Linking, Platform } from 'react-native';
import Purchases, { PurchasesPackage } from 'react-native-purchases';

interface ServerStatus {
  configured: boolean;
  purchases_enabled: boolean;
  is_pro: boolean;
  entitlement_id: string;
  test_purchases_enabled?: boolean;
}

export interface BillingState {
  packages: PurchasesPackage[];
  isPro: boolean | null;
  available: boolean;
  message: string | null;
  isTest: boolean;
  pending: boolean;
}

export type BillingResult = { status: 'active' | 'pending' | 'cancelled' | 'inactive'; isPro: boolean };

export function billingPeriod(period: string | null): string {
  const labels: Record<string, string> = { P1W: 'week', P1M: 'month', P3M: '3 months', P6M: '6 months', P1Y: 'year' };
  return labels[period || ''] || 'billing period';
}

export const billingLegalLinks = {
  terms: process.env.EXPO_PUBLIC_TERMS_URL || '',
  privacy: process.env.EXPO_PUBLIC_PRIVACY_URL || '',
};
const legalReady = () => Object.values(billingLegalLinks).every(url => /^https:\/\//.test(url));
const isTestMode = () => process.env.EXPO_PUBLIC_BILLING_MODE === 'test';
const checkoutAllowed = (server: ServerStatus) => isTestMode() ? server.test_purchases_enabled === true : server.purchases_enabled;
const unavailable = 'Auvra Pro subscriptions are not available yet. You can continue using your free features.';

export class BillingService {
  private identityTask: Promise<void> = Promise.resolve();
  private operationInFlight = false;
  private pendingUsers = new Set<string>();

  private sdkKey(): string | null {
    if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
        !['ios', 'android'].includes(Platform.OS)) return null;
    const mode = process.env.EXPO_PUBLIC_BILLING_MODE || 'off';
    const key = mode === 'test' ? process.env.EXPO_PUBLIC_REVENUECAT_TEST_KEY : mode === 'live'
      ? (Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY)
      : null;
    // Test mode uses only RevenueCat's no-charge Test Store, never a live store key.
    if (!key) return null;
    if (mode === 'test') return key.startsWith('test_') ? key : null;
    return key.startsWith(Platform.OS === 'ios' ? 'appl_' : 'goog_') ? key : null;
  }

  private async serverStatus(): Promise<ServerStatus> {
    const user = getAuth().currentUser;
    const base = process.env.EXPO_PUBLIC_API_URL;
    if (!user || !base) throw new Error('Sign in to view your subscription.');
    const token = await user.getIdToken();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(`${base}/api/v1/billing/status`, {
        signal: controller.signal, headers: { Authorization: `Bearer ${token}` },
      });
      if (getAuth().currentUser?.uid !== user.uid) throw new Error('Your account changed. Please try again.');
      // Older Render versions do not expose billing yet. They cannot authorize checkout.
      if (response.status === 404) return { configured: false, purchases_enabled: false, test_purchases_enabled: false, is_pro: false, entitlement_id: 'auvra_pro' };
      if (!response.ok) throw new Error('Subscription status is temporarily unavailable.');
      const status = await response.json();
      if (getAuth().currentUser?.uid !== user.uid) throw new Error('Your account changed. Please try again.');
      if (typeof status.configured !== 'boolean' || typeof status.purchases_enabled !== 'boolean' || typeof status.is_pro !== 'boolean') {
        throw new Error('Subscription status is temporarily unavailable.');
      }
      return status;
    } finally { clearTimeout(timer); }
  }

  private async configureForUser(uid: string): Promise<void> {
    const key = this.sdkKey();
    if (!key) throw new Error(unavailable);
    this.identityTask = this.identityTask.catch(() => {}).then(async () => {
      if (getAuth().currentUser?.uid !== uid) throw new Error('Your account changed. Please try again.');
      await Purchases.setLogLevel(Purchases.LOG_LEVEL.WARN);
      if (!await Purchases.isConfigured()) Purchases.configure({ apiKey: key, appUserID: uid });
      else if (await Purchases.getAppUserID() !== uid) await Purchases.logIn(uid);
    });
    await this.identityTask;
  }

  async getPaywallState(): Promise<BillingState> {
    const isTest = process.env.EXPO_PUBLIC_BILLING_MODE === 'test';
    try {
      const uid = getAuth().currentUser?.uid;
      if (!uid) throw new Error('Sign in to view Auvra Pro.');
      const server = await this.serverStatus();
      if (server.is_pro) this.pendingUsers.delete(uid);
      if (this.operationInFlight) return { packages: [], isPro: server.is_pro, available: false, message: 'A purchase or restore is in progress.', isTest, pending: this.pendingUsers.has(uid) };
      if (!server.configured || !this.sdkKey()) return { packages: [], isPro: server.is_pro, available: false, message: unavailable, isTest, pending: false };
      await this.configureForUser(uid);
      const [offerings, info] = await Promise.all([Purchases.getOfferings(), Purchases.getCustomerInfo()]);
      if (getAuth().currentUser?.uid !== uid) throw new Error('Your account changed. Please try again.');
      const packages = (offerings.current?.availablePackages || []).filter(item =>
        !!item.product.priceString && /^P(?:1W|1M|3M|6M|1Y)$/.test(item.product.subscriptionPeriod || '')
      );
      const storeActive = !!info.entitlements.active[server.entitlement_id] || packages.some(item => info.activeSubscriptions.includes(item.product.identifier));
      const pending = !server.is_pro && (this.pendingUsers.has(uid) || storeActive);
      const available = checkoutAllowed(server) && (isTestMode() || legalReady()) && packages.length > 0 && !pending;
      return { packages, isPro: server.is_pro, available, message: pending ? 'Your purchase is pending activation. Check again shortly.' : available ? null : unavailable, isTest, pending };
    } catch {
      return { packages: [], isPro: null, available: false, message: 'Could not load subscriptions. Please try again.', isTest, pending: false };
    }
  }

  async purchase(item: PurchasesPackage): Promise<BillingResult> {
    if (this.operationInFlight) throw new Error('A purchase or restore is already in progress.');
    this.operationInFlight = true;
    try {
      const uid = getAuth().currentUser?.uid;
      if (!uid) throw new Error('Sign in to subscribe.');
      const server = await this.serverStatus();
      if (server.is_pro) { this.pendingUsers.delete(uid); return { status: 'active', isPro: true }; }
      if (!server.configured || !checkoutAllowed(server) || (!isTestMode() && !legalReady()) || !this.sdkKey()) throw new Error(unavailable);
      await this.configureForUser(uid);
      if (getAuth().currentUser?.uid !== uid) throw new Error('Your account changed. Please try again.');
      const info = await Purchases.getCustomerInfo();
      if (getAuth().currentUser?.uid !== uid) throw new Error('Your account changed. Please try again.');
      if (this.pendingUsers.has(uid) || info.entitlements.active[server.entitlement_id] || info.activeSubscriptions.includes(item.product.identifier)) {
        this.pendingUsers.add(uid);
        return { status: 'pending', isPro: false };
      }
      try { await Purchases.purchasePackage(item); }
      catch (error: any) {
        if (error?.code === Purchases.PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR || error?.userCancelled) return { status: 'cancelled', isPro: false };
        if (error?.code === Purchases.PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) { this.pendingUsers.add(uid); return { status: 'pending', isPro: false }; }
        throw new Error('The purchase could not be completed. Please try again.');
      }
      if (getAuth().currentUser?.uid !== uid) return { status: 'pending', isPro: false };
      this.pendingUsers.add(uid);
      // A receipt may take time to reach the server. Never invite another charge
      // or unlock protected features merely because the local SDK finished.
      try {
        const verified = await this.serverStatus();
        if (verified.is_pro) this.pendingUsers.delete(uid);
        return { status: verified.is_pro ? 'active' : 'pending', isPro: verified.is_pro };
      } catch { return { status: 'pending', isPro: false }; }
    } finally { this.operationInFlight = false; }
  }

  async restore(): Promise<BillingResult> {
    if (this.operationInFlight) throw new Error('A purchase or restore is already in progress.');
    this.operationInFlight = true;
    try {
      const uid = getAuth().currentUser?.uid;
      const server = await this.serverStatus();
      if (!uid || !server.configured || !this.sdkKey()) throw new Error(unavailable);
      await this.configureForUser(uid);
      const info = await Purchases.restorePurchases();
      if (getAuth().currentUser?.uid !== uid) throw new Error('Your account changed. Please try again.');
      const verified = await this.serverStatus();
      return { status: verified.is_pro ? 'active' : info.entitlements.active[server.entitlement_id] ? 'pending' : 'inactive', isPro: verified.is_pro };
    } catch (error: any) {
      if (error?.code === Purchases.PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR || error?.userCancelled) return { status: 'cancelled', isPro: false };
      throw new Error('Could not restore purchases. Please try again when subscriptions are available.');
    } finally { this.operationInFlight = false; }
  }

  async manage(): Promise<void> {
    if (this.operationInFlight) throw new Error('A purchase or restore is already in progress.');
    const uid = getAuth().currentUser?.uid;
    if (!uid) throw new Error('Sign in to manage your subscription.');
    if (Platform.OS === 'ios') await Linking.openURL('https://apps.apple.com/account/subscriptions');
    else await Linking.openURL('https://play.google.com/store/account/subscriptions?package=com.auvra.health');
  }
}

export const billingService = new BillingService();
