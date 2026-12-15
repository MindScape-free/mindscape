import { act, renderHook } from '@testing-library/react';
import { useLocalStorage } from '@/hooks/use-local-storage';

const key = 'mindscape-test-preference';

beforeEach(() => {
  jest.spyOn(Storage.prototype, 'getItem').mockReturnValue(null);
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

it('keeps the new value visible if the browser rejects the storage write', () => {
  jest.mocked(localStorage.setItem).mockImplementation(() => { throw new Error('Storage disabled'); });
  const logger = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const { result } = renderHook(() => useLocalStorage(key, 500));
    expect(() => act(() => result.current[1](650))).not.toThrow();
    expect(result.current[0]).toBe(650);
  } finally {
    logger.mockRestore();
  }
});

it('loads an existing preference, then persists the final committed value', () => {
  jest.mocked(localStorage.getItem).mockReturnValue('500');
  const { result } = renderHook(() => useLocalStorage(key, 300));
  expect(result.current[0]).toBe(500);
  expect(localStorage.setItem).not.toHaveBeenCalled();

  act(() => {
    result.current[1](width => width + 100);
    result.current[1](width => width + 50);
  });

  expect(result.current[0]).toBe(650);
  expect(localStorage.setItem).toHaveBeenCalledTimes(1);
  expect(localStorage.setItem).toHaveBeenCalledWith(key, '650');
});
