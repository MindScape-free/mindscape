'use client';

import { useEffect, useSyncExternalStore } from 'react';

const storageKey = 'mindscape.desktop-view';
const changeEvent = 'mindscape:desktop-view';
const mobileViewport = 'width=device-width, initial-scale=1';
const desktopViewport = 'width=1280';
// Keep the switch usable if browser privacy settings block session storage.
let sessionFallback = false;

function getSnapshot() {
  try {
    return window.sessionStorage.getItem(storageKey) === 'on';
  } catch {
    return sessionFallback;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(changeEvent, onChange);
  return () => window.removeEventListener(changeEvent, onChange);
}

function setDesktopView(enabled: boolean) {
  sessionFallback = enabled;
  try {
    if (enabled) window.sessionStorage.setItem(storageKey, 'on');
    else window.sessionStorage.removeItem(storageKey);
  } catch {
    // The in-memory preference still applies to this page.
  }
  window.dispatchEvent(new Event(changeEvent));
}

export function useDesktopView(pathname: string) {
  const desktopView = useSyncExternalStore(subscribe, getSnapshot, () => false);

  useEffect(() => {
    const viewport = document.head.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    // Update Next's existing tag so there is only one viewport directive.
    if (viewport) viewport.content = desktopView ? desktopViewport : mobileViewport;
  }, [desktopView, pathname]);

  return { desktopView, setDesktopView };
}
