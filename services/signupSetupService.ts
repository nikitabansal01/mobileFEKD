import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAuth } from 'firebase/auth';
import { cancellableInsightsToken } from './personalInsightsService';

type SetupStatus = 'pending' | 'failed' | 'linked' | 'recovered';
export interface SignupSetup {
  status: SetupStatus;
  sessionId: string | null;
  reason?: 'missing' | 'expired' | 'network' | 'rejected';
}
const key = (uid: string) => `auvra_setup_v1:${uid}`;
const running = new Map<string, Promise<SignupSetup>>();
const identity = (uid: string) => {
  if (getAuth().currentUser?.uid !== uid) throw new Error('Your account changed. Sign in again to continue.');
};

export async function getSignupSetup(uid: string): Promise<SignupSetup | null> {
  const raw = await AsyncStorage.getItem(key(uid));
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (!['pending', 'failed', 'linked', 'recovered'].includes(value.status)
      || (value.sessionId !== null && typeof value.sessionId !== 'string')) throw new Error('Invalid setup state');
    return value;
  } catch { return { status: 'failed', sessionId: null, reason: 'missing' }; }
}

export async function beginSignupSetup(uid: string): Promise<SignupSetup> {
  identity(uid);
  const state: SignupSetup = { status: 'pending', sessionId: await AsyncStorage.getItem('session_id') };
  identity(uid);
  await AsyncStorage.setItem(key(uid), JSON.stringify(state));
  await AsyncStorage.setItem('session_link_complete', 'pending');
  return state;
}

export async function postAuthDestination(uid: string): Promise<'SignupLoadingScreen' | 'MainScreenTabs'> {
  identity(uid);
  const state = await getSignupSetup(uid);
  identity(uid);
  if (state) return state.status === 'pending' || state.status === 'failed' ? 'SignupLoadingScreen' : 'MainScreenTabs';
  // Older installations have no local setup marker. Only a successful owned
  // server read may identify an incomplete account; an outage is not proof.
  const user = getAuth().currentUser;
  if (user?.uid === uid) {
    try {
      if (!await hasSavedSetup(user)) {
        await beginSignupSetup(uid);
        return 'SignupLoadingScreen';
      }
    } catch { /* Keep the established returning-user path when unavailable. */ }
  }
  identity(uid);
  return 'MainScreenTabs';
}

async function request(user: { uid: string; getIdToken(): Promise<string> }, path: string, body?: unknown) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    identity(user.uid);
    const base = process.env.EXPO_PUBLIC_API_URL;
    if (!base) throw new Error('The app connection is unavailable.');
    const token = await cancellableInsightsToken(user, controller.signal);
    identity(user.uid);
    if (controller.signal.aborted) throw new Error('The request timed out.');
    const response = await fetch(`${base}/api/v1/questions/${path}`, {
      method: body === undefined ? 'GET' : 'POST', signal: controller.signal,
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const payload = response.ok ? await response.json() : null;
    identity(user.uid);
    if (controller.signal.aborted) throw new Error('The request timed out.');
    return { ok: response.ok, status: response.status, payload };
  } finally { clearTimeout(timeout); }
}

async function link(user: { uid: string; email?: string | null; displayName?: string | null; getIdToken(): Promise<string> }) {
  identity(user.uid);
  const previous = await getSignupSetup(user.uid) || await beginSignupSetup(user.uid);
  if (previous.status === 'linked' || previous.status === 'recovered') return previous;
  let state: SignupSetup = { status: 'pending', sessionId: previous.sessionId };
  await AsyncStorage.setItem(key(user.uid), JSON.stringify(state));
  identity(user.uid);
  await AsyncStorage.setItem('session_link_complete', 'pending');
  try {
    if (!state.sessionId) {
      state = { ...state, status: 'failed', reason: 'missing' };
    } else {
      const name = await AsyncStorage.getItem('userName');
      const focus = await AsyncStorage.getItem('lifestyle_focus');
      const response = await request(user, `sessions/${encodeURIComponent(state.sessionId)}/link`, {
        user_profile: { name: name || user.displayName || '', email: user.email || '' },
        current_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        lifestyle_focus: focus ? JSON.parse(focus) : null,
      });
      if (response.ok && response.payload?.message === 'Session linked successfully and deleted') {
        state = { ...state, status: 'linked' };
      } else {
        state = { ...state, status: 'failed', reason: response.status === 404 ? 'expired' : 'rejected' };
      }
    }
  } catch {
    state = { ...state, status: 'failed', reason: 'network' };
  }
  identity(user.uid);
  // Preserve the survey ID and answers on every failed/ambiguous response.
  await AsyncStorage.setItem(key(user.uid), JSON.stringify(state));
  identity(user.uid);
  await AsyncStorage.setItem('session_link_complete', state.status === 'linked' ? 'true' : 'failed');
  if (state.status === 'linked') await AsyncStorage.multiRemove(['userName', 'lifestyle_focus']);
  return state;
}

export function completeSignupSetup(user: Parameters<typeof link>[0]): Promise<SignupSetup> {
  const existing = running.get(user.uid);
  if (existing) return existing;
  const operation = link(user).finally(() => { if (running.get(user.uid) === operation) running.delete(user.uid); });
  running.set(user.uid, operation);
  return operation;
}

export async function hasSavedSetup(user: Parameters<typeof link>[0]): Promise<boolean> {
  const response = await request(user, 'setup/status');
  if (!response.ok || typeof response.payload?.has_profile !== 'boolean' || typeof response.payload?.has_answers !== 'boolean') {
    throw new Error('Your saved setup could not be checked. Please try again.');
  }
  return response.payload.has_profile && response.payload.has_answers;
}

export async function continueWithSavedSetup(user: Parameters<typeof link>[0]): Promise<void> {
  if (!await hasSavedSetup(user)) throw new Error('Finish your health questions before continuing.');
  identity(user.uid);
  const previous = await getSignupSetup(user.uid);
  await AsyncStorage.setItem(key(user.uid), JSON.stringify({ status: 'recovered', sessionId: previous?.sessionId || null }));
  identity(user.uid);
  await AsyncStorage.setItem('session_link_complete', 'true');
}
