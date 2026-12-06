// Device adapter for local reminders. Enable AFTER `npx expo install expo-notifications` (Expo picks the SDK-compatible version), then move it to src/lib/ and call
// syncReminders() after sign-in, after the schedule view loads, and when the app returns to the foreground.
// NOT COMPILED OR TESTED in this package (the package could not be installed offline). The planning logic it uses (src/utils/reminders.ts) IS unit-tested.
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { planReminders, type ShiftEntry } from '../src/utils/reminders';

const PREFIX = 'asb-reminder-';
export async function syncReminders(entries: ShiftEntry[], texts: { checkIn: string; checkOut: string; title: string }, remindersEnabled: boolean): Promise<number> {
  // `remindersEnabled` comes from the user's saved preference (parsePrefs(rpc_get_notification_preferences) -> remindersAllowed). When off, every scheduled reminder is cancelled and none is planned.
  if (!remindersEnabled) { for (const n of await Notifications.getAllScheduledNotificationsAsync()) if (n.identifier.startsWith(PREFIX)) await Notifications.cancelScheduledNotificationAsync(n.identifier); return 0; }
  const perm = await Notifications.getPermissionsAsync();
  if (perm.status !== 'granted' && !(await Notifications.requestPermissionsAsync()).granted) return 0;
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('attendance', { name: 'Attendance reminders', importance: Notifications.AndroidImportance.HIGH });
  for (const n of await Notifications.getAllScheduledNotificationsAsync()) if (n.identifier.startsWith(PREFIX)) await Notifications.cancelScheduledNotificationAsync(n.identifier);
  const plan = planReminders(entries, { now: new Date() });
  for (const r of plan) {
    await Notifications.scheduleNotificationAsync({
      identifier: PREFIX + r.id, content: { title: texts.title, body: r.kind === 'check_in' ? texts.checkIn : texts.checkOut },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: 'attendance' },
    });
  }
  return plan.length;
}
