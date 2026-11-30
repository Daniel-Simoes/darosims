import {
  areAllApproversSignedOff,
  formatApprovedByFromSignoffs,
  hasApproverSigned,
  isAuthUserOutstandingApprover,
  type ApprovalSignoff,
} from '@/lib/documentApprovers';
import { isPendingDocumentApproval, isPendingDocumentReview } from '@/lib/documentApproval';
import { getDocumentById, updateDocument } from '@/lib/documents';
import { normalizeTeamEmail } from '@/lib/legacyEmails';
import type { DocumentRecord } from '@/types';
import { finalizeDocumentApproval } from './finalizeDocumentApproval';

function normalizeEmail(email: string): string {
  return normalizeTeamEmail(email) ?? email.trim().toLowerCase();
}

export async function recordApprovalSignoff(
  documentId: string,
  auth: { email: string; name: string },
  options?: { meetingApproverEmail?: string },
): Promise<{
  document: DocumentRecord;
  fullyApproved: boolean;
  archivedOnApprove: Awaited<ReturnType<typeof finalizeDocumentApproval>>['archivedOnApprove'];
}> {
  const existing = await getDocumentById(documentId);
  if (!existing) {
    throw new Error('Document not found');
  }
  if (isPendingDocumentReview(existing)) {
    throw new Error('Complete the review step before approving this document');
  }
  if (!isPendingDocumentApproval(existing)) {
    throw new Error('Document is not awaiting final approval');
  }

  const liveMeetingApproverOk = Boolean(
    options?.meetingApproverEmail?.trim() &&
      normalizeEmail(options.meetingApproverEmail) === normalizeEmail(auth.email),
  );

  const outstanding =
    liveMeetingApproverOk ||
    (await isAuthUserOutstandingApprover(auth.email, existing));

  if (!outstanding) {
    if (hasApproverSigned(existing.approvalSignoffs, auth.email)) {
      throw new Error('You have already recorded final approval for this document');
    }
    throw new Error('Only the designated approver can approve this document');
  }

  const at = new Date().toISOString();
  const signoffs: ApprovalSignoff[] = [
    ...(existing.approvalSignoffs ?? []),
    { email: normalizeEmail(auth.email), name: auth.name.trim(), at },
  ];

  const withSignoff = await updateDocument(documentId, { approvalSignoffs: signoffs });
  if (!withSignoff) {
    throw new Error('Document not found');
  }

  const allSigned = await areAllApproversSignedOff(withSignoff);
  if (!allSigned) {
    return { document: withSignoff, fullyApproved: false, archivedOnApprove: null };
  }

  const { document, archivedOnApprove } = await finalizeDocumentApproval(documentId, auth, {
    meetingApproverEmail: options?.meetingApproverEmail,
    approvedByOverride: formatApprovedByFromSignoffs(signoffs),
    skipSignoffCheck: true,
  });

  return { document, fullyApproved: true, archivedOnApprove };
}