import type { ApprovalMeetingRecord } from '../../types/approvalMeetings';

export const DEFAULT_MEETING_JOIN_WINDOW_MS = 2 * 60 * 60 * 1000;

export function getMeetingJoinWindowEnd(meeting: ApprovalMeetingRecord): Date {
  if (meeting.scheduledEndsAt?.trim()) {
    return new Date(meeting.scheduledEndsAt);
  }
  const start = new Date(meeting.scheduledStartsAt);
  return new Date(start.getTime() + DEFAULT_MEETING_JOIN_WINDOW_MS);
}

export function isMeetingJoinWindowExpired(
  meeting: ApprovalMeetingRecord,
  now: Date = new Date(),
): boolean {
  if (meeting.status === 'completed' || meeting.status === 'cancelled') {
    return true;
  }
  return now.getTime() > getMeetingJoinWindowEnd(meeting).getTime();
}

export function isMeetingPastLiveWindow(meeting: ApprovalMeetingRecord, now: Date = new Date()): boolean {
  if (meeting.status === 'completed' || meeting.status === 'cancelled') {
    return false;
  }
  return now.getTime() > getMeetingJoinWindowEnd(meeting).getTime();
}

export function canJoinLiveMeeting(meeting: ApprovalMeetingRecord): boolean {
  if (isMeetingJoinWindowExpired(meeting)) return false;
  if (meetingLiveStatusDisplay(meeting).statusKey === 'expired') return false;
  return meeting.status === 'scheduled' || meeting.status === 'in_progress';
}

/** Decision row copy on the document meetings panel (live session ended without approve/reject). */
export function meetingDecisionPanelLabel(
  meeting: ApprovalMeetingRecord,
  decisionStatus?: string,
): string {
  const status = decisionStatus?.trim() || 'pending';
  if (meetingLiveStatusDisplay(meeting).statusKey !== 'expired') {
    return status;
  }
  if (status === 'approved' || status === 'rejected') return status;
  return 'incomplete';
}

const MEETING_SCHEDULE_FMT: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
};

function calendarDayInTimezone(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
}

function formatMeetingInstant(iso: string, timeZone: string, options?: Intl.DateTimeFormatOptions): string {
  try {
    return new Date(iso).toLocaleString('en-GB', { ...MEETING_SCHEDULE_FMT, ...options, timeZone });
  } catch {
    return iso;
  }
}

export function formatMeetingStartChip(meeting: ApprovalMeetingRecord): string {
  return formatMeetingInstant(meeting.scheduledStartsAt, meeting.timezone);
}

export function formatMeetingEndChip(meeting: ApprovalMeetingRecord): string {
  const endIso = getMeetingJoinWindowEnd(meeting).toISOString();
  return `${formatMeetingInstant(endIso, meeting.timezone)} (${meeting.timezone})`;
}

/** Human-readable scheduled live window in the meeting timezone (start – end). */
export function formatMeetingLiveWindow(meeting: ApprovalMeetingRecord): string {
  const timeZone = meeting.timezone;
  const startIso = meeting.scheduledStartsAt;
  const endIso = getMeetingJoinWindowEnd(meeting).toISOString();
  const start = formatMeetingInstant(startIso, timeZone);
  const sameDay = calendarDayInTimezone(startIso, timeZone) === calendarDayInTimezone(endIso, timeZone);
  const end = sameDay
    ? formatMeetingInstant(endIso, timeZone, { day: undefined, month: undefined, year: undefined })
    : formatMeetingInstant(endIso, timeZone);
  return `${start} – ${end}`;
}

export function meetingLiveStatusDisplay(meeting: ApprovalMeetingRecord): {
  statusKey: ApprovalMeetingRecord['status'] | 'expired';
  label: string;
} {
  const now = new Date();
  const windowEnded = now.getTime() > getMeetingJoinWindowEnd(meeting).getTime();

  if (meeting.status === 'cancelled') {
    return { statusKey: 'cancelled', label: 'CANCELLED' };
  }

  if (windowEnded) {
    return { statusKey: 'expired', label: 'LIVE ENDED' };
  }

  switch (meeting.status) {
    case 'in_progress':
      return { statusKey: 'in_progress', label: 'IN PROGRESS' };
    case 'scheduled':
      return { statusKey: 'scheduled', label: 'SCHEDULED' };
    case 'completed':
      return { statusKey: 'completed', label: 'COMPLETED' };
    default:
      return { statusKey: 'scheduled', label: 'SCHEDULED' };
  }
}