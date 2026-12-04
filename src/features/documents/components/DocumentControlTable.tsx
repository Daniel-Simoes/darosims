import { documentTypeBadgeClass } from '../../../data/documentRegister';
import type { DocumentRecord } from '../../../types/documents';
import type { AuthUser } from '../../../types/auth';
import { getDocumentDisplayCode } from '../../../lib/search/documentSearch';
import { DocumentWorkflowStatusPill } from './DocumentWorkflowStatusPill';
import { DocumentRegisterOriginCell } from './DocumentRegisterOriginCell';
import { DocumentRegisterTableActions } from './DocumentRegisterTableActions';
import { DocumentTypeIcon } from '../utils/registerTypeAvatar';
import { DocumentCreatedInfoButton } from './DocumentCreatedInfoButton';
import { getDocumentRegisterOwnerDisplay, isRegisterOwnerMetaPositive } from '../utils/registerOwnerDisplay';
import type { TeamUser } from '../../../context/TeamUsersContext';
import './DocumentControlTable.css';

function SortIcon() {
  return (
    <svg
      className="doc-control-grid__sort-icon"
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden
    >
      <path d="m7 15 5 5 5-5M7 9l5-5 5 5" />
    </svg>
  );
}

const COLUMN_HEADERS = [
  { id: 'check', label: null },
  { id: 'origin', label: 'Origin' },
  { id: 'status', label: 'Status' },
  { id: 'code', label: 'Document Code' },
  { id: 'title', label: 'Document Title' },
  { id: 'type', label: 'Document Type' },
  { id: 'process', label: 'Process' },
  { id: 'owner', label: 'Owner' },
  { id: 'actions', label: 'Actions' },
] as const;

export type DocumentControlTableProps = {
  documents: DocumentRecord[];
  selectedIds: Set<string>;
  allSelected: boolean;
  onToggleSelectAll: () => void;
  onToggleSelectRow: (id: string) => void;
  teamUsers: TeamUser[];
  user: AuthUser | null;
  deletingId: string | null;
  archivingId: string | null;
  viewingPdfId: string | null;
  onDocumentClick?: (id: string, options?: { edit?: boolean; beginRevision?: boolean }) => void;
  onCommentsClick: (doc: DocumentRecord) => void;
  onOpenReviewHistory: (doc: DocumentRecord) => void;
  onViewDocumentPdf: (doc: DocumentRecord) => void;
  onDelete: (doc: DocumentRecord) => void;
  onArchive: (doc: DocumentRecord) => void;
  onCopyRegisterValue: (value: string) => void;
};

export function DocumentControlTable({
  documents,
  selectedIds,
  allSelected,
  onToggleSelectAll,
  onToggleSelectRow,
  teamUsers,
  user,
  deletingId,
  archivingId,
  viewingPdfId,
  onDocumentClick,
  onCommentsClick,
  onOpenReviewHistory,
  onViewDocumentPdf,
  onDelete,
  onArchive,
  onCopyRegisterValue,
}: DocumentControlTableProps) {
  return (
    <div className="doc-control-grid" role="table" aria-label="Document control register">
      <div className="doc-control-grid__head" role="rowgroup">
        <div className="doc-control-grid__row doc-control-grid__row--head" role="row">
          {COLUMN_HEADERS.map((column) => {
            if (column.id === 'check') {
              return (
                <div
                  key={column.id}
                  className="doc-control-grid__cell doc-control-grid__cell--check"
                  role="columnheader"
                >
                  <input
                    type="checkbox"
                    className="doc-reg-checkbox"
                    checked={allSelected}
                    onChange={onToggleSelectAll}
                    aria-label="Select all documents"
                  />
                </div>
              );
            }
            if (column.id === 'actions') {
              return (
                <div
                  key={column.id}
                  className="doc-control-grid__cell doc-control-grid__cell--actions doc-control-grid__cell--actions-head"
                  role="columnheader"
                >
                  {column.label}
                </div>
              );
            }
            return (
              <div key={column.id} className="doc-control-grid__cell" role="columnheader">
                {column.label} <SortIcon />
              </div>
            );
          })}
        </div>
      </div>

      <div role="rowgroup">
        {documents.map((doc) => {
          const registerCode = getDocumentDisplayCode(doc) || '—';
          const ownerDisplay = getDocumentRegisterOwnerDisplay(doc, teamUsers);
          const processLabel = doc.process || '—';

          return (
            <div
              key={doc.id}
              className={`doc-control-grid__row doc-control-grid__row--body${
                selectedIds.has(doc.id) ? ' is-selected' : ''
              }`}
              role="row"
            >
              <div className="doc-control-grid__cell doc-control-grid__cell--check" role="cell">
                <input
                  type="checkbox"
                  className="doc-reg-checkbox"
                  checked={selectedIds.has(doc.id)}
                  onChange={() => onToggleSelectRow(doc.id)}
                  aria-label={`Select ${doc.title}`}
                />
              </div>

              <div className="doc-control-grid__cell" role="cell">
                <DocumentRegisterOriginCell documentOrigin={doc.documentOrigin} showLabel />
              </div>

              <div className="doc-control-grid__cell" role="cell">
                <DocumentWorkflowStatusPill document={doc} />
              </div>

              <div className="doc-control-grid__cell doc-control-grid__code-cell" role="cell">
                <div className="doc-reg-code-cell">
                  <DocumentCreatedInfoButton record={doc} teamUsers={teamUsers} />
                  <div className="doc-reg-code-text">
                    <button
                      type="button"
                      className="doc-reg-code-link doc-control-grid__truncate"
                      title={registerCode}
                      onClick={() => onDocumentClick?.(doc.id)}
                    >
                      {registerCode}
                    </button>
                    {registerCode !== '—' ? (
                      <button
                        type="button"
                        className="doc-reg-copy-btn"
                        title="Copy reference"
                        onClick={() => onCopyRegisterValue(registerCode)}
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <rect x="9" y="9" width="13" height="13" rx="2" />
                          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                        </svg>
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="doc-control-grid__cell" role="cell" title={doc.title}>
                <span className="doc-control-grid__title">{doc.title}</span>
              </div>

              <div className="doc-control-grid__cell" role="cell" title={doc.type}>
                <span
                  className={`doc-reg-type-pill doc-control-grid__type-pill ${documentTypeBadgeClass(doc.type)}`}
                >
                  <DocumentTypeIcon type={doc.type} />
                  {doc.type}
                </span>
              </div>

              <div className="doc-control-grid__cell" role="cell" title={processLabel}>
                <span className="doc-control-grid__process">
                  <span className="doc-reg-process-icon" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                      <path d="M3 7h18v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
                      <path d="M3 7l3-4h12l3 4" />
                    </svg>
                  </span>
                  <span className="doc-control-grid__process-label">{processLabel}</span>
                </span>
              </div>

              <div className="doc-control-grid__cell" role="cell">
                <div className="doc-control-grid__owner-stack doc-reg-stack">
                  <span
                    className="doc-reg-stack-primary"
                    title={ownerDisplay.primaryTitle ?? ownerDisplay.primary}
                  >
                    {ownerDisplay.primary}
                  </span>
                  {ownerDisplay.metaLines.map((line, index) => (
                    <span
                      key={`${line}-${index}`}
                      className={`doc-reg-stack-secondary${
                        isRegisterOwnerMetaPositive(line) ? ' is-positive' : ''
                      }`}
                      title={line}
                    >
                      {line}
                    </span>
                  ))}
                </div>
              </div>

              <div className="doc-control-grid__cell doc-control-grid__cell--actions" role="cell">
                <DocumentRegisterTableActions
                  doc={doc}
                  user={user}
                  deletingId={deletingId}
                  archivingId={archivingId}
                  viewingPdfId={viewingPdfId}
                  onView={() => onDocumentClick?.(doc.id)}
                  onChat={() => onCommentsClick(doc)}
                  onEdit={() => onDocumentClick?.(doc.id, { edit: true })}
                  onBeginRevision={() => onDocumentClick?.(doc.id, { beginRevision: true })}
                  onHistory={() => onOpenReviewHistory(doc)}
                  onOpenFile={() => onViewDocumentPdf(doc)}
                  onDelete={() => onDelete(doc)}
                  onArchive={() => onArchive(doc)}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}