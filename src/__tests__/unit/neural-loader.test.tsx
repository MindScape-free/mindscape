/** @jest-environment jsdom */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import CanvasLoading from '@/app/canvas/loading';
import { NeuralLoader } from '@/components/loading/neural-loader';

it('does not show a separate loader while the Canvas route opens', () => {
  const { container } = render(<CanvasLoading />);
  expect(container).toBeEmptyDOMElement();
});

it('starts expanded at the bottom and collapses in place without resetting time or logs', () => {
  jest.useFakeTimers();
  const onStop = jest.fn();
  try {
    const { rerender } = render(<NeuralLoader stage="preparing" topic="Redmi note 14 pro" onStop={onStop} />);
    const dock = screen.getByRole('region', { name: 'Live generation progress' });
    const toggle = within(dock).getByRole('button', { name: 'Steps & Log' });
    expect(within(dock).getByRole('status')).toHaveTextContent('Prepare request');
    expect(screen.queryByLabelText('MindScape Neural Engine')).not.toBeInTheDocument();
    expect(within(dock).queryByText(/0 branches/)).not.toBeInTheDocument();
    expect(dock).toHaveAttribute('data-live-canvas-dock');
    expect(dock).toHaveClass('fixed', 'inset-x-0', 'w-[min(94vw,54rem)]');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('list', { name: 'Generation workflow steps' })).toBeVisible();
    expect(screen.getByText('Preparing the request for Redmi note 14 pro.')).toBeVisible();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: 'Generation workflow steps' })).not.toBeInTheDocument();
    fireEvent.click(toggle);
    toggle.focus();
    act(() => jest.advanceTimersByTime(12_000));

    rerender(<NeuralLoader stage="cache" completedStages={['preparing']} onStop={onStop} />);
    expect(within(dock).getByRole('status')).toHaveTextContent('Check cache');
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(within(dock).getByText('0:12')).toBeInTheDocument();

    act(() => jest.advanceTimersByTime(46_000));
    rerender(<NeuralLoader
      stage="drafting"
      compact
      completedStages={['preparing', 'cache']}
      partial={{ branches: [{ name: 'Inner Planets', categoryCount: 1, conceptCount: 1 }], totalConcepts: 1 }}
      events={[{ id: 'fallback', timestamp: 1000, kind: 'provider_failed', message: 'Primary model unavailable' }]}
      onStop={onStop}
    />);
    expect(screen.getByRole('region', { name: 'Live generation progress' })).toBe(dock);
    expect(within(dock).getByText('1 branch · 1 concept')).toBeInTheDocument();
    expect(within(dock).getByLabelText('Elapsed time 0:58')).toHaveTextContent('0:58');
    expect(within(dock).getByRole('status')).toHaveTextContent('Switching to backup provider');
    expect(dock).toHaveAttribute('data-live-canvas-dock');
    expect(dock).toHaveClass('fixed', 'inset-x-0', 'w-[min(94vw,42rem)]');
    expect(dock.className).not.toMatch(/translate-y/);
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(within(dock).queryByRole('list', { name: 'Generation event log' })).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(within(dock).getByText('Primary model unavailable')).toBeVisible();
    expect(dock).toHaveClass('fixed', 'w-[min(94vw,54rem)]');
    expect(within(dock).queryByText('Save to Library')).not.toBeInTheDocument();
    expect(within(dock).queryByRole('button', { name: 'Stop generation' })).not.toBeInTheDocument();
    act(() => jest.advanceTimersByTime(2_000));
    fireEvent.click(within(dock).getByRole('button', { name: 'Stop generation' }));
    expect(onStop).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});

it('uses the same card with honest steps when opening an existing map', () => {
  render(<NeuralLoader isOpeningSavedMap />);
  const steps = screen.getByRole('list', { name: 'Generation workflow steps' });
  expect(within(steps).getAllByRole('listitem')).toHaveLength(1);
  expect(steps).toHaveTextContent('Open workspace');
  expect(steps).not.toHaveTextContent('Generate mind map');
});
