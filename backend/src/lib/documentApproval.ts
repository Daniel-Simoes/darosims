import { findUserEmailByName } from '@/repositories/users/userRepository';
import {
  areAllApproversSignedOff,
  isAuthUserOutstandingApprover,
  listDesignatedApproverLabels,
  resolveAllDesignatedApproverEmails,
} from '@/lib/documentApprovers';
import { listDesignatedReviewerLabels } from '@/lib/documentReviewers';
import { normalizeTeamEmail } from '@/lib/legacyEmails';
import { isExternalControlDocument } from '@/lib/documentOrigin';
import type { DocumentRecord } from '@/types';

export function getDesignatedApprover(document: Pick<DocumentRecord, 'approver' | 'owner'>): string {
  return document.approver?.trim() || document.owner?.trim() || '';
}

export async function resolveDesignatedApproverEmail(
  document: Pick<DocumentRecord, 'approver' | 'owner'>,
): Promise<string | null> {
  const value = getDesignatedApprover(document);
  if (!value) return null;
  if (value.includes('@')) return normalizeTeamEmail(value) ?? value.toLowerCase();
  const fromName = await findUserEmailByName(value);
  return fromName ? normalizeTeamEmail(fromName) ?? fromName : null;
}

export function isPendingDocumentReview(
  document: Pick<
    DocumentRecord,
    | 'status'
    | 'submittedAt'
    | 'reviewedAt'
    | 'owner'
    | 'additionalReviewers'
    | 'reviewSignoffs'
    | 'documentOrigin'
  >,
): boolean {
  if (isExternalControlDocument(document)) return false;
  if (document.status !== 'Draft' || !document.submittedAt || document.reviewedAt) return false;
  const requiredCount = Math.max(listDesignatedReviewerLabels(document).length, 1);
  return (document.reviewSignoffs ?? []).length < requiredCount;
}

export function isPendingDocumentApproval(
  document: Pick<
    DocumentRecord,
    | 'status'
    | 'reviewedAt'
    | 'owner'
    | 'approver'
    | 'additionalApprovers'
    | 'approvalSignoffs'
  >,
): boolean {
  if (document.status !== 'Draft' || !document.reviewedAt) return false;
  const requiredCount = Math.max(listDesignatedApproverLabels(document).length, 1);
  const signedCount = (document.approvalSignoffs ?? []).length;
  return signedCount < requiredCount;
}

export async function isDocumentPendingFinalApproval(
  document: Pick<
    DocumentRecord,
    | 'status'
    | 'reviewedAt'
    | 'owner'
    | 'approver'
    | 'additionalApprovers'
    | 'approvalSignoffs'
  >,
): Promise<boolean> {
  if (document.status !== 'Draft' || !document.reviewedAt) return false;
  return !(await areAllApproversSignedOff(document));
}

export { resolveAllDesignatedApproverEmails };

export async function isAuthUserDesignatedApprover(
  userEmail: string,
  document: Pick<
    DocumentRecord,
    'approver' | 'owner' | 'approvedBy' | 'additionalApprovers' | 'approvalSignoffs'
  >,
): Promise<boolean> {
  return isAuthUserOutstandingApprover(userEmail, document);
}