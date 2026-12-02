import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { LiveMeetingCompactSchedule } from './LiveMeetingCompactSchedule';
import '../liveCycle.css';

export interface CreateLiveMeetingModalValues {
  meetingTitle: string;
  meetingDate: string;
  meetingTime: string;
}

interface CreateLiveMeetingModalProps {
  open: boolean;
  disabled?: boolean;
  autoMeetingTitle: string;
  participants: string[];
  initialValues: Pick<CreateLiveMeetingModalValues, 'meetingDate' | 'meetingTime'>;
  onClose: () => void;
  onConfirm: (values: CreateLiveMeetingModalValues) => void;
}

export function CreateLiveMeetingModal({
  open,
  disabled = false,
  autoMeetingTitle,
  participants,
  initialValues,
  onClose,
  onConfirm,
}: CreateLiveMeetingModalProps) {
  const titleId = useId();
  const [meetingDate, setMeetingDate] = useState(initialValues.meetingDate);
  const [meetingTime, setMeetingTime] = useState(initialValues.meetingTime);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setMeetingDate(initialValues.meetingDate);
      setMeetingTime(initialValues.meetingTime);
      setError('');
    }
  }, [open, initialValues.meetingDate, initialValues.meetingTime]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  function handleConfirm() {
    const title = autoMeetingTitle.trim();
    if (!title) {
      setError('Document title is required before creating a meeting.');
      return;
    }
    if (!meetingDate.trim()) {
      setError('Choose a meeting date.');
      return;
    }
    if (!meetingTime.trim()) {
      setError('Choose a meeting time.');
      return;
    }
    onConfirm({
      meetingTitle: title,
      meetingDate: meetingDate.trim(),
      meetingTime: meetingTime.trim(),
    });
    onClose();
  }

  return createPortal(
    <div className="live-meeting-modal-overlay" onClick={onClose} role="presentation">
      <div
        className="live-meeting-modal live-meeting-modal--compact"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="live-meeting-modal-head">
          <div>
            <h2 id={titleId} className="live-meeting-modal-title">
              Create meeting
            </h2>
            <p className="live-meeting-modal-subtitle">
              Set the Daros Live schedule. The meeting is scheduled when you submit the document.
            </p>
          </div>
          <button type="button" className="live-meeting-modal-close" aria-label="Close" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </header>

        <div className="live-meeting-modal-body">
          <div className="live-meeting-modal-field">
            <span className="live-meeting-modal-field-label">Meeting title</span>
            <p className="live-meeting-modal-title-readonly" aria-live="polite">
              {autoMeetingTitle.trim() || '—'}
            </p>
            <p className="live-meeting-modal-title-hint">
              Uses the document title and code from the form above.
            </p>
          </div>

          <LiveMeetingCompactSchedule
            meetingDate={meetingDate}
            onMeetingDateChange={setMeetingDate}
            meetingTime={meetingTime}
            onMeetingTimeChange={setMeetingTime}
            disabled={disabled}
          />

          <div className="live-meeting-modal-participants">
            <p className="live-meeting-modal-participants-label">Participants</p>
            {participants.length > 0 ? (
              <ul className="live-meeting-modal-participants-list">
                {participants.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            ) : (
              <p className="live-meeting-modal-participants-empty">
                Select reviewer and approver on the form to see participants here.
              </p>
            )}
          </div>

          {error ? (
            <p className="live-meeting-modal-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <footer className="live-meeting-modal-footer">
          <button
            type="button"
            className="live-meeting-modal-btn live-meeting-modal-btn-ghost"
            onClick={onClose}
            disabled={disabled}
          >
            Cancel
          </button>
          <button
            type="button"
            className="live-meeting-modal-btn live-meeting-modal-btn-primary"
            onClick={handleConfirm}
            disabled={disabled}
          >
            Create meeting
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}