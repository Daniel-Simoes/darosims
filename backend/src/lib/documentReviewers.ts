import { findUserEmailByName } from '@/repositories/users/userRepository';
import { normalizeTeamEmail } from '@/lib/legacyEmails';
import type { DocumentRecord } from '@/types';

export type ReviewSignoff = {
  email: string;
  name: string;
  at: string;
};

function normalizeEmail(email: string): string {
  return normalizeTeamEmail(email) ?? email.trim().toLowerCase();
}

export function listDesignatedReviewerLabels(
  document: Pick<DocumentRecord, 'owner' | 'additionalReviewers'>,
): string[] {
  const primary = document.owner?.trim() ?? '';
  const extras = (document.additionalReviewers ?? []).map((value) => value.trim()).filter(Boolean);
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

export async function resolveAllDesignatedReviewerEmails(
  document: Pick<DocumentRecord, 'owner' | 'additionalReviewers'>,
): Promise<string[]> {
  const labels = listDesignatedReviewerLabels(document);
  const emails: string[] = [];
  for (const label of labels) {
    const email = await resolveLabelToEmail(label);
    if (email && !emails.includes(email)) emails.push(email);
  }
  return emails;
}

export function hasReviewerSigned(signoffs: ReviewSignoff[] | undefined, email: string): boolean {
  const normalized = normalizeEmail(email);
  return (signoffs ?? []).some((entry) => normalizeEmail(entry.email) === normalized);
}

export async function areAllReviewersSignedOff(
  document: Pick<DocumentRecord, 'owner' | 'additionalReviewers' | 'reviewSignoffs' | 'reviewedAt'>,
): Promise<boolean> {
  if (document.reviewedAt) return true;
  const required = await resolveAllDesignatedReviewerEmails(document);
  if (required.length === 0) return false;
  return required.every((email) => hasReviewerSigned(document.reviewSignoffs, email));
}

export async function isAuthUserOutstandingReviewer(
  userEmail: string,
  document: Pick<DocumentRecord, 'owner' | 'additionalReviewers' | 'reviewSignoffs' | 'reviewedAt'>,
): Promise<boolean> {
  if (document.reviewedAt) return false;
  const required = await resolveAllDesignatedReviewerEmails(document);
  const normalizedUser = normalizeEmail(userEmail);
  if (!required.includes(normalizedUser)) return false;
  return !hasReviewerSigned(document.reviewSignoffs, normalizedUser);
}

export function formatReviewedByFromSignoffs(signoffs: ReviewSignoff[]): string {
  return signoffs.map((entry) => entry.name.trim() || entry.email).join('; ');
}