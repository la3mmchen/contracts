import { useCallback, useState } from 'react';

/** useState backed by localStorage; keeps working for the session when storage is blocked. */
export function usePersistentState<T>(key: string, read: (stored: string | null) => T, write: (value: T) => string) {
  const [value, setValue] = useState<T>(() => {
    try {
      return read(localStorage.getItem(key));
    } catch {
      return read(null);
    }
  });

  const update = useCallback(
    (next: T) => {
      setValue(next);
      try {
        localStorage.setItem(key, write(next));
      } catch {
        // Storage may be unavailable (e.g. private mode).
      }
    },
    [key, write],
  );

  return [value, update] as const;
}
