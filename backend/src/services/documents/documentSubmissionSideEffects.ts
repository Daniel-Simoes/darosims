import { createDocumentEvent, getLatestSubmissionType } from '@/lib/documentEvents';
import { resolveDocumentOwnerEmail } from '@/lib/documentOwnership';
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
  const reviewerEmail = normalizeTeamEmail(await resolveDocumentOwnerEmail(document.owner));

  await createDocumentEvent({
    documentId: document.id,
    type: submissionType,
    actorEmail: auth.email,
    actorName: auth.name,
    metadata: {
      ...(reviewerEmail ? { recipientEmail: reviewerEmail } : {}),
      ...(live?.approvalMeetingId ? { approvalMeetingId: live.approvalMeetingId } : {}),
      ...(live?.meetingScheduledAt ? { meetingScheduledAt: live.meetingScheduledAt } : {}),
      ...(live?.meetingTimezone ? { meetingTimezone: live.meetingTimezone } : {}),
    },
  });

  const selfService = await isSelfServiceDocumentWorkflow(document);

  if (reviewerEmail && !selfService && shouldNotifyUser(reviewerEmail, auth.email)) {
    const isResubmit = submissionType === 'resubmitted';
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