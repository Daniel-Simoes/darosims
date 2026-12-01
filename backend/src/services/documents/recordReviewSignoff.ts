import {
  areAllReviewersSignedOff,
  formatReviewedByFromSignoffs,
  hasReviewerSigned,
  isAuthUserOutstandingReviewer,
  type ReviewSignoff,
} from '@/lib/documentReviewers';
import { isPendingDocumentReview } from '@/lib/documentApproval';
import { isExternalControlDocument } from '@/lib/documentOrigin';
import { getDocumentById, updateDocument } from '@/lib/documents';
import { normalizeTeamEmail } from '@/lib/legacyEmails';
import type { DocumentRecord } from '@/types';

function normalizeEmail(email: string): string {
  return normalizeTeamEmail(email) ?? email.trim().toLowerCase();
}

export async function recordReviewSignoff(
  documentId: string,
  auth: { email: string; name: string },
): Promise<{ document: DocumentRecord; reviewComplete: boolean }> {
  const existing = await getDocumentById(documentId);
  if (!existing) {
    throw new Error('Document not found');
  }
  if (isExternalControlDocument(existing)) {
    throw new Error('External references do not require a review step');
  }
  if (!isPendingDocumentReview(existing)) {
    throw new Error('Document is not awaiting review');
  }

  const outstanding = await isAuthUserOutstandingReviewer(auth.email, existing);
  if (!outstanding) {
    if (hasReviewerSigned(existing.reviewSignoffs, auth.email)) {
      throw new Error('You have already recorded review for this document');
    }
    throw new Error('Only the assigned reviewer can review this submission');
  }

  const at = new Date().toISOString();
  const signoffs: ReviewSignoff[] = [
    ...(existing.reviewSignoffs ?? []),
    { email: normalizeEmail(auth.email), name: auth.name.trim(), at },
  ];

  const withSignoff = await updateDocument(documentId, { reviewSignoffs: signoffs });
  if (!withSignoff) {
    throw new Error('Document not found');
  }

  const allSigned = await areAllReviewersSignedOff(withSignoff);
  if (!allSigned) {
    return { document: withSignoff, reviewComplete: false };
  }

  const completed = await updateDocument(documentId, {
    reviewedAt: at,
    reviewedBy: formatReviewedByFromSignoffs(signoffs),
    reviewSignoffs: undefined,
  });

  return { document: completed ?? withSignoff, reviewComplete: true };
}