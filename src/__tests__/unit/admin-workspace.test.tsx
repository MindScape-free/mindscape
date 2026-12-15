import React, { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { AdminDock, AdminSectionHeading } from '@/components/admin/AdminWorkspace';
import { LogsTab } from '@/components/admin/LogsTab';
import type { AdminTab } from '@/types/admin';

test('keeps all five admin areas accessible from the same dock', () => {
  const exit = jest.fn();
  function Workspace() {
    const [tab, setTab] = useState<AdminTab>('dashboard');
    return <><AdminSectionHeading active={tab} /><AdminDock active={tab} onChange={setTab} onExit={exit} /></>;
  }
  render(<Workspace />);
  const dock = screen.getByRole('navigation', { name: 'Admin sections' });
  for (const name of ['Overview', 'Users', 'Activity', 'Agents', 'Feedback']) {
    const button = within(dock).getByRole('button', { name });
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { name })).toBeVisible();
  }
  fireEvent.click(within(dock).getByRole('button', { name: 'Exit admin' }));
  expect(exit).toHaveBeenCalledTimes(1);
});

test('activity keeps category selection and refresh accessible', () => {
  const refresh = jest.fn();
  function Activity() {
    const [category, setCategory] = useState<'all' | 'users'>('all');
    return <LogsTab activityLogs={[]} isLogsLoading={false} loadActivityLogs={refresh}
      logFilter={category} setLogFilter={value => { if (value === 'all' || value === 'users') setCategory(value); }} />;
  }
  render(<Activity />);
  expect(screen.getByText('No activity yet')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Event category'), { target: { value: 'users' } });
  expect(screen.getByText('No matching activity')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Refresh activity' }));
  expect(refresh).toHaveBeenCalledTimes(1);
});

test('keeps the selected page heading and its refresh action in one admin toolbar', () => {
  const refresh = jest.fn();
  render(<AdminSectionHeading active="dashboard" actions={<button onClick={refresh}>Refresh</button>} />);
  const banner = screen.getByRole('banner', { name: 'MindScape Admin' });
  expect(within(banner).getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  fireEvent.click(within(banner).getByRole('button', { name: 'Refresh' }));
  expect(refresh).toHaveBeenCalledTimes(1);
});
