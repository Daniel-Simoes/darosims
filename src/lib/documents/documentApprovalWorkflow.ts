import type { AuthUser } from '../../types/auth';
import type { DocumentRecord } from '../../types/documents';
import { isDocumentOwnerSameAsUser } from '../permissions/documentPermissions';
import {
  isPendingMultiApproval,
  isUserOutstandingApprover,
  listDesignatedApproverLabels,
} from './multiApproverWorkflow';
import { isExternalControlDocument } from './documentOrigin';
import { isPendingMultiReview } from './multiReviewerWorkflow';

export type ApproverUser = { name: string; email: string };

export function getDesignatedApprover(
  document: Pick<DocumentRecord, 'approver' | 'owner' | 'additionalApprovers'>,
): string {
  const labels = listDesignatedApproverLabels(document);
  if (labels.length > 1) {
    return labels.join(', ');
  }
  return document.approver?.trim() || document.owner?.trim() || '';
}

export function resolveUserEmail(
  value: string | undefined,
  teamUsers: ApproverUser[],
): string | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;
  if (raw.includes('@')) return raw.toLowerCase();
  const match = teamUsers.find(
    (user) =>
      user.name.trim().toLowerCase() === raw.toLowerCase() ||
      user.email.trim().toLowerCase() === raw.toLowerCase(),
  );
  return match?.email.toLowerCase();
}

export function isUserDesignatedApprover(
  user: AuthUser | null,
  document: Pick<
    DocumentRecord,
    'approver' | 'owner' | 'approvedBy' | 'additionalApprovers' | 'approvalSignoffs'
  >,
  teamUsers: ApproverUser[],
): boolean {
  if (!user) return false;
  if (isUserOutstandingApprover(user, document, teamUsers)) return true;
  const designated = getDesignatedApprover(document);
  const approverEmail = resolveUserEmail(designated.split(',')[0]?.trim(), teamUsers);
  if (approverEmail) {
    return user.email.trim().toLowerCase() === approverEmail;
  }
  return isDocumentOwnerSameAsUser(user, designated.split(',')[0]?.trim() ?? designated);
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
  return isPendingMultiReview(document);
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
  return isPendingMultiApproval(document);
}

export function isReviewerSameAsApprover(
  document: Pick<DocumentRecord, 'approver' | 'owner'>,
): boolean {
  const owner = document.owner?.trim().toLowerCase() ?? '';
  const approver = getDesignatedApprover(document).toLowerCase();
  return Boolean(owner && approver && owner === approver);
}