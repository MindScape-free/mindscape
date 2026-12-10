import { act, renderHook } from '@testing-library/react';
import { useMindMapRouter } from '@/hooks/use-mind-map-router';

const mockReplace = jest.fn();
let mockParams = new URLSearchParams();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace }),
  useSearchParams: () => mockParams,
}));

it('retries the same topics and options without search and changes the generation key', () => {
  mockParams = new URLSearchParams({ topic1: 'C++', topic2: 'Rust', useSearch: 'true', lang: 'hi', depth: 'deep', persona: 'Sage' });
  const { result, rerender } = renderHook(() => useMindMapRouter());
  const searchKey = result.current.getParamKey();
  act(() => result.current.retryWithoutWebSources());
  expect(mockReplace).toHaveBeenCalledTimes(1);
  const next = new URL(mockReplace.mock.calls[0][0], 'http://localhost');
  expect(Object.fromEntries(next.searchParams)).toEqual({ topic1: 'C++', topic2: 'Rust', lang: 'hi', depth: 'deep', persona: 'Sage' });
  mockParams = next.searchParams;
  rerender();
  expect(result.current.getParamKey()).not.toBe(searchKey);
});
