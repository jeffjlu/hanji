import { useEffect, useState } from 'react';

const QUERY = '(pointer: coarse)';

/** True on touch-first devices. Production cards pick a reading there instead of typing it. */
export function useCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(() => matches());

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(QUERY);
    const update = () => setCoarse(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return coarse;
}

function matches(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches;
}
