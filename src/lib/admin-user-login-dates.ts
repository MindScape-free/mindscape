export interface AdminUserLoginDates {
  account_created_at: string | null;
  first_sign_in_at: string | null;
  earliest_recorded_sign_in_at: string | null;
  last_sign_in_at: string | null;
}

function parseTimestamp(value?: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

export function formatAdminUserLoginDates(data?: AdminUserLoginDates | null, timeZone?: string) {
  const formatter = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone });
  const created = parseTimestamp(data?.account_created_at);
  const recordedFirst = parseTimestamp(data?.first_sign_in_at);
  const earliest = parseTimestamp(data?.earliest_recorded_sign_in_at);
  const latest = parseTimestamp(data?.last_sign_in_at);
  const sameDay = created && earliest && earliest >= created && formatter.format(created) === formatter.format(earliest);

  // Existing history proves the first calendar day if the account was
  // created and at least one sign-in occurred on that same day.
  const joined = recordedFirst ?? (sameDay ? earliest : null);
  return {
    joined: joined ? formatter.format(joined) : 'Not recorded',
    lastActive: latest ? formatter.format(latest) : 'Not recorded',
    earliestRecorded: !joined && earliest ? formatter.format(earliest) : null,
  };
}
