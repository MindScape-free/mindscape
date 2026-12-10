import { act, cleanup, render, screen } from '@testing-library/react';
import { StatsCounter } from '@/components/home/stats-counter';
import { usePrefersReducedMotion } from '@/components/ui/use-reduced-motion';

jest.mock('@/components/ui/use-reduced-motion', () => ({ usePrefersReducedMotion: jest.fn(() => false) }));
jest.mock('framer-motion', () => ({ motion: { div: ({ children }: { children: React.ReactNode }) => <div>{children}</div> } }));

const payload = { mapsCount: 192, usersCount: 87, nodesCount: 500, studyHours: 12 };
const response = { ok: true, json: async () => payload } as Response;
let makeVisible: () => void;
let respond: (value: Response) => void;
const priorFetch = globalThis.fetch;
const priorObserver = globalThis.IntersectionObserver;

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(usePrefersReducedMotion).mockReturnValue(false);
  globalThis.fetch = jest.fn(() => new Promise<Response>(resolve => { respond = resolve; }));
  globalThis.IntersectionObserver = jest.fn((callback: IntersectionObserverCallback) => {
    const observer = { observe: jest.fn(), disconnect: jest.fn() } as unknown as IntersectionObserver;
    makeVisible = () => callback([{ isIntersecting: true } as IntersectionObserverEntry], observer);
    return observer;
  }) as unknown as typeof IntersectionObserver;
});

afterEach(() => {
  cleanup();
  jest.useRealTimers();
  globalThis.fetch = priorFetch;
  globalThis.IntersectionObserver = priorObserver;
});

it('settles every counter together 1.5 seconds after the section comes into view', async () => {
  render(<StatsCounter />);
  await act(async () => respond(response));
  expect(screen.queryByText('192')).not.toBeInTheDocument();
  act(makeVisible);
  act(() => { jest.advanceTimersByTime(1000); });
  expect(screen.queryByText('192')).not.toBeInTheDocument();
  act(() => { jest.advanceTimersByTime(500); });
  for (const value of Object.values(payload)) expect(screen.getByText(String(value))).toBeInTheDocument();
});

it('does not stack a full animation after the stats response arrives late', async () => {
  render(<StatsCounter />);
  act(makeVisible);
  act(() => { jest.advanceTimersByTime(1600); });
  await act(async () => respond(response));
  for (const value of Object.values(payload)) expect(screen.getByText(String(value))).toBeInTheDocument();
});

it('shows the final values immediately with reduced motion', async () => {
  jest.mocked(usePrefersReducedMotion).mockReturnValue(true);
  render(<StatsCounter />);
  await act(async () => respond(response));
  expect(screen.getByText('192')).toBeInTheDocument();
  expect(globalThis.IntersectionObserver).not.toHaveBeenCalled();
});

it('does not show made-up zero totals on a failed stats request', async () => {
  render(<StatsCounter />);
  await act(async () => respond({ ok: false } as Response));
  expect(screen.getByText('Site stats are temporarily unavailable.')).toBeInTheDocument();
  expect(screen.queryByText('Maps Generated')).not.toBeInTheDocument();
});
