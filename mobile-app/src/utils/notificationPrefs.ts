/** Notification preferences as returned by rpc_get_notification_preferences. Optional categories are user-controlled; mandatory ones are always on and cannot be changed. */
export type NotificationPrefs = { attendanceReminders: boolean; mandatory: string[] };
export const DEFAULT_PREFS: NotificationPrefs = { attendanceReminders: true, mandatory: ['security_alerts', 'account_notices'] };
/** Missing / malformed data falls back to the safe defaults (reminders on, mandatory list intact). The mandatory list is never taken from client state. */
export function parsePrefs(data: unknown): NotificationPrefs {
  const d = data as { optional?: { attendance_reminders?: unknown }; mandatory?: unknown } | null;
  const v = d?.optional?.attendance_reminders;
  return { attendanceReminders: typeof v === 'boolean' ? v : true, mandatory: Array.isArray(d?.mandatory) && d.mandatory.every((x) => typeof x === 'string') ? (d.mandatory as string[]) : DEFAULT_PREFS.mandatory };
}
/** Local reminders are scheduled only while the optional category is enabled (used by the reminder adapter). */
export const remindersAllowed = (p: NotificationPrefs): boolean => p.attendanceReminders === true;
