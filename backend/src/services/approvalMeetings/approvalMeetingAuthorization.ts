import {
  getDesignatedApprover,
  isAuthUserDesignatedApprover,
  resolveAllDesignatedApproverEmails,
  resolveDesignatedApproverEmail,
} from '@/lib/documentApproval';
import { hasApproverSigned } from '@/lib/documentApprovers';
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
  document: Pick<DocumentRecord, 'owner' | 'approver' | 'additionalApprovers'>,
): Promise<{ reviewerEmail: string; approverEmail: string; approverEmails: string[] }> {
  const reviewerEmail = await resolveDocumentOwnerEmail(document.owner);
  const approverEmails = await resolveAllDesignatedApproverEmails(document);
  const approverEmail = approverEmails[0] ?? (await resolveDesignatedApproverEmail(document));

  if (!reviewerEmail) {
    throw new Error('Document reviewer (owner) could not be resolved');
  }
  if (!approverEmail || approverEmails.length === 0) {
    throw new Error('Document approver could not be resolved');
  }

  return {
    reviewerEmail: normalizeTeamEmail(reviewerEmail) ?? reviewerEmail,
    approverEmail: normalizeTeamEmail(approverEmail) ?? approverEmail,
    approverEmails,
  };
}

export async function buildMeetingParticipants(
  document: Pick<DocumentRecord, 'owner' | 'approver' | 'additionalApprovers' | 'createdBy'>,
  roles: { reviewerEmail: string; approverEmail: string; approverEmails: string[] },
): Promise<ApprovalMeetingParticipant[]> {
  const authorEmail = normalizeTeamEmail(document.createdBy) ?? document.createdBy.trim().toLowerCase();
  const authorUser = await findUserByEmail(authorEmail);

  const reviewerUser = await findUserByEmail(roles.reviewerEmail);
  const labels = listDesignatedApproverLabelsFromDoc(document);

  const participants: ApprovalMeetingParticipant[] = [
    {
      role: 'author',
      email: authorEmail,
      displayName: authorUser?.name ?? authorEmail,
    },
    {
      role: 'reviewer',
      email: roles.reviewerEmail,
      displayName: reviewerUser?.name ?? document.owner?.trim() ?? roles.reviewerEmail,
    },
  ];

  for (let index = 0; index < roles.approverEmails.length; index += 1) {
    const approverEmail = roles.approverEmails[index];
    const approverUser = await findUserByEmail(approverEmail);
    const label = labels[index] ?? getDesignatedApprover(document);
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
  document: Pick<DocumentRecord, 'owner'>,
): Promise<void> {
  if (!(await isAuthUserDocumentOwner(userEmail, document.owner))) {
    throw new Error('Only the assigned reviewer can act in this live approval meeting');
  }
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