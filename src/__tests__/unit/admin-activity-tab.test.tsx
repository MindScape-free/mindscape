import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { LogsTab } from '@/components/admin/LogsTab';
import type { ActivityCategory, AdminActivityLogEntry } from '@/lib/admin-utils';

const recent: AdminActivityLogEntry = {
  id: 'event-1', type: 'USER_LOGGED_IN', timestamp: new Date().toISOString(),
  details: 'Learner signed in', performedBy: 'learner-id-123456', targetId: 'learner-id-123456',
  metadata: { method: 'password', result: { success: true } },
};
const older: AdminActivityLogEntry = {
  id: 'event-2', type: 'MAP_CREATED', timestamp: '2020-01-01T10:30:00.000Z',
  details: 'A map was created', targetId: 'map-id-123456789',
};

function Feed({ refresh = jest.fn(), loading = false, entries = [recent, older] }: {
  refresh?: () => void; loading?: boolean; entries?: AdminActivityLogEntry[];
}) {
  const [filter, setFilter] = useState<ActivityCategory | 'all'>('all');
  return <LogsTab activityLogs={entries} isLogsLoading={loading} loadActivityLogs={refresh}
    logFilter={filter} setLogFilter={setFilter} />;
}

test('groups readable event cards, keeps timestamps semantic, and folds metadata by default', () => {
  render(<Feed />);
  const today = screen.getByRole('region', { name: 'Today' });
  const card = within(today).getByRole('article');
  expect(within(card).getByRole('heading', { name: 'User Logged In' })).toBeVisible();
  expect(within(card).getByText('Learner signed in')).toBeVisible();
  expect(card.querySelector('time')).toHaveAttribute('datetime', recent.timestamp);
  const disclosure = within(card).getByText('Event metadata').closest('details');
  expect(disclosure).not.toHaveAttribute('open');
  expect(disclosure).toHaveTextContent('password');
  expect(screen.getByRole('region', { name: 'Older' })).toHaveTextContent('A map was created');
  expect(screen.getByText('2 events')).toHaveAttribute('role', 'status');
});

test('filters event groups, updates the count, and preserves refresh', () => {
  const refresh = jest.fn();
  render(<Feed refresh={refresh} />);
  const filter = screen.getByRole('combobox', { name: 'Event category' });
  fireEvent.change(filter, { target: { value: 'auth' } });
  expect(screen.queryByRole('region', { name: 'Older' })).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Today' })).toBeVisible();
  fireEvent.change(filter, { target: { value: 'system' } });
  expect(screen.getByRole('status')).toHaveTextContent('0 events');
  expect(screen.getByText('No matching activity')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Refresh activity' }));
  expect(refresh).toHaveBeenCalledTimes(1);
});

test('copies the full ID and reports clipboard failure instead of false success', async () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const writeText = jest.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('denied'));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  try {
    render(<Feed />);
    const today = screen.getByRole('region', { name: 'Today' });
    expect(within(today).queryByRole('button', { name: 'Copy Target ID' })).not.toBeInTheDocument();
    fireEvent.click(within(today).getByRole('button', { name: 'Copy User ID' }));
    expect(await within(today).findByText('User ID copied')).toBeInTheDocument();
    expect(writeText).toHaveBeenNthCalledWith(1, recent.performedBy);
    const olderGroup = screen.getByRole('region', { name: 'Older' });
    fireEvent.click(within(olderGroup).getByRole('button', { name: 'Copy Target ID' }));
    expect(await within(olderGroup).findByText('Copy failed')).toBeVisible();
    expect(writeText).toHaveBeenNthCalledWith(2, older.targetId);
  } finally {
    if (original) Object.defineProperty(navigator, 'clipboard', original);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});

test('shows a loading state rather than an empty feed during the first fetch', () => {
  render(<Feed loading entries={[]} />);
  expect(screen.getByRole('status')).toHaveTextContent('Loading activity');
  expect(screen.getByRole('button', { name: 'Refreshing…' })).toBeDisabled();
  expect(screen.queryByText('No activity yet')).not.toBeInTheDocument();
});
