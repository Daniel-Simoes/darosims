import { useEffect, useMemo, useState } from 'react';
import { formatLiveMeetingTimePreview } from '../utils/liveMeetingPreviewFormat';

const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function parseIsoDate(iso: string): { year: number; monthIndex: number; day: number } | null {
  if (!iso.trim()) return null;
  const parts = iso.split('-').map((p) => Number(p));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const [year, month, day] = parts;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, monthIndex: month - 1, day };
}

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function ChevronLeft() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" aria-hidden>
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

function ChevronRight() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" aria-hidden>
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

function ChevronUp() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
      <path d="m18 15-6-6-6 6" />
    </svg>
  );
}

function ChevronDown() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

interface LiveMeetingDatePickerProps {
  value: string;
  onChange: (iso: string) => void;
  disabled?: boolean;
  compact?: boolean;
  onDateSelected?: () => void;
}

export function LiveMeetingDatePicker({
  value,
  onChange,
  disabled = false,
  compact = false,
  onDateSelected,
}: LiveMeetingDatePickerProps) {
  const parsed = parseIsoDate(value);
  const today = startOfToday();

  const initialView = parsed
    ? new Date(parsed.year, parsed.monthIndex, 1)
    : new Date(today.getFullYear(), today.getMonth(), 1);

  const [viewMonth, setViewMonth] = useState(initialView);

  useEffect(() => {
    const p = parseIsoDate(value);
    if (!p) return;
    setViewMonth((prev) => {
      if (prev.getFullYear() === p.year && prev.getMonth() === p.monthIndex) return prev;
      return new Date(p.year, p.monthIndex, 1);
    });
  }, [value]);

  const monthLabel = viewMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const cells = useMemo(() => {
    const year = viewMonth.getFullYear();
    const monthIndex = viewMonth.getMonth();
    const firstDay = new Date(year, monthIndex, 1);
    const lastDay = new Date(year, monthIndex + 1, 0);
    const startPad = (firstDay.getDay() + 6) % 7;

    const items: {
      day: number;
      monthIndex: number;
      year: number;
      inMonth: boolean;
    }[] = [];

    const prevMonthLast = new Date(year, monthIndex, 0).getDate();
    for (let i = startPad - 1; i >= 0; i -= 1) {
      const day = prevMonthLast - i;
      const d = new Date(year, monthIndex - 1, day);
      items.push({
        day,
        monthIndex: d.getMonth(),
        year: d.getFullYear(),
        inMonth: false,
      });
    }

    for (let day = 1; day <= lastDay.getDate(); day += 1) {
      items.push({ day, monthIndex, year, inMonth: true });
    }

    let nextMonthDay = 1;
    while (items.length % 7 !== 0) {
      items.push({
        day: nextMonthDay,
        monthIndex: monthIndex + 1,
        year: monthIndex === 11 ? year + 1 : year,
        inMonth: false,
      });
      nextMonthDay += 1;
    }

    return items;
  }, [viewMonth]);

  function shiftMonth(delta: number) {
    setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  }

  function selectDay(year: number, monthIndex: number, day: number) {
    onChange(toIsoDate(year, monthIndex, day));
    onDateSelected?.();
  }

  function handleToday() {
    const iso = toIsoDate(today.getFullYear(), today.getMonth(), today.getDate());
    onChange(iso);
    setViewMonth(new Date(today.getFullYear(), today.getMonth(), 1));
  }

  function handleClear() {
    onChange('');
  }

  const selectedParsed = parsed;

  return (
    <div className={`lm-date-picker${compact ? ' is-compact' : ''}`}>
      <div className="lm-date-picker-nav">
        <button
          type="button"
          className="lm-date-picker-arrow"
          aria-label="Previous month"
          disabled={disabled}
          onClick={() => shiftMonth(-1)}
        >
          <ChevronLeft />
        </button>
        <p className="lm-date-picker-month" aria-live="polite">
          {monthLabel}
        </p>
        <button
          type="button"
          className="lm-date-picker-arrow"
          aria-label="Next month"
          disabled={disabled}
          onClick={() => shiftMonth(1)}
        >
          <ChevronRight />
        </button>
      </div>

      <div className="lm-date-picker-weekdays" aria-hidden>
        {WEEK_DAYS.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>

      <div className="lm-date-picker-grid" role="grid" aria-label="Calendar">
        {cells.map((cell) => {
          const isSelected =
            selectedParsed &&
            selectedParsed.year === cell.year &&
            selectedParsed.monthIndex === cell.monthIndex &&
            selectedParsed.day === cell.day;
          const cellDate = new Date(cell.year, cell.monthIndex, cell.day);
          const isToday =
            cellDate.getFullYear() === today.getFullYear() &&
            cellDate.getMonth() === today.getMonth() &&
            cellDate.getDate() === today.getDate();

          return (
            <button
              key={`${cell.year}-${cell.monthIndex}-${cell.day}`}
              type="button"
              role="gridcell"
              className={[
                'lm-date-picker-day',
                !cell.inMonth ? 'is-outside' : '',
                isSelected ? 'is-selected' : '',
                isToday ? 'is-today' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              disabled={disabled}
              aria-pressed={Boolean(isSelected)}
              onClick={() => selectDay(cell.year, cell.monthIndex, cell.day)}
            >
              {cell.day}
            </button>
          );
        })}
      </div>

      <div className="lm-date-picker-actions">
        <button type="button" className="lm-date-picker-link" disabled={disabled} onClick={handleClear}>
          Clear
        </button>
        <button type="button" className="lm-date-picker-link" disabled={disabled} onClick={handleToday}>
          Today
        </button>
      </div>
    </div>
  );
}

function parseTime(value: string): { hour: number; minute: number } {
  const [h, m] = value.split(':').map((p) => Number(p));
  if (!Number.isNaN(h) && !Number.isNaN(m) && h >= 0 && h <= 23 && m >= 0 && m <= 59) {
    return { hour: h, minute: m };
  }
  const now = new Date();
  return { hour: now.getHours(), minute: Math.floor(now.getMinutes() / 5) * 5 };
}

function formatTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

interface LiveMeetingTimePickerProps {
  value: string;
  onChange: (time: string) => void;
  disabled?: boolean;
  compact?: boolean;
  /** 12-hour label for the summary line (matches trigger field). */
  showFriendlyDisplay?: boolean;
}

export function LiveMeetingTimePicker({
  value,
  onChange,
  disabled = false,
  compact = false,
  showFriendlyDisplay = false,
}: LiveMeetingTimePickerProps) {
  const { hour, minute } = parseTime(value);
  const display = showFriendlyDisplay && value.trim()
    ? formatLiveMeetingTimePreview(value)
    : formatTime(hour, minute);

  function setHour(next: number) {
    const h = ((next % 24) + 24) % 24;
    onChange(formatTime(h, minute));
  }

  function setMinute(next: number) {
    const m = ((next % 60) + 60) % 60;
    onChange(formatTime(hour, m));
  }

  function bumpHour(delta: number) {
    setHour(hour + delta);
  }

  function bumpMinute(delta: number) {
    setMinute(minute + delta);
  }

  const minutePresets = [0, 15, 30, 45];

  return (
    <div className={`lm-time-picker${compact ? ' is-compact' : ''}`}>
      <div className="lm-time-picker-display" aria-live="polite">
        {display}
      </div>

      <div className="lm-time-picker-columns">
        <div className="lm-time-picker-col">
          <span className="lm-time-picker-col-label">Hour</span>
          <button
            type="button"
            className="lm-time-picker-step"
            aria-label="Increase hour"
            disabled={disabled}
            onClick={() => bumpHour(1)}
          >
            <ChevronUp />
          </button>
          <span className="lm-time-picker-value">{String(hour).padStart(2, '0')}</span>
          <button
            type="button"
            className="lm-time-picker-step"
            aria-label="Decrease hour"
            disabled={disabled}
            onClick={() => bumpHour(-1)}
          >
            <ChevronDown />
          </button>
        </div>

        <span className="lm-time-picker-sep" aria-hidden>
          :
        </span>

        <div className="lm-time-picker-col">
          <span className="lm-time-picker-col-label">Minute</span>
          <button
            type="button"
            className="lm-time-picker-step"
            aria-label="Increase minute"
            disabled={disabled}
            onClick={() => bumpMinute(5)}
          >
            <ChevronUp />
          </button>
          <span className="lm-time-picker-value">{String(minute).padStart(2, '0')}</span>
          <button
            type="button"
            className="lm-time-picker-step"
            disabled={disabled}
            aria-label="Decrease minute"
            onClick={() => bumpMinute(-5)}
          >
            <ChevronDown />
          </button>
        </div>
      </div>

      <div className="lm-time-picker-presets" role="group" aria-label="Minute shortcuts">
        {minutePresets.map((preset) => (
          <button
            key={preset}
            type="button"
            className={`lm-time-picker-preset${minute === preset ? ' is-active' : ''}`}
            disabled={disabled}
            onClick={() => setMinute(preset)}
          >
            :{String(preset).padStart(2, '0')}
          </button>
        ))}
      </div>
    </div>
  );
}