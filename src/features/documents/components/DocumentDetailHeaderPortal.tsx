import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export const DASHBOARD_DOCUMENT_DETAIL_HEADER_ID = 'dashboard-document-detail-header';

export function DocumentDetailHeaderPortal({ children }: { children: ReactNode }) {
  const [mount, setMount] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setMount(document.getElementById(DASHBOARD_DOCUMENT_DETAIL_HEADER_ID));
  }, []);

  if (!mount) {
    return null;
  }

  return createPortal(children, mount);
}