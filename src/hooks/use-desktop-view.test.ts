/** @jest-environment jsdom */

import { act, renderHook } from '@testing-library/react';
import { useDesktopView } from './use-desktop-view';

const mobile = 'width=device-width, initial-scale=1';

describe('site layout preference', () => {
  let viewport: HTMLMetaElement;

  beforeEach(() => {
    const entries = new Map<string, string>();
    jest.mocked(sessionStorage.getItem).mockImplementation((key) => entries.get(key) ?? null);
    jest.mocked(sessionStorage.setItem).mockImplementation((key, value) => { entries.set(key, value); });
    jest.mocked(sessionStorage.removeItem).mockImplementation((key) => { entries.delete(key); });
    viewport = document.createElement('meta');
    viewport.name = 'viewport';
    viewport.content = mobile;
    document.head.append(viewport);
  });

  afterEach(() => viewport.remove());

  it('defaults to the responsive layout and switches both ways without adding viewport tags', () => {
    const { result } = renderHook(() => useDesktopView('/canvas'));
    expect(result.current.desktopView).toBe(false);
    expect(viewport.content).toBe(mobile);

    act(() => result.current.setDesktopView(true));
    expect(result.current.desktopView).toBe(true);
    expect(viewport.content).toBe('width=1280');
    expect(document.head.querySelectorAll('meta[name="viewport"]')).toHaveLength(1);

    act(() => result.current.setDesktopView(false));
    expect(result.current.desktopView).toBe(false);
    expect(viewport.content).toBe(mobile);
    expect(sessionStorage.getItem('mindscape.desktop-view')).toBeNull();
  });

  it('remembers the choice across routes and remounts within the same tab', () => {
    const first = renderHook(({ path }) => useDesktopView(path), { initialProps: { path: '/' } });
    act(() => first.result.current.setDesktopView(true));
    // Next can restore the default directive when committing route metadata.
    viewport.content = mobile;
    first.rerender({ path: '/canvas' });
    expect(viewport.content).toBe('width=1280');
    first.unmount();

    viewport.content = mobile;
    const second = renderHook(() => useDesktopView('/canvas'));
    expect(second.result.current.desktopView).toBe(true);
    expect(viewport.content).toBe('width=1280');
  });
});
