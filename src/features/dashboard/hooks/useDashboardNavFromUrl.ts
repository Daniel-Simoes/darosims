import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { isValidDashboardNav } from '../../../data/dashboardNavValidation';

const VIEW_PARAM = 'view';

function readViewFromUrl(searchParams: URLSearchParams): string {
  const raw = searchParams.get(VIEW_PARAM)?.trim();
  if (raw && isValidDashboardNav(raw)) return raw;
  return 'dashboard';
}

/** Keeps dashboard panel state in the URL (`?view=`) so F5 restores the same screen. */
export function useDashboardNavFromUrl() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeNav, setActiveNavState] = useState(() => readViewFromUrl(searchParams));

  useEffect(() => {
    const fromUrl = readViewFromUrl(searchParams);
    setActiveNavState((current) => (current === fromUrl ? current : fromUrl));
  }, [searchParams]);

  const setActiveNav = useCallback(
    (nav: string) => {
      const next = isValidDashboardNav(nav) ? nav : 'dashboard';
      setActiveNavState(next);
      if (next === 'dashboard') {
        setSearchParams({}, { replace: true });
      } else {
        setSearchParams({ [VIEW_PARAM]: next }, { replace: true });
      }
    },
    [setSearchParams],
  );

  return { activeNav, setActiveNav };
}