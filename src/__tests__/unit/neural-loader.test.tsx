/** @jest-environment jsdom */
import { act, render, screen } from '@testing-library/react';
import { NeuralLoader } from '@/components/loading/neural-loader';

jest.mock('@/components/icons', () => ({ Icons: { logo: () => null } }));

it('shows an elapsed clock but only changes the title when a real stage changes', () => {
  jest.useFakeTimers();
  try {
    const { rerender, unmount } = render(<NeuralLoader stage="link" />);
    expect(screen.getByRole('heading', { name: 'Reading your link' })).toBeTruthy();
    act(() => jest.advanceTimersByTime(24000));
    expect(screen.getByText('0:24 elapsed')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Reading your link' })).toBeTruthy();
    expect(screen.queryByText(/\d+%/)).toBeNull();
    rerender(<NeuralLoader stage="drafting" />);
    expect(screen.getByRole('heading', { name: 'Generating your mind map' })).toBeTruthy();
    unmount();
  } finally {
    jest.useRealTimers();
  }
});
