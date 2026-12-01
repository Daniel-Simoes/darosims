import {
  getDesignatedApprover,
  isAuthUserDesignatedApprover,
  resolveAllDesignatedApproverEmails,
  resolveDesignatedApproverEmail,
} from '@/lib/documentApproval';
import { isExternalControlDocument } from '@/lib/documentOrigin';
import { hasApproverSigned } from '@/lib/documentApprovers';
import {
  hasReviewerSigned,
  isAuthUserOutstandingReviewer,
  listDesignatedReviewerLabels,
  resolveAllDesignatedReviewerEmails,
} from '@/lib/documentReviewers';
import {
  isAuthUserDocumentOwner,
  resolveDocumentOwnerEmail,
} from '@/lib/documentOwnership';
import { normalizeTeamEmail } from '@/lib/legacyEmails';
import { findUserByEmail } from '@/repositories/users/userRepository';
import type {
  ApprovalMeetingParticipant,
  ApprovalMeetingParticipantRole,
  ApprovalMeetingRecord,
  DocumentRecord,
  MeetingDecisionRecord,
} from '@/types';

export async function resolveReviewerApproverEmails(
  document: Pick<
    DocumentRecord,
    'owner' | 'approver' | 'additionalApprovers' | 'additionalReviewers' | 'documentOrigin'
  >,
): Promise<{
  reviewerEmail: string;
  reviewerEmails: string[];
  approverEmail: string;
  approverEmails: string[];
}> {
  const approverEmails = await resolveAllDesignatedApproverEmails(document);
  const approverEmail = approverEmails[0] ?? (await resolveDesignatedApproverEmail(document));

  if (isExternalControlDocument(document)) {
    if (!approverEmail || approverEmails.length === 0) {
      throw new Error('Document approver could not be resolved');
    }
    const primary = normalizeTeamEmail(approverEmail) ?? approverEmail;
    return {
      reviewerEmail: primary,
      reviewerEmails: [],
      approverEmail: primary,
      approverEmails,
    };
  }

  const reviewerEmails = await resolveAllDesignatedReviewerEmails(document);
  const fallbackReviewer = await resolveDocumentOwnerEmail(document.owner);
  const primaryReviewer =
    reviewerEmails[0] ??
    (fallbackReviewer ? (normalizeTeamEmail(fallbackReviewer) ?? fallbackReviewer) : '');
  if (!primaryReviewer) {
    throw new Error('Document reviewer (owner) could not be resolved');
  }
  if (!approverEmail || approverEmails.length === 0) {
    throw new Error('Document approver could not be resolved');
  }

  return {
    reviewerEmail: primaryReviewer,
    reviewerEmails: reviewerEmails.length ? reviewerEmails : [primaryReviewer],
    approverEmail: normalizeTeamEmail(approverEmail) ?? approverEmail,
    approverEmails,
  };
}

export async function buildMeetingParticipants(
  document: Pick<
    DocumentRecord,
    | 'owner'
    | 'approver'
    | 'additionalApprovers'
    | 'additionalReviewers'
    | 'createdBy'
    | 'documentOrigin'
  >,
  roles: {
    reviewerEmail: string;
    reviewerEmails: string[];
    approverEmail: string;
    approverEmails: string[];
  },
): Promise<ApprovalMeetingParticipant[]> {
  const authorEmail = normalizeTeamEmail(document.createdBy) ?? document.createdBy.trim().toLowerCase();
  const authorUser = await findUserByEmail(authorEmail);

  const reviewerLabels = listDesignatedReviewerLabels(document);
  const approverLabels = listDesignatedApproverLabelsFromDoc(document);

  const participants: ApprovalMeetingParticipant[] = [
    {
      role: 'author',
      email: authorEmail,
      displayName: authorUser?.name ?? authorEmail,
    },
  ];

  if (!isExternalControlDocument(document)) {
    for (let index = 0; index < roles.reviewerEmails.length; index += 1) {
      const reviewerEmail = roles.reviewerEmails[index];
      const reviewerUser = await findUserByEmail(reviewerEmail);
      const label = reviewerLabels[index] ?? document.owner?.trim() ?? reviewerEmail;
      participants.push({
        role: 'reviewer',
        email: reviewerEmail,
        displayName: reviewerUser?.name ?? label ?? reviewerEmail,
      });
    }
  }

  for (let index = 0; index < roles.approverEmails.length; index += 1) {
    const approverEmail = roles.approverEmails[index];
    const approverUser = await findUserByEmail(approverEmail);
    const label = approverLabels[index] ?? getDesignatedApprover(document);
    participants.push({
      role: 'approver',
      email: approverEmail,
      displayName: approverUser?.name ?? label ?? approverEmail,
    });
  }

  return participants;
}

function listDesignatedApproverLabelsFromDoc(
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

export async function getAuthUserMeetingRole(
  userEmail: string,
  meeting: ApprovalMeetingRecord,
): Promise<ApprovalMeetingParticipantRole | null> {
  const normalized = normalizeTeamEmail(userEmail) ?? userEmail.trim().toLowerCase();
  const roles = meeting.participants
    .filter((entry) => (normalizeTeamEmail(entry.email) ?? entry.email.toLowerCase()) === normalized)
    .map((entry) => entry.role);

  if (roles.length === 0) return null;
  if (roles.includes('reviewer')) return 'reviewer';
  if (roles.includes('approver')) return 'approver';
  if (roles.includes('author')) return 'author';
  return roles[0] ?? null;
}

export async function canAuthUserAccessApprovalMeeting(
  userEmail: string,
  meeting: ApprovalMeetingRecord,
): Promise<boolean> {
  return (await getAuthUserMeetingRole(userEmail, meeting)) !== null;
}

/** Server-side role validation against the live document (not only snapshot). */
export async function assertUserIsDocumentReviewer(
  userEmail: string,
  document: Pick<DocumentRecord, 'owner' | 'additionalReviewers' | 'reviewSignoffs' | 'reviewedAt'>,
): Promise<void> {
  if (await isAuthUserOutstandingReviewer(userEmail, document)) return;
  if (await isAuthUserDocumentOwner(userEmail, document.owner)) return;
  throw new Error('Only the assigned reviewer can act in this live approval meeting');
}

export async function assertUserIsDocumentApprover(
  userEmail: string,
  document: Pick<DocumentRecord, 'owner' | 'approver' | 'approvedBy'>,
): Promise<void> {
  if (!(await isAuthUserDesignatedApprover(userEmail, document))) {
    throw new Error('Only the designated approver can act in this live approval meeting');
  }
}

function normalizedMeetingEmail(email: string): string {
  return normalizeTeamEmail(email) ?? email.trim().toLowerCase();
}

/** Live meeting binding: decision reviewer and/or meeting participant reviewer. */
export function isLiveMeetingReviewerActor(
  userEmail: string,
  meeting: ApprovalMeetingRecord,
  decision: Pick<MeetingDecisionRecord, 'reviewerEmail' | 'reviewerEmails' | 'reviewSignoffs'>,
): boolean {
  const normalizedUser = normalizedMeetingEmail(userEmail);
  const signoffs = decision.reviewSignoffs ?? [];
  if (hasReviewerSigned(signoffs, normalizedUser)) return false;

  const reviewerEmails =
    decision.reviewerEmails?.length ?
      decision.reviewerEmails.map((email) => normalizedMeetingEmail(email))
    : [normalizedMeetingEmail(decision.reviewerEmail)];

  if (reviewerEmails.includes(normalizedUser)) return true;

  return meeting.participants.some(
    (participant) =>
      participant.role === 'reviewer' &&
      normalizedMeetingEmail(participant.email) === normalizedUser &&
      !hasReviewerSigned(signoffs, participant.email),
  );
}

/** Live meeting binding: decision approver and/or meeting participant approver. */
export function isLiveMeetingApproverActor(
  userEmail: string,
  meeting: ApprovalMeetingRecord,
  decision: Pick<MeetingDecisionRecord, 'approverEmail' | 'approverEmails' | 'approvalSignoffs'>,
): boolean {
  const normalizedUser = normalizedMeetingEmail(userEmail);
  const signoffs = decision.approvalSignoffs ?? [];
  if (hasApproverSigned(signoffs, normalizedUser)) return false;

  const approverEmails =
    decision.approverEmails?.length ?
      decision.approverEmails.map((email) => normalizedMeetingEmail(email))
    : [normalizedMeetingEmail(decision.approverEmail)];

  if (approverEmails.includes(normalizedUser)) return true;

  return meeting.participants.some(
    (participant) =>
      participant.role === 'approver' &&
      normalizedMeetingEmail(participant.email) === normalizedUser &&
      !hasApproverSigned(signoffs, participant.email),
  );
}