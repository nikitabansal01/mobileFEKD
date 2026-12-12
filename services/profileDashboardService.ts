import { getAuth } from 'firebase/auth';
import { cancellableInsightsToken, parseInsightsSection } from './personalInsightsService';
import type { ProfileSummaryResponse } from './personalizationService';

export interface ProfileDashboard {
  name: string;
  email: string;
  health: { concerns: string[]; diagnosis: string[]; top_concern: string | null; name?: string; diagnosis_options?: string[]; can_update_profile?: boolean } | null;
  personalization: ProfileSummaryResponse | null;
  activity: { total_completed: number; current_streak: number; longest_streak: number } | null;
  badges: Array<{ id: string; title: string; icon: string; claimed_at: string | null }> | null;
  unavailable: string[];
}

const object = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
const strings = (value: unknown): string[] => {
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) throw new Error('Invalid profile records');
  return [...new Set(value.map(item => item.trim()).filter(Boolean))];
};
export function parseProfileSection(key: string, value: unknown): any {
  if (key === 'cycle' && object(value) && object(value.cycle_info)) return value;
  if (key === 'health' && object(value)) return { concerns: strings(value.concerns), diagnosis: strings(value.diagnosis), top_concern: typeof value.top_concern === 'string' ? value.top_concern : null,
    ...(typeof value.name === 'string' ? { name: value.name } : {}),
    ...(value.diagnosis_options === undefined ? {} : { diagnosis_options: strings(value.diagnosis_options) }), can_update_profile: value.can_update_profile === true };
  if (key === 'activity') return parseInsightsSection('summary', value);
  if (key === 'personalization' && object(value) && Number.isFinite(value.profile_density) && value.profile_density >= 0 && value.profile_density <= 100 && Array.isArray(value.known_traits)) {
    if (value.known_traits.some((item: unknown) => !object(item) || typeof item.id !== 'string' || typeof item.label !== 'string')) throw new Error('Invalid profile traits');
    return value;
  }
  if (key === 'badges' && Array.isArray(value) && value.every(item => object(item) && ['id', 'title', 'icon'].every(field => typeof item[field] === 'string'))) return value;
  throw new Error('Invalid profile records');
}

export async function loadProfileDashboard(signal: AbortSignal): Promise<ProfileDashboard> {
  const user = getAuth().currentUser;
  const base = process.env.EXPO_PUBLIC_API_URL;
  if (!user || !base) throw new Error('Sign in to view your profile.');
  const token = await cancellableInsightsToken(user, signal);
  const checkIdentity = () => {
    if (signal.aborted) throw new Error('Cancelled');
    if (getAuth().currentUser?.uid !== user.uid) throw new Error('Your account changed.');
  };
  checkIdentity();
  const paths = { cycle: '/cycle/phase', health: '/users/profile/me', personalization: '/personalization/profile-summary', activity: '/insights/summary', badges: '/rewards/claimed' };
  const entries = Object.entries(paths);
  const results = await Promise.allSettled(entries.map(async ([key, path]) => {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener('abort', cancel, { once: true });
    const timeout = setTimeout(cancel, 12000);
    try {
      const response = await fetch(`${base}/api/v1${path}`, { signal: controller.signal, headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error('This profile section could not be loaded.');
      return parseProfileSection(key, await response.json());
    } finally { clearTimeout(timeout); signal.removeEventListener('abort', cancel); }
  }));
  checkIdentity();
  const data: any = { unavailable: [], name: user.displayName || '', email: user.email || '' };
  results.forEach((result, index) => {
    const key = entries[index][0];
    data[key] = result.status === 'fulfilled' ? result.value : null;
    if (result.status === 'rejected') data.unavailable.push(key);
  });
  const savedName = data.health?.name || data.cycle?.cycle_info?.user_name;
  data.name = (typeof savedName === 'string' ? savedName.trim() : '') || data.name;
  return data;
}

export async function saveProfileChanges(changes: { name?: string; top_concern?: string | null; diagnosis?: string[] }, signal: AbortSignal) {
  const user = getAuth().currentUser;
  const base = process.env.EXPO_PUBLIC_API_URL;
  if (!user || !base) throw new Error('Sign in to update your profile.');
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal.aborted) cancel();
  signal.addEventListener('abort', cancel, { once: true });
  const timeout = setTimeout(cancel, 45000);
  const check = () => {
    if (controller.signal.aborted) throw new Error('The request was interrupted. Reopen your profile to check the saved information.');
    if (getAuth().currentUser?.uid !== user.uid) throw new Error('Your account changed.');
  };
  try {
    const token = await cancellableInsightsToken(user, controller.signal); check();
    const response = await fetch(`${base}/api/v1/users/profile/me`, { method: 'PUT', signal: controller.signal,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(changes) });
    if (!response.ok) throw new Error([404, 405].includes(response.status) ? 'Profile editing is not available yet.' : 'Your profile could not be saved. Please try again.');
    const payload = await response.json(); check();
    const health = parseProfileSection('health', payload) as NonNullable<ProfileDashboard['health']>;
    if (typeof payload.name !== 'string' || (changes.name !== undefined && payload.name !== changes.name.trim())
      || (changes.top_concern !== undefined && health.top_concern !== changes.top_concern)
      || (changes.diagnosis !== undefined && (changes.diagnosis.length !== health.diagnosis.length || changes.diagnosis.some(value => !health.diagnosis.includes(value))))) {
      throw new Error('The saved changes could not be confirmed. Reopen your profile to check.');
    }
    return { name: payload.name, health };
  } finally { clearTimeout(timeout); signal.removeEventListener('abort', cancel); }
}
