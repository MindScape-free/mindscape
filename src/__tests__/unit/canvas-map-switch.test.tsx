import { act, renderHook, render, screen } from '@testing-library/react';
import { useCanvasMapSwitch } from '@/hooks/use-canvas-map-switch';
import { MapSwitchIndicator } from '@/components/mind-map/map-switch-indicator';

it('keeps loading until the requested map is active and briefly confirms its title and level', () => {
    jest.useFakeTimers();
    try {
        const hook = renderHook(({ id, topic }) => useCanvasMapSwitch(id, topic), { initialProps: { id: 'main', topic: 'Main map' } });
        act(() => { hook.result.current.begin({ id: 'child', kind: 'Sub-map', depth: 2, topic: 'Dust grains' }); });
        const panel = render(<MapSwitchIndicator notice={hook.result.current.notice} />);
        expect(screen.getByRole('status')).toHaveTextContent('Opening sub-map');
        expect(screen.getByRole('status')).toHaveTextContent('Dust grains');
        hook.rerender({ id: 'child', topic: 'Dust Grains' });
        panel.rerender(<MapSwitchIndicator notice={hook.result.current.notice} />);
        expect(screen.getByRole('status')).toHaveTextContent('Sub-map · Level 2');
        expect(screen.getByRole('status')).toHaveTextContent('Dust Grains');
        act(() => jest.advanceTimersByTime(2800));
        expect(hook.result.current.notice).toBeNull();
    } finally {
        jest.useRealTimers();
    }
});

it('preserves the latest target when a prior request fails and announces a return to the main map', () => {
    const hook = renderHook(({ id }) => useCanvasMapSwitch(id), { initialProps: { id: 'child' } });
    act(() => {
        const previous = hook.result.current.begin({ id: 'sibling', kind: 'Sub-map' });
        hook.result.current.begin({ id: 'main', kind: 'Main map' });
        hook.result.current.cancel(previous);
        expect(hook.result.current.isCurrent(previous)).toBe(false);
    });
    expect(hook.result.current.notice).toMatchObject({ id: 'main', phase: 'opening' });
    hook.rerender({ id: 'main' });
    render(<MapSwitchIndicator notice={hook.result.current.notice} />);
    expect(screen.getByRole('status')).toHaveTextContent('Main map');
});

it('does not leave a stuck opening indicator after a navigation timeout', () => {
    jest.useFakeTimers();
    try {
        const hook = renderHook(() => useCanvasMapSwitch('main'));
        act(() => { hook.result.current.begin({ id: 'child', kind: 'Sub-map' }); });
        act(() => jest.advanceTimersByTime(16000));
        expect(hook.result.current.notice).toMatchObject({ phase: 'failed' });
    } finally { jest.useRealTimers(); }
});
