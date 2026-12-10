import { formatAdminUserLoginDates } from '@/lib/admin-user-login-dates';

const base = {
  account_created_at: '2026-10-28T18:40:00Z',
  first_sign_in_at: null,
  earliest_recorded_sign_in_at: '2026-10-28T19:40:00Z',
  last_sign_in_at: '2026-12-09T21:00:00Z',
};

it('uses Auth to show both calendar dates in the admin time zone', () => {
  expect(formatAdminUserLoginDates(base, 'Asia/Kolkata')).toEqual({
    joined: '29 Oct 2026', lastActive: '10 Dec 2026', earliestRecorded: null,
  });
});

it('labels pruned history without treating a later login as the first', () => {
  expect(formatAdminUserLoginDates({ ...base, earliest_recorded_sign_in_at: '2026-11-01T02:00:00Z' }, 'Asia/Kolkata')).toEqual({
    joined: 'Not recorded', lastActive: '10 Dec 2026', earliestRecorded: '01 Nov 2026',
  });
});

it('uses the stored first sign-in, even if registration happened earlier', () => {
  expect(formatAdminUserLoginDates({ ...base, first_sign_in_at: '2026-11-01T02:00:00Z' }, 'Asia/Kolkata').joined)
    .toBe('01 Nov 2026');
});

it('does not invent dates for missing or invalid Auth data', () => {
  expect(formatAdminUserLoginDates({ ...base, earliest_recorded_sign_in_at: 'invalid', last_sign_in_at: null }, 'UTC')).toEqual({
    joined: 'Not recorded', lastActive: 'Not recorded', earliestRecorded: null,
  });
});
