import type { ApprovalMeetingRecord } from '@/types';

/** When no end time was scheduled, joining is allowed until this long after the start. */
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

export function assertMeetingJoinAllowed(meeting: ApprovalMeetingRecord): void {
  if (meeting.status === 'completed') {
    throw new Error('This live session has already ended');
  }
  if (meeting.status === 'cancelled') {
    throw new Error('This live session was cancelled');
  }
  if (isMeetingJoinWindowExpired(meeting)) {
    throw new Error('The scheduled live session window has ended');
  }
}