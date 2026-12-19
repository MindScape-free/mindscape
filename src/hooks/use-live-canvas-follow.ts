import { useEffect, useRef } from 'react';
import type { MapGenerationPartialPreviewMap } from '@/lib/map-generation-progress';

const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Spacebar']);
const MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export function useLiveCanvasFollow(preview?: MapGenerationPartialPreviewMap, generating = Boolean(preview?.subTopics.length)) {
  const root = useRef<HTMLDivElement>(null);
  const state = useRef({ paused: false, seen: new Set<string>(), pending: '' });
  const active = Boolean(preview?.subTopics.length);

  useEffect(() => {
    if (!generating) {
      state.current = { paused: false, seen: new Set(), pending: '' };
      return;
    }
    const pause = () => { state.current.paused = true; };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !SCROLL_KEYS.has(event.key)) return;
      const target = event.target;
      if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if ((event.key === ' ' || event.key === 'Spacebar') && target instanceof Element && target.closest('button, a, summary, [role="button"]')) return;
      pause();
    };
    const onPointerDown = (event: PointerEvent) => {
      const width = document.documentElement.clientWidth;
      if (width && width < window.innerWidth && event.clientX >= width) pause();
      if (event.button === 1) pause();
    };
    window.addEventListener('wheel', pause, { passive: true });
    window.addEventListener('touchmove', pause, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('wheel', pause);
      window.removeEventListener('touchmove', pause);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [generating]);

  useEffect(() => {
    if (!generating || !active || !preview || state.current.paused) return;
    const follow = state.current;
    const reduced = window.matchMedia?.(MOTION_QUERY).matches ?? false;
    // A partial may update text without appending a node. Only new visible IDs move the viewport.
    const visible = new Map(Array.from(root.current?.querySelectorAll<HTMLElement>('[data-live-node]') ?? [])
      .map(element => [element.dataset.liveNode, element]));
    for (const branch of preview.subTopics) {
      for (const id of [branch.id, ...branch.categories.flatMap(category =>
        [category.id, ...category.subCategories.map(concept => concept.id)])]) {
        if (!follow.seen.has(id) && visible.has(id)) follow.pending = id;
        follow.seen.add(id);
      }
    }
    if (!follow.pending) return;
    const frame = window.requestAnimationFrame(() => {
      if (follow.paused) return;
      const id = follow.pending;
      follow.pending = '';
      const target = visible.get(id);
      if (!target?.isConnected) return;
      const header = document.querySelector<HTMLElement>('header');
      const dock = document.querySelector<HTMLElement>('[data-live-canvas-dock]');
      const top = Math.max(16, (header?.getBoundingClientRect().bottom ?? 0) + 12);
      const bottom = Math.min(window.innerHeight - 16, (dock?.getBoundingClientRect().top ?? window.innerHeight) - 12);
      if (bottom <= top) return;
      const rect = target.getBoundingClientRect();
      const offset = rect.top < top
        ? rect.top - top
        : rect.bottom > bottom ? Math.min(rect.top - top, rect.bottom - bottom) : 0;
      if (Math.abs(offset) >= 1) window.scrollBy({ top: offset, behavior: reduced ? 'instant' : 'smooth' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [active, generating, preview]);
  return root;
}
