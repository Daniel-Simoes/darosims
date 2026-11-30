import type { AuthUser } from '../../types/auth';
import type { DocumentRecord } from '../../types/documents';
import type { ApproverUser } from './documentApprovalWorkflow';
import { resolveUserEmail } from './documentApprovalWorkflow';

export type ApprovalSignoff = {
  email: string;
  name: string;
  at: string;
};

export function listDesignatedApproverLabels(
  document: Pick<DocumentRecord, 'owner' | 'approver' | 'additionalApprovers'>,
): string[] {
  const primary = document.approver?.trim() || document.owner?.trim() || '';
  const extras = (document.additionalApprovers ?? []).map((value) => value.trim()).filter(Boolean);
  const merged: string[] = [];
  if (primary) merged.push(primary);
  for (const extra of extras) {
    if (!merged.some((entry) => entry.toLowerCase() === extra.toLowerCase())) merged.push(extra);
  }
  return merged;
}

export function resolveAllDesignatedApproverEmails(
  document: Pick<DocumentRecord, 'owner' | 'approver' | 'additionalApprovers'>,
  teamUsers: ApproverUser[],
): string[] {
  const labels = listDesignatedApproverLabels(document);
  const emails: string[] = [];
  for (const label of labels) {
    const email = resolveUserEmail(label, teamUsers);
    if (email && !emails.includes(email)) emails.push(email);
  }
  return emails;
}

export function hasApproverSigned(
  signoffs: ApprovalSignoff[] | undefined,
  email: string | undefined,
): boolean {
  if (!email?.trim()) return false;
  const normalized = email.trim().toLowerCase();
  return (signoffs ?? []).some((entry) => entry.email.trim().toLowerCase() === normalized);
}

export function isUserOutstandingApprover(
  user: AuthUser | null,
  document: Pick<
    DocumentRecord,
    'owner' | 'approver' | 'additionalApprovers' | 'approvalSignoffs' | 'approvedBy'
  >,
  teamUsers: ApproverUser[],
): boolean {
  if (!user?.email?.trim()) return false;
  const required = resolveAllDesignatedApproverEmails(document, teamUsers);
  const userEmail = user.email.trim().toLowerCase();
  if (!required.includes(userEmail)) {
    // Name-based match fallback
    const designated = listDesignatedApproverLabels(document);
    const match = designated.some(
      (label) =>
        label.toLowerCase() === user.name.trim().toLowerCase() ||
        label.toLowerCase() === userEmail,
    );
    if (!match) return false;
  }
  return !hasApproverSigned(document.approvalSignoffs, userEmail);
}

export function isPendingMultiApproval(
  document: Pick<
    DocumentRecord,
    'status' | 'reviewedAt' | 'owner' | 'approver' | 'additionalApprovers' | 'approvalSignoffs'
  >,
): boolean {
  if (document.status !== 'Draft' || !document.reviewedAt) return false;
  const requiredCount = Math.max(listDesignatedApproverLabels(document).length, 1);
  return (document.approvalSignoffs ?? []).length < requiredCount;
}

export function formatApproversSummary(
  document: Pick<DocumentRecord, 'owner' | 'approver' | 'additionalApprovers'>,
): string {
  return listDesignatedApproverLabels(document).join(', ') || '—';
}