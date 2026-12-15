import { fireEvent, render, screen, within } from '@testing-library/react';
import { FeedbackCards } from '@/components/feedback/FeedbackCards';
import type { Feedback } from '@/types/feedback';

jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ supabase: null }) }));

test('admin feedback filters reports and opens the existing details dialog', () => {
  const report = {
    id: 'report-fixture', title: 'Map cards overlap',
    description: 'Cards overlap at narrow viewport widths.',
    type: 'BUG', priority: 'MEDIUM', status: 'OPEN',
    createdAt: '2026-12-15T09:00:00Z', updatedAt: '2026-12-15T09:00:00Z',
  } as Feedback;
  render(<FeedbackCards adminLayout data={[report]} adminUserId="test-admin" onRefresh={jest.fn()} isLoading={false} />);
  const status = screen.getByRole('combobox', { name: 'Filter feedback by status' });
  fireEvent.change(status, { target: { value: 'RESOLVED' } });
  expect(screen.getByText('No matching feedback')).toBeVisible();
  fireEvent.change(status, { target: { value: 'OPEN' } });
  fireEvent.click(screen.getByRole('button', { name: 'View feedback: Map cards overlap' }));
  expect(within(screen.getByRole('dialog')).getByRole('heading', { name: 'Map cards overlap' })).toBeVisible();
});
