import { findUserEmailByName } from '@/repositories/users/userRepository';
import { normalizeTeamEmail } from '@/lib/legacyEmails';
import type { DocumentRecord } from '@/types';

export type ApprovalSignoff = {
  email: string;
  name: string;
  at: string;
};

function normalizeEmail(email: string): string {
  return normalizeTeamEmail(email) ?? email.trim().toLowerCase();
}

/** Labels as stored on the document (names or emails). Primary + optional extras. */
export function listDesignatedApproverLabels(
  document: Pick<DocumentRecord, 'owner' | 'approver' | 'additionalApprovers'>,
): string[] {
  const primary = document.approver?.trim() || document.owner?.trim() || '';
  const extras = (document.additionalApprovers ?? []).map((value) => value.trim()).filter(Boolean);
  const merged: string[] = [];
  if (primary) merged.push(primary);
  for (const extra of extras) {
    if (!merged.some((entry) => entry.toLowerCase() === extra.toLowerCase())) {
      merged.push(extra);
    }
  }
  return merged;
}

async function resolveLabelToEmail(label: string): Promise<string | null> {
  const trimmed = label.trim();
  if (!trimmed) return null;
  if (trimmed.includes('@')) {
    return normalizeEmail(trimmed);
  }
  const fromName = await findUserEmailByName(trimmed);
  return fromName ? normalizeEmail(fromName) : null;
}

export async function resolveAllDesignatedApproverEmails(
  document: Pick<DocumentRecord, 'owner' | 'approver' | 'additionalApprovers'>,
): Promise<string[]> {
  const labels = listDesignatedApproverLabels(document);
  const emails: string[] = [];
  for (const label of labels) {
    const email = await resolveLabelToEmail(label);
    if (email && !emails.includes(email)) emails.push(email);
  }
  return emails;
}

export function hasApproverSigned(signoffs: ApprovalSignoff[] | undefined, email: string): boolean {
  const normalized = normalizeEmail(email);
  return (signoffs ?? []).some((entry) => normalizeEmail(entry.email) === normalized);
}

export async function areAllApproversSignedOff(
  document: Pick<
    DocumentRecord,
    'owner' | 'approver' | 'additionalApprovers' | 'approvalSignoffs'
  >,
): Promise<boolean> {
  const required = await resolveAllDesignatedApproverEmails(document);
  if (required.length === 0) return false;
  return required.every((email) => hasApproverSigned(document.approvalSignoffs, email));
}

export async function isAuthUserOutstandingApprover(
  userEmail: string,
  document: Pick<
    DocumentRecord,
    'owner' | 'approver' | 'additionalApprovers' | 'approvedBy' | 'approvalSignoffs'
  >,
): Promise<boolean> {
  const required = await resolveAllDesignatedApproverEmails(document);
  const normalizedUser = normalizeEmail(userEmail);
  if (!required.includes(normalizedUser)) return false;
  return !hasApproverSigned(document.approvalSignoffs, normalizedUser);
}

export function formatApprovedByFromSignoffs(signoffs: ApprovalSignoff[]): string {
  return signoffs.map((entry) => entry.name.trim() || entry.email).join('; ');
}