import React, { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { UsersTab } from '@/components/admin/UsersTab';

const users = Array.from({ length: 61 }, (_, index) => ({
  id: String(index + 1),
  displayName: `Member ${index + 1}`,
  email: `member${index + 1}@example.test`,
  createdAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
  isAdmin: index === 60,
}));

function Directory({ onSelect = jest.fn(), onOpen = jest.fn(), entries = users, testEntries }: {
  onSelect?: jest.Mock;
  onOpen?: jest.Mock;
  entries?: typeof users;
  testEntries?: Array<(typeof users)[number] & { isTestAccount: boolean }>;
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState('latest');
  return <UsersTab searchTerm={searchTerm} setSearchTerm={setSearchTerm}
    sortBy={sortBy} setSortBy={setSortBy}
    filteredUsers={entries} testUsers={testEntries}
    isLoading={false} setSelectedUser={onSelect} setIsUserDetailOpen={onOpen} />;
}

test('keeps a large directory in the card grid and reaches the final account', () => {
  const select = jest.fn();
  const open = jest.fn();
  render(<Directory onSelect={select} onOpen={open} />);
  const admin = screen.getByRole('button', { name: 'View details for Member 61' });
  expect(within(admin).getByText('Admin')).toBeVisible();
  expect(screen.getAllByRole('listitem')).toHaveLength(20);
  expect(screen.getByText('Showing 1–20 of 61 users')).toBeVisible();
  for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByText('Showing 61–61 of 61 users')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'View details for Member 1' }));
  expect(select).toHaveBeenCalledWith(users[0]);
  expect(open).toHaveBeenCalledWith(true);
});

test('applies sort changes and resets the page on search', () => {
  render(<Directory entries={[users[2], ...users.slice(3), users[0], users[1]]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'oldest' } });
  expect(within(screen.getAllByRole('listitem')[0]).getByRole('button', { name: 'View details for Member 1' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search users' }), { target: { value: 'Member 61' } });
  expect(screen.getByText('Showing 1–1 of 1 user')).toBeVisible();
  expect(screen.getByRole('button', { name: 'View details for Member 61' })).toBeVisible();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search users' }), { target: { value: 'Nobody' } });
  expect(screen.getByText('No matching users')).toBeVisible();
});

test('offers a separate test directory and keeps its accounts out of the registered total', () => {
  render(<Directory entries={users.slice(0, 2)} testEntries={[
    { ...users[2], displayName: 'Phase 19 Test', email: 'phase19-test@example.com', isTestAccount: true },
  ]} />);
  expect(screen.getByRole('button', { name: 'Registered (2)' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('button', { name: 'View details for Phase 19 Test' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Test accounts (1)' }));
  const card = screen.getByRole('button', { name: 'View details for Phase 19 Test' });
  expect(within(card).getByText('Test account')).toBeVisible();
  expect(within(card).getByRole('group', { name: 'Learning stats' })).toBeVisible();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search users' }), { target: { value: 'phase19-test@example.com' } });
  expect(card).toBeVisible();
  expect(screen.queryByRole('button', { name: 'View details for Member 1' })).not.toBeInTheDocument();
});


test('keeps both dates in the final card row without study or recorded activity copy', () => {
  const entry = {
    ...users[0],
    createdAt: '2026-04-20T10:00:00.000Z',
    statistics: { lastActiveDate: '2026-12-15', totalStudyTimeMinutes: 65 },
  };
  render(<Directory entries={[entry]} />);
  const card = screen.getByRole('button', { name: 'View details for Member 1' });
  const dates = within(card).getByRole('group', { name: 'Account dates' });
  expect(dates).toBe(card.lastElementChild);
  expect(dates).toHaveTextContent('Account created 20 Apr 2026');
  expect(dates).toHaveTextContent('Last active 15 Dec 2026');
  expect(card).not.toHaveTextContent(/studied|recorded activity/i);
});

test('does not invent a date when last activity is unavailable', () => {
  const entry = { ...users[0], lastActive: 'invalid', statistics: { lastActiveDate: null } };
  render(<Directory entries={[entry]} />);
  const card = screen.getByRole('button', { name: 'View details for Member 1' });
  const dates = within(card).getByRole('group', { name: 'Account dates' });
  expect(dates).toHaveTextContent('Last active Not available');
});
