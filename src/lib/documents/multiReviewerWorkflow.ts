import type { AuthUser } from '../../types/auth';
import type { DocumentRecord } from '../../types/documents';
import type { ApproverUser } from './documentApprovalWorkflow';
import { resolveUserEmail } from './documentApprovalWorkflow';

export type ReviewSignoff = {
  email: string;
  name: string;
  at: string;
};

export function listDesignatedReviewerLabels(
  document: Pick<DocumentRecord, 'owner' | 'additionalReviewers'>,
): string[] {
  const primary = document.owner?.trim() ?? '';
  const extras = (document.additionalReviewers ?? []).map((value) => value.trim()).filter(Boolean);
  const merged: string[] = [];
  if (primary) merged.push(primary);
  for (const extra of extras) {
    if (!merged.some((entry) => entry.toLowerCase() === extra.toLowerCase())) merged.push(extra);
  }
  return merged;
}

export function resolveAllDesignatedReviewerEmails(
  document: Pick<DocumentRecord, 'owner' | 'additionalReviewers'>,
  teamUsers: ApproverUser[],
): string[] {
  const labels = listDesignatedReviewerLabels(document);
  const emails: string[] = [];
  for (const label of labels) {
    const email = resolveUserEmail(label, teamUsers);
    if (email && !emails.includes(email)) emails.push(email);
  }
  return emails;
}

export function hasReviewerSigned(
  signoffs: ReviewSignoff[] | undefined,
  email: string | undefined,
): boolean {
  if (!email?.trim()) return false;
  const normalized = email.trim().toLowerCase();
  return (signoffs ?? []).some((entry) => entry.email.trim().toLowerCase() === normalized);
}

export function isUserOutstandingReviewer(
  user: AuthUser | null,
  document: Pick<DocumentRecord, 'owner' | 'additionalReviewers' | 'reviewSignoffs' | 'reviewedAt'>,
  teamUsers: ApproverUser[],
): boolean {
  if (!user?.email?.trim() || document.reviewedAt) return false;
  const required = resolveAllDesignatedReviewerEmails(document, teamUsers);
  const userEmail = user.email.trim().toLowerCase();
  if (!required.includes(userEmail)) {
    const designated = listDesignatedReviewerLabels(document);
    const match = designated.some(
      (label) =>
        label.toLowerCase() === user.name.trim().toLowerCase() ||
        label.toLowerCase() === userEmail,
    );
    if (!match) return false;
  }
  return !hasReviewerSigned(document.reviewSignoffs, userEmail);
}

export function isPendingMultiReview(
  document: Pick<
    DocumentRecord,
    'status' | 'submittedAt' | 'reviewedAt' | 'owner' | 'additionalReviewers' | 'reviewSignoffs'
  >,
): boolean {
  if (document.status !== 'Draft' || !document.submittedAt || document.reviewedAt) return false;
  const requiredCount = Math.max(listDesignatedReviewerLabels(document).length, 1);
  return (document.reviewSignoffs ?? []).length < requiredCount;
}

export function formatReviewersSummary(
  document: Pick<DocumentRecord, 'owner' | 'additionalReviewers'>,
): string {
  return listDesignatedReviewerLabels(document).join(', ') || '—';
}