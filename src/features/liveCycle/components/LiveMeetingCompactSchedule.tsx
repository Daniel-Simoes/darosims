import { useEffect, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { LiveMeetingDatePicker, LiveMeetingTimePicker } from './LiveMeetingSchedulePickers';
import {
  formatLiveMeetingDateShort,
  formatLiveMeetingTimePreview,
} from '../utils/liveMeetingPreviewFormat';

type OpenPanel = 'date' | 'time' | null;

function CalendarIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

interface LiveMeetingCompactScheduleProps {
  meetingDate: string;
  onMeetingDateChange: (value: string) => void;
  meetingTime: string;
  onMeetingTimeChange: (value: string) => void;
  disabled?: boolean;
}

function SchedulePickerPortal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return createPortal(
    <div
      className="lm-schedule-picker-overlay"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="lm-schedule-picker-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="lm-schedule-picker-head">
          <h3 className="lm-schedule-picker-title">{title}</h3>
          <button type="button" className="lm-schedule-picker-close" aria-label="Close" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </header>
        <div className="lm-schedule-picker-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function LiveMeetingCompactSchedule({
  meetingDate,
  onMeetingDateChange,
  meetingTime,
  onMeetingTimeChange,
  disabled = false,
}: LiveMeetingCompactScheduleProps) {
  const dateFieldId = useId();
  const timeFieldId = useId();
  const [open, setOpen] = useState<OpenPanel>(null);

  const dateLabel = meetingDate.trim()
    ? formatLiveMeetingDateShort(meetingDate)
    : 'Select date';
  const timeLabel = meetingTime.trim()
    ? formatLiveMeetingTimePreview(meetingTime)
    : 'Select time';

  return (
    <div className="lm-schedule-compact">
      <div className={`lm-schedule-trigger-wrap${open === 'date' ? ' is-open' : ''}`}>
        <label className="live-meeting-modal-field-label" htmlFor={dateFieldId}>
          Meeting date
        </label>
        <button
          id={dateFieldId}
          type="button"
          className="lm-schedule-trigger"
          disabled={disabled}
          aria-expanded={open === 'date'}
          aria-haspopup="dialog"
          onClick={() => setOpen('date')}
        >
          <span className="lm-schedule-trigger-icon">
            <CalendarIcon />
          </span>
          <span className="lm-schedule-trigger-text">{dateLabel}</span>
        </button>
      </div>

      <div className={`lm-schedule-trigger-wrap${open === 'time' ? ' is-open' : ''}`}>
        <label className="live-meeting-modal-field-label" htmlFor={timeFieldId}>
          Meeting time
        </label>
        <button
          id={timeFieldId}
          type="button"
          className="lm-schedule-trigger"
          disabled={disabled}
          aria-expanded={open === 'time'}
          aria-haspopup="dialog"
          onClick={() => setOpen('time')}
        >
          <span className="lm-schedule-trigger-icon">
            <ClockIcon />
          </span>
          <span className="lm-schedule-trigger-text">{timeLabel}</span>
        </button>
      </div>

      {open === 'date' ? (
        <SchedulePickerPortal title="Meeting date" onClose={() => setOpen(null)}>
          <LiveMeetingDatePicker
            value={meetingDate}
            onChange={onMeetingDateChange}
            disabled={disabled}
            onDateSelected={() => setOpen(null)}
          />
        </SchedulePickerPortal>
      ) : null}

      {open === 'time' ? (
        <SchedulePickerPortal title="Meeting time" onClose={() => setOpen(null)}>
          <LiveMeetingTimePicker
            value={meetingTime}
            onChange={onMeetingTimeChange}
            disabled={disabled}
            showFriendlyDisplay
          />
          <div className="lm-schedule-picker-footer">
            <button
              type="button"
              className="live-meeting-modal-btn live-meeting-modal-btn-primary lm-schedule-picker-done"
              onClick={() => setOpen(null)}
            >
              Done
            </button>
          </div>
        </SchedulePickerPortal>
      ) : null}
    </div>
  );
}