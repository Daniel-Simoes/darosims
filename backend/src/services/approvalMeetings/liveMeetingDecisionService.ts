import {
  findApprovalMeetingById,
  saveApprovalMeetingRecord,
} from '@/repositories/approvalMeetings/approvalMeetingRepository';
import {
  findMeetingDecisionByMeetingId,
  transitionMeetingDecisionRecord,
} from '@/repositories/approvalMeetings/meetingDecisionRepository';
import { buildDocumentContentFingerprint } from '@/lib/approvalMeetings/documentContentFingerprint';
import {
  getDocumentById,
  rejectDocumentForApproval,
  submitDocumentForApproval,
  updateDocument,
} from '@/lib/documents';
import { resolveDesignatedApproverEmail } from '@/lib/documentApproval';
import { isExternalControlDocument } from '@/lib/documentOrigin';
import { createDocumentEvent } from '@/lib/documentEvents';
import { createNotification } from '@/lib/notifications';
import { normalizeTeamEmail } from '@/lib/legacyEmails';
import {
  isSelfServiceDocumentWorkflow,
  shouldNotifyUser,
} from '@/lib/documentWorkflowNotifications';
import { recordApprovalSignoff } from '@/services/documents/recordApprovalSignoff';
import { recordReviewSignoff } from '@/services/documents/recordReviewSignoff';
import { resolveAllDesignatedApproverEmails } from '@/lib/documentApprovers';
import type {
  ApprovalMeetingRecord,
  DocumentRecord,
  MeetingDecisionRecord,
} from '@/types';
import {
  assertUserIsDocumentReviewer,
  canAuthUserAccessApprovalMeeting,
  isLiveMeetingApproverActor,
  isLiveMeetingReviewerActor,
} from './approvalMeetingAuthorization';
import { transitionMeetingStatus } from './approvalMeetingService';

type AuthActor = { email: string; name: string };

function normalizedEmail(email: string) {
  return normalizeTeamEmail(email) ?? email.trim().toLowerCase();
}

function assertMeetingActive(meeting: ApprovalMeetingRecord) {
  if (meeting.status !== 'in_progress') {
    throw new Error('Meeting must be in progress to record live approval decisions');
  }
}

function liveMeetingAuditMetadata(
  meeting: ApprovalMeetingRecord,
  extra?: Record<string, string | undefined>,
) {
  return {
    approvalMeetingId: meeting.id,
    meetingScheduledAt: meeting.scheduledStartsAt,
    meetingTimezone: meeting.timezone,
    ...extra,
  };
}

function assertDocumentBinding(meeting: ApprovalMeetingRecord, document: DocumentRecord) {
  const version = Number(document.version);
  const safeVersion = Number.isFinite(version) ? version : 1;
  if (safeVersion !== meeting.documentVersion) {
    throw new Error(
      `Document version changed (expected ${meeting.documentVersion}, current ${safeVersion})`,
    );
  }
  const fingerprint = buildDocumentContentFingerprint(document);
  if (fingerprint !== meeting.contentFingerprint) {
    throw new Error('Document content changed since this meeting was scheduled');
  }
}

function assertDocumentVersionBinding(meeting: ApprovalMeetingRecord, document: DocumentRecord) {
  const version = Number(document.version);
  const safeVersion = Number.isFinite(version) ? version : 1;
  if (safeVersion !== meeting.documentVersion) {
    throw new Error(
      `Document version changed (expected ${meeting.documentVersion}, current ${safeVersion})`,
    );
  }
}

async function loadMeetingContext(
  meetingId: string,
  auth: AuthActor,
  options?: { skipContentFingerprint?: boolean },
): Promise<{ meeting: ApprovalMeetingRecord; decision: MeetingDecisionRecord; document: DocumentRecord }> {
  const meeting = await findApprovalMeetingById(meetingId);
  if (!meeting) {
    throw new Error('Meeting not found');
  }
  if (!(await canAuthUserAccessApprovalMeeting(auth.email, meeting))) {
    throw new Error('You are not allowed to access this meeting');
  }

  const decision = await findMeetingDecisionByMeetingId(meetingId);
  if (!decision) {
    throw new Error('Meeting decision not found');
  }

  const document = await getDocumentById(meeting.documentId);
  if (!document) {
    throw new Error('Document not found');
  }

  assertMeetingActive(meeting);
  if (options?.skipContentFingerprint) {
    assertDocumentVersionBinding(meeting, document);
  } else {
    assertDocumentBinding(meeting, document);
  }

  return { meeting, decision, document };
}

async function ensureDocumentSubmittedForLive(document: DocumentRecord, submitterEmail: string) {
  if (document.submittedAt) {
    return document;
  }
  if (document.approvalWorkflow !== 'live') {
    throw new Error('Document must be submitted for approval before live decisions');
  }
  return submitDocumentForApproval(document.id, submitterEmail);
}

async function completeMeetingAfterTerminalDecision(meeting: ApprovalMeetingRecord) {
  if (meeting.status === 'completed' || meeting.status === 'cancelled') {
    return meeting;
  }
  const updated = transitionMeetingStatus(meeting, 'completed');
  await saveApprovalMeetingRecord(updated);
  await updateDocument(meeting.documentId, { activeApprovalMeetingId: undefined });
  return updated;
}

export async function recordLiveMeetingReview(
  meetingId: string,
  auth: AuthActor,
): Promise<{ meeting: ApprovalMeetingRecord; decision: MeetingDecisionRecord; document: DocumentRecord }> {
  const { meeting, document, decision: initialDecision } = await loadMeetingContext(meetingId, auth);
  if (isExternalControlDocument(document)) {
    throw new Error('External references do not require a live review step');
  }
  if (!isLiveMeetingReviewerActor(auth.email, meeting, initialDecision)) {
    throw new Error('Only the assigned reviewer for this meeting can mark the document as reviewed');
  }
  await assertUserIsDocumentReviewer(auth.email, document);

  let workingDoc = await ensureDocumentSubmittedForLive(document, meeting.createdBy);
  const { document: afterSignoff, reviewComplete } = await recordReviewSignoff(workingDoc.id, auth);
  workingDoc = afterSignoff;

  const reviewerEmail = normalizedEmail(auth.email);
  const signoffs = workingDoc.reviewSignoffs ?? [];
  const approverEmails = await resolveAllDesignatedApproverEmails(workingDoc);
  const approverEmail = approverEmails[0] ?? (await resolveDesignatedApproverEmail(workingDoc));

  let decision: MeetingDecisionRecord;
  if (reviewComplete) {
    const reviewedAt = new Date().toISOString();
    decision = await transitionMeetingDecisionRecord(meetingId, 'pending', (current) => ({
      ...current,
      status: 'reviewed',
      reviewedAt,
      reviewedBy: workingDoc.reviewedBy ?? reviewerEmail,
      reviewSignoffs: undefined,
    }));

    await createDocumentEvent({
      documentId: workingDoc.id,
      type: 'reviewed',
      actorEmail: auth.email,
      actorName: auth.name,
      metadata: liveMeetingAuditMetadata(meeting, {
        meetingDecisionId: decision.id,
        recipientEmail: approverEmail ?? undefined,
      }),
    });

    await createDocumentEvent({
      documentId: workingDoc.id,
      type: 'approval_meeting_reviewed',
      actorEmail: auth.email,
      actorName: auth.name,
      metadata: {
        approvalMeetingId: meeting.id,
        meetingDecisionId: decision.id,
      },
    });

    const selfService = await isSelfServiceDocumentWorkflow(workingDoc);

    for (const recipient of approverEmails) {
      if (!recipient || selfService || !shouldNotifyUser(recipient, auth.email)) continue;
      await createNotification({
        recipientEmail: recipient,
        documentId: workingDoc.id,
        type: 'approval_request',
        title: 'Document ready for approval',
        actorName: auth.name,
        message: `${auth.name} reviewed "${workingDoc.title}" in Daros Live and sent it to you for final approval.`,
        approvalMeetingId: meeting.id,
      });
    }

    if (workingDoc.createdBy && !selfService && shouldNotifyUser(workingDoc.createdBy, auth.email)) {
      await createNotification({
        recipientEmail: workingDoc.createdBy,
        documentId: workingDoc.id,
        type: 'document_reviewed',
        title: 'Document reviewed',
        actorName: auth.name,
        message: `${auth.name} reviewed your document "${workingDoc.title}" during the live session.`,
        approvalMeetingId: meeting.id,
      });
    }
  } else {
    decision = await transitionMeetingDecisionRecord(meetingId, 'pending', (current) => ({
      ...current,
      reviewSignoffs: signoffs,
    }));

    await createDocumentEvent({
      documentId: workingDoc.id,
      type: 'reviewed',
      actorEmail: auth.email,
      actorName: auth.name,
      metadata: liveMeetingAuditMetadata(meeting, {
        meetingDecisionId: decision.id,
        partial: 'true',
      }),
    });
  }

  return { meeting, decision, document: workingDoc };
}

export async function recordLiveMeetingApprove(
  meetingId: string,
  auth: AuthActor,
): Promise<{ meeting: ApprovalMeetingRecord; decision: MeetingDecisionRecord; document: DocumentRecord }> {
  const { meeting, document } = await loadMeetingContext(meetingId, auth, { skipContentFingerprint: true });

  const decision = await findMeetingDecisionByMeetingId(meetingId);
  if (!decision || decision.status !== 'reviewed') {
    throw new Error('The reviewer must complete review before approval');
  }

  if (!isLiveMeetingApproverActor(auth.email, meeting, decision)) {
    throw new Error('Only the assigned approver for this meeting can approve');
  }

  const approverEmail = normalizedEmail(auth.email);

  const { document: approved, fullyApproved, archivedOnApprove } = await recordApprovalSignoff(
    document.id,
    auth,
    { meetingApproverEmail: approverEmail },
  );

  const signoffs = approved.approvalSignoffs ?? [];

  const nextDecision = await transitionMeetingDecisionRecord(meetingId, 'reviewed', (current) => ({
    ...current,
    ...(fullyApproved ?
      {
        status: 'approved' as const,
        approvedAt: new Date().toISOString(),
        approvedBy: approverEmail,
      }
    : {}),
    approvalSignoffs: signoffs,
  }));

  await createDocumentEvent({
    documentId: approved.id,
    type: 'approved',
    actorEmail: auth.email,
    actorName: auth.name,
    metadata: liveMeetingAuditMetadata(meeting, {
      version: String(approved.version),
      meetingDecisionId: nextDecision.id,
      approvalChannel: 'live_meeting',
      partial: fullyApproved ? undefined : 'true',
    }),
  });

  if (archivedOnApprove) {
    await createDocumentEvent({
      documentId: approved.id,
      type: 'version_archived',
      actorEmail: auth.email,
      actorName: auth.name,
      metadata: {
        version: String(archivedOnApprove.version),
        supersededByVersion: String(archivedOnApprove.supersededByVersion),
      },
    });
  }

  let persisted = approved;
  if (fullyApproved) {
    const selfService = await isSelfServiceDocumentWorkflow(approved);
    if (approved.createdBy && !selfService && shouldNotifyUser(approved.createdBy, auth.email)) {
      await createNotification({
        recipientEmail: approved.createdBy,
        documentId: approved.id,
        type: 'document_approved',
        title: 'Document approved',
        actorName: auth.name,
        message: `${auth.name} approved your document "${approved.title}" in Daros Live.`,
        approvalMeetingId: meeting.id,
      });
    }

    persisted =
      (await updateDocument(approved.id, {
        approvalWorkflow: 'standard',
        approvedViaLiveMeeting: true,
      })) ?? { ...approved, approvedViaLiveMeeting: true };
  }

  return {
    meeting,
    decision: nextDecision,
    document: persisted,
  };
}

export async function recordLiveMeetingReject(
  meetingId: string,
  auth: AuthActor,
  reason: string,
): Promise<{ meeting: ApprovalMeetingRecord; decision: MeetingDecisionRecord; document: DocumentRecord }> {
  const trimmed = reason.trim();
  if (!trimmed) {
    throw new Error('Rejection reason is required');
  }

  const { meeting, document } = await loadMeetingContext(meetingId, auth, { skipContentFingerprint: true });

  const decision = await findMeetingDecisionByMeetingId(meetingId);
  if (!decision || decision.status !== 'reviewed') {
    throw new Error('The reviewer must complete review before rejection at approval stage');
  }

  if (!isLiveMeetingApproverActor(auth.email, meeting, decision)) {
    throw new Error('Only the assigned approver for this meeting can reject');
  }

  const approverEmail = normalizedEmail(auth.email);

  const rejected = await rejectDocumentForApproval(document.id, auth.name, trimmed);

  const closedDecision = await transitionMeetingDecisionRecord(meetingId, 'reviewed', (current) => ({
    ...current,
    status: 'rejected',
    rejectedAt: new Date().toISOString(),
    rejectedBy: approverEmail,
    rejectionReason: trimmed,
  }));

  const completedMeeting = await completeMeetingAfterTerminalDecision(meeting);

  await createDocumentEvent({
    documentId: rejected.id,
    type: 'rejected',
    actorEmail: auth.email,
    actorName: auth.name,
    metadata: {
      reason: trimmed,
      rejectionStage: 'approval',
      approvalMeetingId: meeting.id,
      meetingDecisionId: closedDecision.id,
    },
  });

  await createDocumentEvent({
    documentId: rejected.id,
    type: 'approval_meeting_ended',
    actorEmail: auth.email,
    actorName: auth.name,
    metadata: {
      approvalMeetingId: completedMeeting.id,
      meetingDecisionId: closedDecision.id,
      action: 'rejected',
      reason: trimmed,
    },
  });

  if (rejected.createdBy && shouldNotifyUser(rejected.createdBy, auth.email)) {
    await createNotification({
      recipientEmail: rejected.createdBy,
      documentId: rejected.id,
      type: 'document_rejected',
      title: 'Document approval rejected',
      actorName: auth.name,
      message: `${auth.name} rejected "${rejected.title}" in Daros Live. Reason: ${trimmed}`,
      approvalMeetingId: meeting.id,
    });
  }

  await updateDocument(rejected.id, { approvalWorkflow: 'standard', activeApprovalMeetingId: undefined });

  return { meeting: completedMeeting, decision: closedDecision, document: rejected };
}