import type { DocumentRecord } from '../../../types/documents';

export function DocumentRegisterOriginCell({
  documentOrigin,
  showLabel = true,
}: {
  documentOrigin?: DocumentRecord['documentOrigin'];
  showLabel?: boolean;
}) {
  const isExternal = documentOrigin === 'External';
  const kind = isExternal ? 'external' : 'internal';

  return (
    <div className={`doc-reg-origin-cell${showLabel ? ' doc-reg-origin-cell--labeled' : ''}`}>
      <span
        className={`doc-reg-origin-icon ${kind}`}
        title={isExternal ? 'External document' : 'Internal document'}
      >
        {isExternal ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
            <path d="M3 9h18v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9z" />
            <path d="M3 9l2.5-5h13L21 9" />
          </svg>
        ) : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
            <path d="M4 4h16v16H4z" />
            <path d="m22 6-10 7L2 6" />
          </svg>
        )}
      </span>
      {showLabel ? (
        <span className="doc-reg-origin-label">{isExternal ? 'External' : 'Internal'}</span>
      ) : null}
    </div>
  );
}