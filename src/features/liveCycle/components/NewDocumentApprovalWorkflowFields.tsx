import { useEffect, useState } from 'react';
import type { ApprovalWorkflowMode } from '../approvalWorkflowTypes';
import {
  CreateLiveMeetingModal,
  type CreateLiveMeetingModalValues,
} from './CreateLiveMeetingModal';
import {
  formatLiveMeetingDatePreview,
  formatLiveMeetingTimePreview,
} from '../utils/liveMeetingPreviewFormat';
import '../liveCycle.css';

interface NewDocumentApprovalWorkflowFieldsProps {
  disabled?: boolean;
  workflow: ApprovalWorkflowMode;
  onWorkflowChange: (value: ApprovalWorkflowMode) => void;
  meetingTitle: string;
  onMeetingTitleChange: (value: string) => void;
  meetingDate: string;
  onMeetingDateChange: (value: string) => void;
  meetingTime: string;
  onMeetingTimeChange: (value: string) => void;
  autoMeetingTitle: string;
  participants: string[];
  /** External references skip the review step — copy reflects approval-only flow. */
  approvalOnly?: boolean;
}

function VideoMeetingIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="m16 13 5.2 3.47a1 1 0 0 0 1.53-.85V8.38a1 1 0 0 0-1.53-.85L16 11" />
      <rect x="2" y="6" width="14" height="12" rx="2" />
    </svg>
  );
}

function CheckCircleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="12" cy="12" r="10" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

export function NewDocumentApprovalWorkflowFields({
  disabled = false,
  workflow,
  onWorkflowChange,
  meetingTitle,
  onMeetingTitleChange,
  meetingDate,
  onMeetingDateChange,
  meetingTime,
  onMeetingTimeChange,
  autoMeetingTitle,
  participants,
  approvalOnly = false,
}: NewDocumentApprovalWorkflowFieldsProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [meetingPrepared, setMeetingPrepared] = useState(false);

  const hasSchedule = Boolean(meetingDate.trim() && meetingTime.trim());

  useEffect(() => {
    if (workflow !== 'live') {
      setMeetingPrepared(false);
    }
  }, [workflow]);

  useEffect(() => {
    if (!hasSchedule) {
      setMeetingPrepared(false);
    }
  }, [hasSchedule]);

  function handleWorkflowChange(value: ApprovalWorkflowMode) {
    if (value !== 'live') {
      setMeetingPrepared(false);
    }
    onWorkflowChange(value);
  }

  function handleModalConfirm(values: CreateLiveMeetingModalValues) {
    onMeetingTitleChange(values.meetingTitle);
    onMeetingDateChange(values.meetingDate);
    onMeetingTimeChange(values.meetingTime);
    setMeetingPrepared(true);
  }

  const displayTitle = meetingTitle.trim() || autoMeetingTitle.trim() || '—';

  return (
    <div className="live-cycle-section live-cycle-workflow-section">
      <p className="live-cycle-workflow-label">Approval Workflow</p>
      <div className="live-cycle-workflow-options" role="radiogroup" aria-label="Approval workflow">
        <label className={`live-cycle-workflow-card${workflow === 'standard' ? ' active' : ''}`}>
          <input
            type="radio"
            name="approval-workflow"
            value="standard"
            checked={workflow === 'standard'}
            disabled={disabled}
            onChange={() => handleWorkflowChange('standard')}
          />
          <span>
            <strong>Standard Approval</strong>
            <small>
              {approvalOnly
                ? 'Submit for approval, then approver acts asynchronously.'
                : 'Submit for review, then approver acts asynchronously.'}
            </small>
          </span>
        </label>
        <label className={`live-cycle-workflow-card${workflow === 'live' ? ' active' : ''}`}>
          <input
            type="radio"
            name="approval-workflow"
            value="live"
            checked={workflow === 'live'}
            disabled={disabled}
            onChange={() => handleWorkflowChange('live')}
          />
          <span>
            <strong>Live Approval</strong>
            <small>
              {approvalOnly
                ? 'Schedule a Daros Live session with the approver(s).'
                : 'Schedule a Daros Live session with reviewer and approver.'}
            </small>
          </span>
        </label>
      </div>

      {workflow === 'live' ? (
        <div className="live-cycle-live-fields">
          <p className="live-cycle-live-intro">
            Configure the Daros Live session before you use <strong>Schedule live meeting</strong>.
          </p>

          <button
            type="button"
            className="live-cycle-create-meeting-btn"
            disabled={disabled || !autoMeetingTitle.trim()}
            onClick={() => setModalOpen(true)}
          >
            <VideoMeetingIcon />
            Create meeting
          </button>

          {meetingPrepared && hasSchedule ? (
            <LiveMeetingPreviewCard
              displayTitle={displayTitle}
              meetingDate={meetingDate}
              meetingTime={meetingTime}
              participants={participants}
              onEdit={() => setModalOpen(true)}
              disabled={disabled}
            />
          ) : null}

          {!meetingPrepared || !hasSchedule ? (
            <p className="live-cycle-live-hint">
              No meeting configured yet. Click <strong>Create meeting</strong> to set the date and time.
            </p>
          ) : null}
        </div>
      ) : null}

      <CreateLiveMeetingModal
        open={modalOpen}
        disabled={disabled}
        autoMeetingTitle={autoMeetingTitle}
        participants={participants}
        initialValues={{ meetingDate, meetingTime }}
        onClose={() => setModalOpen(false)}
        onConfirm={handleModalConfirm}
      />
    </div>
  );
}

function LiveMeetingPreviewCard({
  displayTitle,
  meetingDate,
  meetingTime,
  participants,
  onEdit,
  disabled,
}: {
  displayTitle: string;
  meetingDate: string;
  meetingTime: string;
  participants: string[];
  onEdit: () => void;
  disabled: boolean;
}) {
  return (
    <article className="live-meeting-preview-card" aria-live="polite">
      <header className="live-meeting-preview-head">
        <span className="live-meeting-preview-icon">
          <CheckCircleIcon />
        </span>
        <div>
          <p className="live-meeting-preview-kicker">Meeting created successfully</p>
          <h3 className="live-meeting-preview-title">{displayTitle}</h3>
        </div>
        <button
          type="button"
          className="live-meeting-preview-edit"
          onClick={onEdit}
          disabled={disabled}
        >
          Edit
        </button>
      </header>
      <dl className="live-meeting-preview-grid">
        <div>
          <dt>Date</dt>
          <dd>{formatLiveMeetingDatePreview(meetingDate)}</dd>
        </div>
        <div>
          <dt>Time</dt>
          <dd>{formatLiveMeetingTimePreview(meetingTime)}</dd>
        </div>
        <div className="live-meeting-preview-people">
          <dt>People</dt>
          <dd>
            {participants.length > 0 ? (
              <ul>
                {participants.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            ) : (
              '—'
            )}
          </dd>
        </div>
      </dl>
    </article>
  );
}