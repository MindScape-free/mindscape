/** @jest-environment jsdom */
import { act, render, screen } from '@testing-library/react';
import { ThinkingStatus } from '@/components/chat/thinking-status';

describe('ThinkingStatus', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders live status text and ticks the elapsed timer', () => {
    const { unmount } = render(<ThinkingStatus label="Reading context…" />);
    expect(screen.getByRole('status')).toHaveTextContent('Reading context…');
    expect(screen.getByLabelText('Elapsed time 0:00')).toHaveTextContent('0:00');

    act(() => {
      jest.advanceTimersByTime(12_000);
    });
    expect(screen.getByLabelText('Elapsed time 0:12')).toHaveTextContent('0:12');

    act(() => {
      jest.advanceTimersByTime(53_000);
    });
    expect(screen.getByLabelText('Elapsed time 1:05')).toHaveTextContent('1:05');

    unmount();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('uses default Thinking… label', () => {
    render(<ThinkingStatus />);
    expect(screen.getByRole('status')).toHaveTextContent('Thinking…');
  });
});
