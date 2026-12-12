import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { getAuth } from 'firebase/auth';
import { Platform } from 'react-native';

export interface RoutineReminder { enabled: boolean; hour: number; minute: number }
const DEFAULT: RoutineReminder = { enabled: false, hour: 20, minute: 0 };
const DAILY_ID = 'auvra-daily-routine';
const PREVIEW_ID = 'auvra-routine-preview';
const CHANNEL = 'auvra-routine';
const key = (uid: string) => `auvra:routine-reminder:${uid}`;
let queue: Promise<unknown> = Promise.resolve();
const serialize = <T>(work: () => Promise<T>): Promise<T> => {
  const task = queue.then(work, work);
  queue = task.catch(() => undefined);
  return task;
};
const active = (uid: string) => getAuth().currentUser?.uid === uid;
const content = { title: 'A moment for you', body: 'Your Auvra routine is here whenever you are ready.', sound: false as const };

if (Platform.OS !== 'web') Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }) });

export async function getRoutineReminder(uid: string): Promise<RoutineReminder> {
  const raw = await AsyncStorage.getItem(key(uid));
  if (!raw) return { ...DEFAULT };
  try {
    const value = JSON.parse(raw);
    if (typeof value.enabled === 'boolean' && Number.isInteger(value.hour) && value.hour >= 0 && value.hour <= 23 && Number.isInteger(value.minute) && value.minute >= 0 && value.minute <= 59) return value;
  } catch { /* Invalid local settings stay off. */ }
  return { ...DEFAULT };
}

export async function getRoutineReminderStatus(uid: string): Promise<RoutineReminder> {
  const settings = await getRoutineReminder(uid);
  const granted = Platform.OS !== 'web' && (await Notifications.getPermissionsAsync()).granted;
  if (!active(uid)) throw new Error('Your account changed.');
  return { ...settings, enabled: settings.enabled && granted };
}

async function allowed(request: boolean) {
  if (Platform.OS === 'web') throw new Error('Daily reminders are available in the iPhone and Android app.');
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Daily routine', importance: Notifications.AndroidImportance.DEFAULT, sound: null });
  const permission = await Notifications.getPermissionsAsync();
  if (permission.granted) return true;
  if (!request || !permission.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

async function cancelOwnReminders() {
  await Notifications.cancelScheduledNotificationAsync(DAILY_ID);
  await Notifications.cancelScheduledNotificationAsync(PREVIEW_ID);
  await Notifications.dismissNotificationAsync(DAILY_ID);
  await Notifications.dismissNotificationAsync(PREVIEW_ID);
}
async function schedule(settings: RoutineReminder) {
  await Notifications.scheduleNotificationAsync({ identifier: DAILY_ID, content,
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: settings.hour, minute: settings.minute, channelId: CHANNEL } });
}

/** No push token, server registration or location data is collected. */
export function setRoutineReminder(uid: string, settings: RoutineReminder) {
  return serialize(async () => {
    if (!active(uid)) throw new Error('Your account changed.');
    if (!Number.isInteger(settings.hour) || settings.hour < 0 || settings.hour > 23 || !Number.isInteger(settings.minute) || settings.minute < 0 || settings.minute > 59) throw new Error('Choose a valid reminder time.');
    if (settings.enabled && !await allowed(true)) throw new Error('Notifications are off in your phone settings.');
    if (!active(uid)) throw new Error('Your account changed.');
    await cancelOwnReminders();
    try {
      if (settings.enabled) await schedule(settings);
      if (!active(uid)) throw new Error('Your account changed.');
      await AsyncStorage.setItem(key(uid), JSON.stringify(settings));
    } catch (error) {
      await cancelOwnReminders();
      throw error;
    }
    return settings;
  });
}

/** Restore only the signed-in account's preference; never prompt on launch. */
export function syncRoutineReminder() {
  return serialize(async () => {
    if (Platform.OS === 'web') return;
    await cancelOwnReminders();
    const uid = getAuth().currentUser?.uid;
    if (!uid) return;
    const settings = await getRoutineReminder(uid);
    if (settings.enabled && await allowed(false) && active(uid)) await schedule(settings);
    if (!active(uid)) await cancelOwnReminders();
  });
}

export function previewRoutineReminder(uid: string) {
  return serialize(async () => {
    if (!active(uid)) throw new Error('Your account changed.');
    if (!await allowed(true)) throw new Error('Notifications are off in your phone settings.');
    if (!active(uid)) throw new Error('Your account changed.');
    await Notifications.cancelScheduledNotificationAsync(PREVIEW_ID);
    await Notifications.scheduleNotificationAsync({ identifier: PREVIEW_ID, content,
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: CHANNEL } });
    if (!active(uid)) await cancelOwnReminders();
  });
}
