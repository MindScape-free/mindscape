import { fireEvent, render, screen } from '@testing-library/react';
import { FeedbackClient } from '@/app/feedback/FeedbackClient';

const mockLimit = jest.fn();

jest.mock('@/lib/auth-context', () => {
  const supabase = {
    from: () => ({ select: () => ({ order: () => ({ limit: mockLimit }) }) }),
  };
  return { useAuth: () => ({ user: null, supabase }) };
});
jest.mock('@/components/feedback/FeedbackForm', () => ({ FeedbackForm: () => null }));
jest.mock('@/components/faq-section', () => ({ FAQSection: () => null }));
jest.mock('@/components/feedback/FeedbackCards', () => ({
  FeedbackCards: ({ isLoading, data }: { isLoading: boolean; data: unknown[] }) =>
    isLoading ? <p>Loading test feedback</p> : <p>{data.length} feedback entries</p>,
}));

beforeEach(() => mockLimit.mockReset());

it('shows a failure separately from an empty list, then recovers on retry', async () => {
  mockLimit
    .mockResolvedValueOnce({ data: null, error: { message: 'mock offline' } })
    .mockResolvedValueOnce({ data: [], error: null });
  render(<FeedbackClient />);

  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load community feedback');
  expect(screen.queryByText('0 feedback entries')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('0 feedback entries')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(mockLimit).toHaveBeenCalledTimes(2);
});

it('handles a rejected query and recovers with actual entries', async () => {
  mockLimit
    .mockRejectedValueOnce(new Error('mock offline'))
    .mockResolvedValueOnce({ data: [{ id: 'test-feedback' }], error: null });
  render(<FeedbackClient />);
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('1 feedback entries')).toBeInTheDocument();
});
