import type { DocumentRecord } from '../../types/documents';
import { isExternalControlDocument } from './documentOrigin';

type DocumentStatusInput = Pick<DocumentRecord, 'status'> &
  Partial<
    Pick<
      DocumentRecord,
      'submittedAt' | 'rejectionReason' | 'rejectionStage' | 'documentOrigin' | 'reviewedAt'
    >
  >;

export function isInternalDraftDocument(document: DocumentStatusInput): boolean {
  return document.documentOrigin !== 'External' && document.status === 'Draft';
}

export function isExternalDraftDocument(
  document: Pick<DocumentRecord, 'documentOrigin' | 'status'>,
): boolean {
  return document.documentOrigin === 'External' && document.status === 'Draft';
}

/** Draft submitted and waiting for document owner (reviewer) action. */
export function isPendingApprovalDocument(document: DocumentStatusInput): boolean {
  return document.status === 'Draft' && Boolean(document.submittedAt) && !document.reviewedAt;
}

/** Reviewed and waiting for designated approver. */
export function isPendingFinalApprovalDocument(
  document: Pick<DocumentRecord, 'status' | 'reviewedAt'>,
): boolean {
  return document.status === 'Draft' && Boolean(document.reviewedAt);
}

export const isPendingReviewDocument = isPendingApprovalDocument;

export function isRegisterPendingDocument(
  document: Pick<DocumentRecord, 'status' | 'submittedAt' | 'reviewedAt'>,
): boolean {
  return isPendingApprovalDocument(document) || isPendingFinalApprovalDocument(document);
}

export function isRejectedDocument(document: DocumentStatusInput): boolean {
  return (
    document.status === 'Draft' &&
    !document.submittedAt &&
    Boolean(document.rejectionReason?.trim())
  );
}

/** Narrative workflow status on the document detail / edit screen. */
export function getDocumentDetailWorkflowStatusLabel(
  document: DocumentStatusInput & Pick<DocumentRecord, 'reviewedAt'>,
): string {
  if (document.status === 'Active') {
    return 'Document approved';
  }
  if (document.status === 'Obsolete') {
    return 'Document obsolete';
  }

  if (isRejectedDocument(document)) {
    if (document.rejectionStage === 'review') {
      return 'Not approved in review';
    }
    return 'Document not approved';
  }

  if (isExternalControlDocument(document)) {
    if (isPendingFinalApprovalDocument(document) || document.submittedAt) {
      return 'Document created (awaiting approval)';
    }
    return 'Document created (awaiting approval)';
  }

  if (isPendingFinalApprovalDocument(document)) {
    return 'Document created and reviewed (awaiting approval)';
  }

  if (isPendingApprovalDocument(document) || document.status === 'Draft') {
    return 'Document created (awaiting review and approval)';
  }

  return document.status;
}

export function getDocumentStatusLabel(
  document: DocumentStatusInput & Pick<DocumentRecord, 'reviewedAt'>,
): string {
  if (isPendingFinalApprovalDocument(document)) {
    return 'Pending Approval';
  }
  if (isPendingApprovalDocument(document)) {
    return 'Pending Review';
  }
  if (isRejectedDocument(document)) {
    return 'Not Approved';
  }
  return document.status;
}

export type DocumentWorkflowStatusTone = 'pending' | 'active' | 'rejected' | 'draft' | 'obsolete';

export function getDocumentWorkflowStatusTone(
  document: DocumentStatusInput & Pick<DocumentRecord, 'reviewedAt'>,
): DocumentWorkflowStatusTone {
  if (isRegisterPendingDocument(document)) {
    return 'pending';
  }
  if (isRejectedDocument(document)) {
    return 'rejected';
  }

  switch (document.status) {
    case 'Active':
      return 'active';
    case 'Draft':
      return 'draft';
    case 'Obsolete':
      return 'obsolete';
    default:
      return 'draft';
  }
}

/** Shared pill class for document workflow status columns and badges. */
export function getDocumentWorkflowStatusPillClass(
  document: DocumentStatusInput & Pick<DocumentRecord, 'reviewedAt'>,
  options?: { compact?: boolean },
): string {
  const tone = getDocumentWorkflowStatusTone(document);
  const compact = options?.compact ? ' doc-workflow-status--sm' : '';
  return `doc-workflow-status doc-workflow-status--${tone}${compact}`;
}

/** Uppercase labels used in register tables and status chips. */
export function getDocumentWorkflowStatusDisplayLabel(
  document: DocumentStatusInput & Pick<DocumentRecord, 'reviewedAt'>,
): string {
  const label = getDocumentStatusLabel(document);
  if (label === 'Pending Review' || label === 'Pending Approval') return 'PENDING';
  if (label === 'Not Approved') return 'REJECTED';
  return label.toUpperCase();
}

export function getRawDocumentStatusPillClass(
  status: DocumentRecord['status'],
  options?: { compact?: boolean },
): string {
  const tone =
    status === 'Active' ? 'active' : status === 'Obsolete' ? 'obsolete' : 'draft';
  const compact = options?.compact ? ' doc-workflow-status--sm' : '';
  return `doc-workflow-status doc-workflow-status--${tone}${compact}`;
}

/** @deprecated Use getDocumentWorkflowStatusPillClass */
export function getDocumentStatusBadgeClass(
  document: DocumentStatusInput & Pick<DocumentRecord, 'reviewedAt'>,
): string {
  return getDocumentWorkflowStatusPillClass(document);
}

export function isPdfDocument(
  document: Pick<DocumentRecord, 'fileFormat' | 'fileName' | 'status' | 'documentOrigin'>,
): boolean {
  if (document.fileFormat === 'pdf') return true;
  if (document.fileName?.toLowerCase().endsWith('.pdf')) return true;
  return false;
}

export function getDocumentFileLabel(
  document: Pick<DocumentRecord, 'fileName' | 'fileFormat' | 'status' | 'documentOrigin'>,
): string {
  return document.fileName || 'Attached file';
}
