import { resolveAllDesignatedApproverEmails } from '@/lib/documentApprovers';
import { createDocumentEvent, getLatestSubmissionType } from '@/lib/documentEvents';
import { isExternalControlDocument } from '@/lib/documentOrigin';
import { resolveAllDesignatedReviewerEmails } from '@/lib/documentReviewers';
import { normalizeTeamEmail } from '@/lib/legacyEmails';
import { createNotification } from '@/lib/notifications';
import {
  isSelfServiceDocumentWorkflow,
  shouldNotifyUser,
} from '@/lib/documentWorkflowNotifications';
import type { DocumentRecord } from '@/types';

type AuthActor = { email: string; name: string };

export type LiveSubmissionContext = {
  approvalMeetingId?: string;
  meetingScheduledAt?: string;
  meetingTimezone?: string;
};

/** Same audit trail and notifications as POST /api/documents/:id/submit (standard workflow). */
export async function recordDocumentSubmissionSideEffects(
  document: DocumentRecord,
  auth: AuthActor,
  live?: LiveSubmissionContext,
): Promise<void> {
  const submissionType = await getLatestSubmissionType(document.id);
  const selfService = await isSelfServiceDocumentWorkflow(document);
  const isResubmit = submissionType === 'resubmitted';

  if (isExternalControlDocument(document)) {
    const approverEmails = (await resolveAllDesignatedApproverEmails(document)).map(
      (email) => normalizeTeamEmail(email) ?? email,
    );
    const primaryApprover = approverEmails[0];

    await createDocumentEvent({
      documentId: document.id,
      type: submissionType,
      actorEmail: auth.email,
      actorName: auth.name,
      metadata: {
        ...(primaryApprover ? { recipientEmail: primaryApprover } : {}),
        ...(live?.approvalMeetingId ? { approvalMeetingId: live.approvalMeetingId } : {}),
        ...(live?.meetingScheduledAt ? { meetingScheduledAt: live.meetingScheduledAt } : {}),
        ...(live?.meetingTimezone ? { meetingTimezone: live.meetingTimezone } : {}),
      },
    });

    for (const approverEmail of approverEmails) {
      if (!approverEmail || selfService || !shouldNotifyUser(approverEmail, auth.email)) continue;
      await createNotification({
        recipientEmail: approverEmail,
        documentId: document.id,
        type: 'approval_request',
        title: isResubmit ? 'External document resubmitted for approval' : 'External document pending approval',
        actorName: auth.name,
        message: isResubmit
          ? `${auth.name} resubmitted external reference "${document.title}" for your approval.`
          : `${auth.name} sent external reference "${document.title}" for your final approval.`,
        approvalMeetingId: live?.approvalMeetingId,
      });
    }
    return;
  }

  const reviewerEmails = (await resolveAllDesignatedReviewerEmails(document)).map(
    (email) => normalizeTeamEmail(email) ?? email,
  );
  const primaryReviewer = reviewerEmails[0];

  await createDocumentEvent({
    documentId: document.id,
    type: submissionType,
    actorEmail: auth.email,
    actorName: auth.name,
    metadata: {
      ...(primaryReviewer ? { recipientEmail: primaryReviewer } : {}),
      ...(live?.approvalMeetingId ? { approvalMeetingId: live.approvalMeetingId } : {}),
      ...(live?.meetingScheduledAt ? { meetingScheduledAt: live.meetingScheduledAt } : {}),
      ...(live?.meetingTimezone ? { meetingTimezone: live.meetingTimezone } : {}),
    },
  });

  for (const reviewerEmail of reviewerEmails) {
    if (!reviewerEmail || selfService || !shouldNotifyUser(reviewerEmail, auth.email)) continue;
    await createNotification({
      recipientEmail: reviewerEmail,
      documentId: document.id,
      type: 'review_request',
      title: isResubmit ? 'Document resubmitted for review' : 'Document pending review',
      actorName: auth.name,
      message: isResubmit
        ? `${auth.name} resubmitted "${document.title}" for your review.`
        : `${auth.name} sent "${document.title}" for your review.`,
      approvalMeetingId: live?.approvalMeetingId,
    });
  }
}