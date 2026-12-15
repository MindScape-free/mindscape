'use client';

import { useCallback, useEffect, useState } from 'react';

function getValueFromLocalStorage<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const item = window.localStorage.getItem(key);
    return item ? (JSON.parse(item) as T) : null;
  } catch (error) {
    console.error(`Error reading from localStorage for key "${key}":`, error);
    return null;
  }
}

/**
 * Uses stored preferences when available, but keeps the current value usable
 * when the browser blocks writes or runs out of storage.
 */
export function useLocalStorage<T>(
  key: string,
  initialValue: T
): [T, (value: T | ((val: T) => T)) => void] {
  const [stored, setStored] = useState<{ value: T; writeKey?: string }>(() => ({
    value: getValueFromLocalStorage<T>(key) ?? initialValue,
  }));

  // Only persist committed updates. Browser writes must not run during React rendering.
  useEffect(() => {
    const { value, writeKey } = stored;
    if (writeKey === undefined) return;
    try {
      window.localStorage.setItem(writeKey, JSON.stringify(value));
    } catch (error) {
      console.error(`Error writing to localStorage for key "${writeKey}":`, error);
    }
  }, [stored]);

  const setValue = useCallback((value: T | ((val: T) => T)) => {
    setStored(previous => ({
      value: value instanceof Function ? value(previous.value) : value,
      writeKey: key,
    }));
  }, [key]);

  return [stored.value, setValue];
}
