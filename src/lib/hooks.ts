"use client";

import { useEffect, useState, type DependencyList } from "react";

/**
 * Runs an async loader and returns its result: undefined until the first load,
 * then the previous result is kept while reloading so the screen doesn't flash.
 */
export function useAsync<T>(load: () => Promise<T>, deps: DependencyList): T | undefined {
  const [value, setValue] = useState<T>();
  useEffect(() => {
    let cancelled = false;
    load().then((v) => {
      if (!cancelled) setValue(v);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}
