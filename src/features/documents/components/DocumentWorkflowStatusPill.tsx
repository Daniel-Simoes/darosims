import type { DocumentRecord } from '../../../types/documents';
import {
  getDocumentWorkflowStatusDisplayLabel,
  getDocumentWorkflowStatusPillClass,
} from '../../../lib/documentStatus';

interface DocumentWorkflowStatusPillProps {
  document: Pick<
    DocumentRecord,
    'status' | 'submittedAt' | 'reviewedAt' | 'rejectionReason' | 'documentOrigin'
  >;
  compact?: boolean;
}

export function DocumentWorkflowStatusPill({ document, compact = false }: DocumentWorkflowStatusPillProps) {
  return (
    <span className={getDocumentWorkflowStatusPillClass(document, { compact })}>
      {getDocumentWorkflowStatusDisplayLabel(document)}
    </span>
  );
}