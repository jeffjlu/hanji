import { useEffect, useState } from 'react';

/**
 * Returns a counter that increments every `intervalMs`. Add it to a memo's
 * dependencies to recompute time-dependent values (such as what is due now)
 * without refetching anything.
 */
export function useTick(intervalMs = 60_000): number {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((value) => value + 1), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);

  return tick;
}
