import { useEffect, useState } from 'react';
import { approvalMeetingsApi } from '../../../lib/api/approvalMeetings';
import type {
  ApprovalMeetingParticipant,
  ApprovalMeetingRecord,
  MeetingDecisionRecord,
} from '../../../types/approvalMeetings';
import { LiveMeetingJoinDialog } from '../../liveKit/components/LiveMeetingJoinDialog';
import {
  canJoinLiveMeeting,
  formatMeetingEndChip,
  formatMeetingStartChip,
  meetingLiveStatusDisplay,
} from '../../../lib/approvalMeetings/meetingJoinWindow';
import './DocumentLiveMeetingsPanel.css';

type MeetingBundle = {
  meeting: ApprovalMeetingRecord;
  decision: MeetingDecisionRecord | null;
};

interface DocumentLiveMeetingsPanelProps {
  documentId: string;
  canJoin: boolean;
}

function JoinButtonSpinner() {
  return (
    <svg
      className="dd-join-btn-spinner"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" strokeOpacity="0.35" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function participantInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || trimmed === '—') return '?';
  return trimmed.charAt(0).toUpperCase();
}

const LIVE_MEETINGS_INTRO = 'Scheduled live review sessions for this document.';

function LiveMeetingsSectionHeader() {
  return (
    <h3 className="dd-live-meetings-title">Daros Live meetings</h3>
  );
}

function MeetingCardIcon() {
  return (
    <span className="dd-live-meeting-card-icon" aria-hidden="true">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="5" width="14" height="14" rx="2" />
        <path d="M17 9l4-2v10l-4-2" />
      </svg>
    </span>
  );
}

export function DocumentLiveMeetingsPanel({
  documentId,
  canJoin,
}: DocumentLiveMeetingsPanelProps) {
  const [bundles, setBundles] = useState<MeetingBundle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [prepareJoinId, setPrepareJoinId] = useState<string | null>(null);
  const [prepareError, setPrepareError] = useState<string | null>(null);
  const [joinDialog, setJoinDialog] = useState<{
    meetingId: string;
    meeting: ApprovalMeetingRecord;
  } | null>(null);

  const handlePrepareJoin = async (meeting: ApprovalMeetingRecord) => {
    setPrepareError(null);
    if (!canJoinLiveMeeting(meeting)) {
      setPrepareError('The scheduled live session window has ended.');
      return;
    }
    setPrepareJoinId(meeting.id);
    try {
      const bundle = await approvalMeetingsApi.getMeeting(meeting.id);
      if (!bundle.authorization.canAccess) {
        setPrepareError('You are not allowed to join this meeting.');
        return;
      }
      setJoinDialog({ meetingId: meeting.id, meeting: bundle.meeting });
    } catch (err) {
      setPrepareError(err instanceof Error ? err.message : 'Could not open meeting');
    } finally {
      setPrepareJoinId(null);
    }
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    void approvalMeetingsApi
      .listDocumentMeetings(documentId)
      .then((data) => {
        if (active) setBundles(data.meetings);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load live meetings');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [documentId]);

  if (loading) {
    return (
      <section className="dd-live-meetings" aria-label="Daros Live meetings">
        <LiveMeetingsSectionHeader />
        <p className="dd-live-meetings-muted">Loading meeting history…</p>
      </section>
    );
  }

  if (error || bundles.length === 0) {
    return null;
  }

  return (
    <section className="dd-live-meetings" aria-label="Daros Live meetings">
      <LiveMeetingsSectionHeader />
      {prepareError ? (
        <p className="dd-live-meetings-muted dd-live-meetings-prepare-error" role="alert">
          {prepareError}
        </p>
      ) : null}
      <ul className="dd-live-meetings-list">
        {bundles.map(({ meeting, decision }) => {
          const liveStatus = meetingLiveStatusDisplay(meeting);
          const joinAllowed = canJoin && canJoinLiveMeeting(meeting);
          const showJoinControl = canJoin;

          return (
            <li
              key={meeting.id}
              className={`dd-live-meeting-card${
                liveStatus.statusKey === 'expired' ? ' dd-live-meeting-card-expired' : ''
              }`}
            >
              <div className="dd-live-meeting-card-layout">
                <div className="dd-live-meeting-card-main">
                  <div className="dd-live-meeting-card-icon-wrap">
                    <MeetingCardIcon />
                  </div>

                  <div className="dd-live-meeting-card-body">
                    <h4 className="dd-live-meeting-name">{meeting.title?.trim() || 'Live review'}</h4>
                    <p className="dd-live-meeting-card-intro">{LIVE_MEETINGS_INTRO}</p>
                    {decision?.rejectionReason ? (
                      <p className="dd-live-meeting-reject-reason">Reason: {decision.rejectionReason}</p>
                    ) : null}
                  </div>

                  <div className="dd-live-meeting-schedule-chips">
                    <span className="dd-live-meeting-chip">
                      <CalendarIcon />
                      {formatMeetingStartChip(meeting)}
                    </span>
                    <span className="dd-live-meeting-chip dd-live-meeting-chip-muted">
                      {formatMeetingEndChip(meeting)}
                    </span>
                  </div>
                </div>

                <div className="dd-live-meeting-card-vrule" aria-hidden="true" />

                <div className="dd-live-meeting-card-participants">
                  <div className="dd-live-meeting-participants-head">
                    <PeopleIcon />
                    <span className="dd-live-meeting-participants-label">Participants</span>
                  </div>
                  <MeetingParticipantAvatars participants={meeting.participants} />
                </div>

                <div className="dd-live-meeting-card-vrule" aria-hidden="true" />

                <div className="dd-live-meeting-card-aside">
                  <span
                    className={`dd-live-meeting-status-pill dd-live-meeting-status-${liveStatus.statusKey}`}
                  >
                    <span className="dd-live-meeting-status-dot" aria-hidden="true" />
                    {liveStatus.label}
                  </span>

                  <div className="dd-live-meeting-action-row">
                    {showJoinControl ? (
                      <button
                        type="button"
                        className={`dd-live-meeting-join-btn${prepareJoinId === meeting.id ? ' is-loading' : ''}${
                          !joinAllowed ? ' is-unavailable' : ''
                        }`}
                        disabled={prepareJoinId === meeting.id || !joinAllowed}
                        aria-busy={prepareJoinId === meeting.id}
                        title={!joinAllowed ? 'This live session window has ended' : undefined}
                        onClick={() => void handlePrepareJoin(meeting)}
                      >
                        {prepareJoinId === meeting.id ? (
                          <JoinButtonSpinner />
                        ) : (
                          <span className="dd-live-meeting-join-icon" aria-hidden="true">
                            <svg
                              width="18"
                              height="18"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                            >
                              <rect x="3" y="5" width="14" height="14" rx="2" />
                              <path d="M17 9l4-2v10l-4-2" />
                            </svg>
                          </span>
                        )}
                        {prepareJoinId === meeting.id ? 'Opening…' : 'Join meeting'}
                      </button>
                    ) : null}
                    <button type="button" className="dd-live-meeting-more-btn" aria-label="More options">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <circle cx="5" cy="12" r="1.75" />
                        <circle cx="12" cy="12" r="1.75" />
                        <circle cx="19" cy="12" r="1.75" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {joinDialog ? (
        <LiveMeetingJoinDialog
          meetingId={joinDialog.meetingId}
          initialMeeting={joinDialog.meeting}
          onClose={() => setJoinDialog(null)}
        />
      ) : null}
    </section>
  );
}

const AVATAR_TONES = ['tone-a', 'tone-b', 'tone-c', 'tone-d'] as const;

function MeetingParticipantAvatars({ participants }: { participants: ApprovalMeetingParticipant[] }) {
  const roles = ['author', 'reviewer', 'approver'] as const;
  const ordered = roles
    .map((role) => participants.find((p) => p.role === role))
    .filter((p): p is ApprovalMeetingParticipant => Boolean(p));

  return (
    <div className="dd-live-meeting-avatars">
      {ordered.map((person, index) => (
        <div key={person.role} className="dd-live-meeting-avatar-item">
          <span
            className={`dd-live-meeting-avatar ${AVATAR_TONES[index % AVATAR_TONES.length]}`}
            aria-hidden="true"
          >
            {participantInitial(person.displayName)}
          </span>
          <span className="dd-live-meeting-avatar-name">{person.displayName}</span>
        </div>
      ))}
    </div>
  );
}

function PeopleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="9" cy="7" r="3" />
      <path d="M3 20v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1" />
      <circle cx="17" cy="8" r="2.5" />
      <path d="M21 20v-1a3.5 3.5 0 0 0-2.5-3.36" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  );
}

