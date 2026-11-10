/**
 * @file useMediaQuery.js
 * Live boolean for a CSS media query (false where matchMedia is missing).
 */

import { useEffect, useState } from 'react';

const query = (q) => (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  ? window.matchMedia(q)
  : null);

const useMediaQuery = (q) => {
  const [matches, setMatches] = useState(() => query(q)?.matches === true);

  useEffect(() => {
    const mql = query(q);
    if (!mql) return undefined;
    const onChange = () => setMatches(mql.matches === true);
    onChange();
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    mql.addListener?.(onChange);
    return () => mql.removeListener?.(onChange);
  }, [q]);

  return matches;
};

export default useMediaQuery;
