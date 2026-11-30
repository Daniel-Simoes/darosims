import type { Participant } from 'livekit-client';
import type {
  ApprovalMeetingParticipantRole,
  ApprovalMeetingRecord,
  MeetingDecisionRecord,
} from '../../../types/approvalMeetings';
import { normalizeTeamEmail } from '../../../lib/legacyEmails';
import { parseLiveKitParticipantMetadata } from './participantRole';

export const LIVE_WORKFLOW_ROLES: ApprovalMeetingParticipantRole[] = ['author', 'reviewer', 'approver'];

function normalizeParticipantEmail(email: string): string {
  return normalizeTeamEmail(email) ?? email.trim().toLowerCase();
}

/** Distinct people required in the room (reviewer and approver can be the same email). */
export function requiredWorkflowParticipantEmails(meeting: ApprovalMeetingRecord): string[] {
  const unique = new Set<string>();
  for (const participant of meeting.participants) {
    if (!LIVE_WORKFLOW_ROLES.includes(participant.role)) continue;
    unique.add(normalizeParticipantEmail(participant.email));
  }
  return [...unique];
}

export function getConnectedParticipantEmails(participants: Participant[]): Set<string> {
  const emails = new Set<string>();
  for (const participant of participants) {
    const identity = participant.identity?.trim();
    if (identity) emails.add(normalizeParticipantEmail(identity));
  }
  return emails;
}

export function areAllWorkflowParticipantsPresent(
  meeting: ApprovalMeetingRecord | null | undefined,
  liveParticipants: Participant[],
): boolean {
  if (!meeting) return false;
  const required = requiredWorkflowParticipantEmails(meeting);
  if (required.length === 0) return false;
  const connected = getConnectedParticipantEmails(liveParticipants);
  return required.every((email) => connected.has(email));
}

export function missingWorkflowParticipantEmails(
  meeting: ApprovalMeetingRecord | null | undefined,
  liveParticipants: Participant[],
): string[] {
  if (!meeting) return [];
  const connected = getConnectedParticipantEmails(liveParticipants);
  return requiredWorkflowParticipantEmails(meeting).filter((email) => !connected.has(email));
}

/** All workflow roles this user holds on the meeting (e.g. reviewer + approver for Rodrigo). */
export function meetingRolesForEmail(
  meeting: ApprovalMeetingRecord | null | undefined,
  userEmail: string | undefined,
): ApprovalMeetingParticipantRole[] {
  if (!meeting || !userEmail?.trim()) return [];
  const normalized = normalizeParticipantEmail(userEmail);
  const roles = meeting.participants
    .filter((p) => normalizeParticipantEmail(p.email) === normalized)
    .map((p) => p.role)
    .filter((r): r is ApprovalMeetingParticipantRole => LIVE_WORKFLOW_ROLES.includes(r));
  return [...new Set(roles)];
}

export function formatWaitingWorkflowParticipants(
  meeting: ApprovalMeetingRecord,
  missingEmails: string[],
): string {
  if (missingEmails.length === 0) return '';
  const labels = missingEmails.map((email) => {
    const participant = meeting.participants.find(
      (p) => normalizeParticipantEmail(p.email) === email,
    );
    return participant?.displayName?.trim() || email;
  });
  if (labels.length === 1) return `Waiting for ${labels[0]}`;
  if (labels.length === 2) return `Waiting for ${labels[0]} and ${labels[1]}`;
  return `Waiting for ${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

/** @deprecated Role-per-seat check; kept for diagnostics only. */
export function getConnectedWorkflowRoles(
  participants: Participant[],
): Set<ApprovalMeetingParticipantRole> {
  const roles = new Set<ApprovalMeetingParticipantRole>();
  for (const participant of participants) {
    const { role } = parseLiveKitParticipantMetadata(participant.metadata);
    if (role && LIVE_WORKFLOW_ROLES.includes(role)) {
      roles.add(role);
    }
  }
  return roles;
}

export function buildLiveWorkflowStatusLabel(options: {
  loading: boolean;
  decision: MeetingDecisionRecord | null | undefined;
  meeting: ApprovalMeetingRecord | null | undefined;
  allPresent: boolean;
  missingEmails: string[];
}): string {
  const { loading, decision, meeting, allPresent, missingEmails } = options;
  if (loading) return 'Loading…';

  switch (decision?.status) {
    case 'pending':
      return 'Ready for live review';
    case 'reviewed':
      return 'Review complete · Pending final approval';
    case 'approved':
      return 'Review approved · Document approved';
    case 'rejected':
      return 'Rejected';
    default:
      break;
  }

  if (!allPresent) {
    if (meeting && missingEmails.length > 0) {
      return formatWaitingWorkflowParticipants(meeting, missingEmails);
    }
    return 'Waiting for participants';
  }

  return 'Live approval';
}