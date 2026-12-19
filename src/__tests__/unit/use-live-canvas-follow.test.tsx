/** @jest-environment jsdom */
import { act, render } from '@testing-library/react';
import { useLiveCanvasFollow } from '@/hooks/use-live-canvas-follow';
import type { MapGenerationPartialPreviewMap } from '@/lib/map-generation-progress';

function preview(ids: string[]): MapGenerationPartialPreviewMap {
  return {
    topic: 'Space', icon: 'sparkles',
    subTopics: [{ id: 'branch', name: 'Planets', icon: 'sparkles', categories: [{
      id: 'category', name: 'Rocky worlds', icon: 'sparkles',
      subCategories: ids.map(id => ({ id, name: id, description: id })),
    }] }],
  };
}
function Harness({ data }: { data?: MapGenerationPartialPreviewMap }) {
  const root = useLiveCanvasFollow(data);
  return <><div data-live-canvas-dock /><div ref={root}>
    {data?.subTopics[0]?.categories[0]?.subCategories.map(node =>
      <div key={node.id} data-live-node={node.id}>{node.description}</div>
    )}
    <button type="button">Toggle</button>
  </div></>;
}

const scrollBy = jest.fn();
let reducedMotion = false;
const scrollByDescriptor = Object.getOwnPropertyDescriptor(window, 'scrollBy');
const originalMatchMedia = window.matchMedia;

beforeEach(() => {
  jest.useFakeTimers();
  reducedMotion = false;
  scrollBy.mockClear();
  Object.defineProperty(window, 'scrollBy', { configurable: true, value: scrollBy });
  window.matchMedia = jest.fn((query: string) => ({ ...originalMatchMedia(query), matches: reducedMotion }));
  jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const top = this.hasAttribute('data-live-canvas-dock') ? 600 : this.dataset.liveNode === 'visible' ? 200 : 630;
    return { top, bottom: top + 60 } as DOMRect;
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  if (scrollByDescriptor) Object.defineProperty(window, 'scrollBy', scrollByDescriptor);
  window.matchMedia = originalMatchMedia;
});
const advance = () => act(() => jest.advanceTimersByTime(300));

it('follows only new off-screen nodes and leaves room above the dock', () => {
  const { rerender } = render(<Harness data={preview(['visible'])} />);
  advance();
  expect(scrollBy).not.toHaveBeenCalled();
  rerender(<Harness data={preview(['visible', 'venus'])} />);
  advance();
  expect(scrollBy).toHaveBeenCalledWith({ top: 102, behavior: 'smooth' });
  rerender(<Harness data={preview(['visible', 'venus'])} />);
  advance();
  expect(scrollBy).toHaveBeenCalledTimes(1);
});

it.each(['wheel', 'touchmove', 'keyboard'])('pauses for %s input and resumes on a new generation', (kind) => {
  const { rerender } = render(<Harness data={preview(['visible'])} />);
  rerender(<Harness data={preview(['visible', 'venus'])} />);
  act(() => window.dispatchEvent(kind === 'keyboard'
    ? new KeyboardEvent('keydown', { key: 'PageUp' }) : new Event(kind)));
  advance();
  expect(scrollBy).not.toHaveBeenCalled();
  rerender(<Harness data={preview(['visible', 'venus', 'mars'])} />);
  advance();
  expect(scrollBy).not.toHaveBeenCalled();
  rerender(<Harness />);
  rerender(<Harness data={preview(['venus'])} />);
  advance();
  expect(scrollBy).toHaveBeenCalledTimes(1);
});

it('uses instant motion when requested and does not treat Space on a button as scrolling', () => {
  reducedMotion = true;
  const { getByRole, rerender } = render(<Harness data={preview(['visible'])} />);
  act(() => getByRole('button').dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })));
  rerender(<Harness data={preview(['visible', 'venus'])} />);
  advance();
  expect(scrollBy).toHaveBeenCalledWith({ top: 102, behavior: 'instant' });
});
