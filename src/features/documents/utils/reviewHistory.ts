import type { DocumentEventRecord } from '../../../types/audit';
import type { DocumentArchiveRecord } from '../../../types/documentArchive';
import type { DocumentRecord } from '../../../types/documents';
import { getDocumentEventDescription, getDocumentEventLabel } from '../../../lib/documentEvents';
import {
  formatRevisionVersionLabel,
  getPreviousDocumentVersion,
} from '../../../lib/documents/documentVersionRevision';
import { normalizeTeamEmail } from '../../../lib/legacyEmails';

export interface DocumentReviewHistoryRow {
  versionNumber: number;
  date: string;
  section: string;
  descriptionOfChange: string;
  justificationForChange: string;
  approvedBy: string;
}

export interface DocumentReviewTimelineStep {
  id: string;
  title: string;
  description: string;
  date: string;
  version?: number;
  /** Email of the user who performed the action */
  byEmail?: string;
  /** Reviewer / recipient email (e.g. on submit) */
  toEmail?: string;
  /** Rejection reason or reviewer notes */
  reviewMessage?: string;
  rejectionStage?: 'review' | 'approval';
  reasonLabel?: string;
}

export type ReviewHistoryTeamUser = { name: string; email: string };

function formatReviewDate(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function formatReviewDateTime(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatLiveMeetingSchedule(
  metadata: DocumentEventRecord['metadata'] | undefined,
): string {
  const at = metadata?.meetingScheduledAt?.trim();
  if (!at) return '';
  const tz = metadata?.meetingTimezone?.trim() || 'UTC';
  try {
    return new Date(at).toLocaleString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: tz,
    });
  } catch {
    return at;
  }
}

function isLiveWorkflowEvent(metadata: DocumentEventRecord['metadata'] | undefined): boolean {
  return Boolean(metadata?.approvalMeetingId?.trim());
}

function liveMeetingSchedulePhrase(metadata: DocumentEventRecord['metadata'] | undefined): string {
  const schedule = formatLiveMeetingSchedule(metadata);
  const tz = metadata?.meetingTimezone?.trim() || 'UTC';
  if (schedule) return `meeting ${schedule} (${tz})`;
  return 'Daros Live meeting';
}

function skipLiveMeetingEchoEvent(event: DocumentEventRecord): boolean {
  if (event.type === 'approval_meeting_reviewed') return true;
  if (event.type === 'approval_meeting_started') return true;
  if (event.type === 'approval_meeting_ended' && event.metadata?.action === 'approved') return true;
  return false;
}

function daysBetween(fromIso: string, toIso: string): number | null {
  const from = new Date(fromIso);
  const to = new Date(toIso);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return null;
  const diffMs = to.getTime() - from.getTime();
  if (diffMs < 0) return 0;
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

function dayLabel(days: number | null): string {
  if (days === null) return '';
  if (days === 0) return 'same day';
  if (days === 1) return '1 day later';
  return `${days} days later`;
}

function resolveEmail(
  value: string | undefined,
  teamUsers: ReviewHistoryTeamUser[],
): string | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;
  if (raw.includes('@')) return normalizeTeamEmail(raw);
  const match = teamUsers.find(
    (user) =>
      user.name.trim().toLowerCase() === raw.toLowerCase() ||
      user.email.trim().toLowerCase() === raw.toLowerCase(),
  );
  return match?.email ? normalizeTeamEmail(match.email) : undefined;
}

function pickEmail(...candidates: (string | undefined)[]): string | undefined {
  for (const candidate of candidates) {
    if (candidate?.includes('@')) return normalizeTeamEmail(candidate);
  }
  return undefined;
}

function reviewerEmailForDoc(
  doc: DocumentRecord,
  teamUsers: ReviewHistoryTeamUser[],
  eventRecipient?: string,
): string | undefined {
  return (
    pickEmail(eventRecipient) ||
    resolveEmail(doc.owner, teamUsers) ||
    pickEmail(doc.owner)
  );
}

function approverEmailForDoc(doc: DocumentRecord, teamUsers: ReviewHistoryTeamUser[]): string | undefined {
  const designated = doc.approver?.trim() || doc.owner?.trim();
  return resolveEmail(designated, teamUsers) || pickEmail(designated);
}

function isRevisionStartedEvent(event: DocumentEventRecord): boolean {
  return (
    event.type === 'revision_started' ||
    (event.type === 'edited' && event.metadata?.action === 'revision_started')
  );
}

function revisionVersionLabel(event: DocumentEventRecord, doc: DocumentRecord): string {
  const fromMeta = event.metadata?.version?.trim();
  if (fromMeta) return fromMeta;
  return String(doc.version);
}

function revisionPreviousVersionLabel(event: DocumentEventRecord): string | undefined {
  const fromMeta = event.metadata?.previousVersion?.trim();
  if (fromMeta) return fromMeta;
  const next = Number.parseFloat(revisionVersionLabel(event, {} as DocumentRecord));
  if (Number.isFinite(next)) {
    return formatRevisionVersionLabel(getPreviousDocumentVersion(next));
  }
  return undefined;
}

function resolveInitialDocumentVersion(
  doc: DocumentRecord,
  events: DocumentEventRecord[],
  archives: DocumentArchiveRecord[],
): number {
  if (archives.length > 0) {
    return Math.min(...archives.map((item) => item.version));
  }

  const firstRevision = events.find(isRevisionStartedEvent);
  if (firstRevision) {
    const previous = revisionPreviousVersionLabel(firstRevision);
    if (previous) {
      const parsed = Number.parseFloat(previous);
      if (Number.isFinite(parsed)) return parsed;
    }
    const target = Number.parseFloat(revisionVersionLabel(firstRevision, doc));
    if (Number.isFinite(target)) return getPreviousDocumentVersion(target);
  }

  const firstApproved = events.find((event) => event.type === 'approved');
  if (firstApproved?.metadata?.version?.trim()) {
    const parsed = Number.parseFloat(firstApproved.metadata.version);
    if (Number.isFinite(parsed)) return parsed;
  }

  if (doc.publishedBaseline?.version != null) {
    return doc.publishedBaseline.version;
  }

  const current = Number.isFinite(doc.version) ? doc.version : 1;
  const hasRevision = events.some(isRevisionStartedEvent);
  if (hasRevision && current > 1) {
    return getPreviousDocumentVersion(current);
  }

  return Math.max(current, 1);
}

type RejectionStage = 'review' | 'approval';

function resolveRejectionStage(
  event: DocumentEventRecord,
  sortedEvents: DocumentEventRecord[],
): RejectionStage {
  const meta = event.metadata?.rejectionStage;
  if (meta === 'approval' || meta === 'review') return meta;

  const eventTime = new Date(event.createdAt).getTime();
  const reviewedBefore = sortedEvents.some(
    (entry) =>
      entry.type === 'reviewed' &&
      new Date(entry.createdAt).getTime() <= eventTime &&
      entry.id !== event.id,
  );
  return reviewedBefore ? 'approval' : 'review';
}

function rejectionTimelineCopy(stage: RejectionStage) {
  if (stage === 'approval') {
    return {
      title: 'Approval rejected',
      description:
        'Final approval was rejected. The document was returned to the creator for revision.',
      reasonLabel: 'Reason approval was rejected',
    };
  }
  return {
    title: 'Review rejected',
    description: 'Review was rejected. The document was returned to the creator for revision.',
    reasonLabel: 'Reason review was rejected',
  };
}

function eventSection(event: DocumentEventRecord): string {
  switch (event.type) {
    case 'created':
      return 'Document register';
    case 'submitted':
    case 'resubmitted':
    case 'reviewed':
    case 'revision_started':
    case 'version_archived':
      return event.type === 'version_archived' ? 'Document Archives' : 'Approval workflow';
    case 'approved':
      return 'Header / Document Review History';
    case 'rejected':
      return 'Approval review';
    case 'edited':
      return event.metadata?.action === 'file_replaced' ? 'Document file' : 'Document content';
    default:
      if (isRevisionStartedEvent(event)) {
        return 'Approval workflow';
      }
      return '';
  }
}

function eventSectionFromEvent(event: DocumentEventRecord): string {
  if (isRevisionStartedEvent(event)) return 'Approval workflow';
  return eventSection(event);
}

function eventDescription(event: DocumentEventRecord, doc: DocumentRecord): string {
  switch (event.type) {
    case 'created':
      return doc.version <= 1 ? 'Initial Draft' : `Version ${doc.version} registered`;
    case 'approved':
      return 'Document approved and published for controlled use.';
    case 'submitted':
      return 'Submitted for review.';
    case 'resubmitted':
      return 'Updated document submitted for review again.';
    case 'reviewed':
      return 'Review completed and sent for final approval.';
    case 'rejected':
      return event.metadata?.rejectionStage === 'approval'
        ? 'Final approval rejected — returned to creator for revision.'
        : event.metadata?.rejectionStage === 'review'
          ? 'Review rejected — returned to creator for revision.'
          : 'Document not approved — returned to creator for revision.';
    case 'edited':
      if (event.metadata?.action === 'file_replaced' && event.metadata.fileName) {
        return `Replaced document file (${event.metadata.fileName}).`;
      }
      return 'Document content or metadata updated.';
    case 'revision_started': {
      const version = revisionVersionLabel(event, doc);
      return `New version update opened for version ${version} (draft).`;
    }
    case 'version_archived': {
      const version = event.metadata?.version?.trim();
      const next = event.metadata?.supersededByVersion?.trim();
      if (version && next) {
        return `Version ${version} archived after version ${next} was approved.`;
      }
      return version ? `Version ${version} archived to Document Archives.` : 'Prior version archived.';
    }
    default:
      if (isRevisionStartedEvent(event)) {
        const version = revisionVersionLabel(event, doc);
        return `Document update started for version ${version}.`;
      }
      return getDocumentEventDescription(event);
  }
}

function eventJustification(event: DocumentEventRecord, doc: DocumentRecord): string {
  if (event.type === 'rejected' && event.metadata?.reason?.trim()) {
    return event.metadata.reason.trim();
  }
  if (event.type === 'approved') {
    return doc.hasIso
      ? 'To be compliance with the ISO 9001 requirements'
      : 'To maintain version control traceability and document integrity';
  }
  if (event.type === 'created') {
    return doc.hasIso
      ? 'To align with the Integrated Management System (IMS) structure'
      : '';
  }
  if (event.type === 'edited' || event.type === 'resubmitted' || event.type === 'revision_started') {
    return 'To align with the Integrated Management System (IMS) structure and maintain version control traceability';
  }
  if (isRevisionStartedEvent(event)) {
    return 'To align with the Integrated Management System (IMS) structure and maintain version control traceability';
  }
  return '';
}

function eventApprovedBy(event: DocumentEventRecord, doc: DocumentRecord): string {
  if (event.type === 'approved') {
    return doc.approvedBy?.trim() || event.actorName || '—';
  }
  if (
    event.type === 'created' ||
    event.type === 'submitted' ||
    event.type === 'resubmitted' ||
    event.type === 'reviewed'
  ) {
    return event.actorName || doc.owner?.trim() || '—';
  }
  if (event.type === 'rejected') {
    return event.actorName || doc.approvedBy?.trim() || '—';
  }
  return event.actorName || doc.owner?.trim() || '—';
}

function fallbackRow(doc: DocumentRecord): DocumentReviewHistoryRow {
  return {
    versionNumber: Math.max(doc.version, 1),
    date: formatReviewDate(doc.createdAt ?? doc.effectiveDate),
    section: 'Document register',
    descriptionOfChange: doc.status === 'Draft' ? 'Initial Draft' : 'Document record',
    justificationForChange: doc.hasIso
      ? 'To align with the Integrated Management System (IMS) structure'
      : '',
    approvedBy: doc.approvedBy?.trim() || doc.owner?.trim() || '—',
  };
}

export function buildDocumentReviewHistoryRows(
  doc: DocumentRecord,
  events: DocumentEventRecord[],
  archives: DocumentArchiveRecord[] = [],
): DocumentReviewHistoryRow[] {
  const sorted = [...events].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );

  if (sorted.length === 0) {
    return [fallbackRow(doc)];
  }

  return sorted.map((event) => {
    let versionNumber = resolveInitialDocumentVersion(doc, sorted, archives);
    if (event.type === 'approved' && event.metadata?.version?.trim()) {
      const parsed = Number.parseFloat(event.metadata.version);
      if (Number.isFinite(parsed)) versionNumber = parsed;
    } else if (isRevisionStartedEvent(event)) {
      const parsed = Number.parseFloat(revisionVersionLabel(event, doc));
      if (Number.isFinite(parsed)) versionNumber = parsed;
    }

    return {
      versionNumber,
      date: formatReviewDate(event.createdAt),
      section: eventSectionFromEvent(event),
      descriptionOfChange: eventDescription(event, doc),
      justificationForChange: eventJustification(event, doc),
      approvedBy: eventApprovedBy(event, doc),
    };
  });
}

const TIMELINE_EVENT_TYPES = new Set<DocumentEventRecord['type']>([
  'created',
  'submitted',
  'resubmitted',
  'reviewed',
  'revision_started',
  'version_archived',
  'approved',
  'rejected',
  'edited',
  'approval_meeting_scheduled',
  'approval_meeting_rescheduled',
  'approval_meeting_started',
  'approval_meeting_reviewed',
  'approval_meeting_ended',
  'approval_meeting_cancelled',
]);

export function buildDocumentReviewTimeline(
  doc: DocumentRecord,
  events: DocumentEventRecord[],
  teamUsers: ReviewHistoryTeamUser[] = [],
  archives: DocumentArchiveRecord[] = [],
): DocumentReviewTimelineStep[] {
  const sorted = [...events]
    .filter((event) => TIMELINE_EVENT_TYPES.has(event.type))
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const createdAtIso =
    sorted.find((event) => event.type === 'created')?.createdAt ?? doc.createdAt ?? doc.effectiveDate;
  const createdAtLabel = formatReviewDate(createdAtIso);
  const steps: DocumentReviewTimelineStep[] = [];

  const initialVersion = resolveInitialDocumentVersion(doc, sorted, archives);

  const pushCreatedStep = (createdEvent?: DocumentEventRecord) => {
    const creatorEmail =
      pickEmail(doc.createdBy, createdEvent?.actorEmail) ||
      resolveEmail(createdEvent?.actorName, teamUsers);

    steps.push({
      id: 'created',
      title: 'Document created',
      description: `Version ${formatRevisionVersionLabel(initialVersion)} · Created on ${createdAtLabel}`,
      date: formatReviewDateTime(createdEvent?.createdAt ?? createdAtIso),
      version: initialVersion,
      byEmail: creatorEmail,
    });
  };

  if (sorted.length === 0) {
    pushCreatedStep();

    if (doc.submittedAt) {
      const reviewerEmail = reviewerEmailForDoc(doc, teamUsers);
      const creatorEmail = pickEmail(doc.createdBy);
      steps.push({
        id: 'submitted-fallback',
        title: 'Submitted for review',
        description: 'Submitted for approval.',
        date: formatReviewDateTime(doc.submittedAt),
        byEmail: creatorEmail,
        toEmail: reviewerEmail,
      });
    }

    if (doc.rejectionReason?.trim() && doc.rejectedAt) {
      const rejectorEmail =
        pickEmail(doc.rejectedBy) || resolveEmail(doc.rejectedBy, teamUsers);
      const stage: RejectionStage = 'review';
      const copy = rejectionTimelineCopy(stage);
      steps.push({
        id: 'rejected-fallback',
        title: copy.title,
        description: copy.description,
        date: formatReviewDateTime(doc.rejectedAt),
        byEmail: rejectorEmail,
        reviewMessage: doc.rejectionReason.trim(),
        rejectionStage: stage,
        reasonLabel: copy.reasonLabel,
      });
    }

    const pushReviewFallback = (reviewDate: string, extraDescription = '') => {
      const reviewerEmail =
        pickEmail(doc.reviewedBy) ||
        resolveEmail(doc.reviewedBy, teamUsers) ||
        reviewerEmailForDoc(doc, teamUsers);
      const approverEmail = approverEmailForDoc(doc, teamUsers);
      steps.push({
        id: `reviewed-fallback-${steps.length}`,
        title: 'Document reviewed',
        description: extraDescription || 'Review completed.',
        date: formatReviewDateTime(reviewDate),
        byEmail: reviewerEmail,
        toEmail: approverEmail,
      });
    };

    if (doc.approvedBy?.trim() && doc.status === 'Active') {
      const approverEmail =
        resolveEmail(doc.approvedBy, teamUsers) || pickEmail(doc.approvedBy);
      const approvalDate = doc.effectiveDate || doc.reviewedAt || createdAtIso;
      const days = createdAtIso ? daysBetween(createdAtIso, approvalDate || createdAtIso) : null;
      const reviewAlready = steps.some((step) => step.id.startsWith('reviewed-'));

      if (!reviewAlready) {
        pushReviewFallback(
          doc.reviewedAt || approvalDate,
          `Review completed${dayLabel(days) ? ` · ${dayLabel(days)} after creation` : ''}`,
        );
      }

      steps.push({
        id: 'approved-fallback',
        title: 'Document approved',
        description: 'Approved for controlled use.',
        date: formatReviewDateTime(approvalDate),
        byEmail: approverEmail,
      });
    } else if (doc.reviewedAt && !steps.some((step) => step.id.startsWith('reviewed-'))) {
      pushReviewFallback(doc.reviewedAt);
    }

    return steps;
  }

  pushCreatedStep(sorted.find((event) => event.type === 'created'));

  let lastSubmitAt: string | undefined;

  for (const event of sorted) {
    if (event.type === 'created') continue;

    if (event.type === 'version_archived') {
      const versionLabel = event.metadata?.version?.trim();
      const nextLabel = event.metadata?.supersededByVersion?.trim();
      const parsedVersion = versionLabel ? Number.parseFloat(versionLabel) : Number.NaN;
      const actorEmail =
        pickEmail(event.actorEmail) || resolveEmail(event.actorName, teamUsers);

      steps.push({
        id: `archived-${event.id}`,
        title: versionLabel ? `Version ${versionLabel} archived` : 'Prior version archived',
        description: nextLabel
          ? `Version ${versionLabel ?? '—'} moved to Document Archives after version ${nextLabel} was approved.`
          : `Prior approved version moved to Document Archives and remains available for download.`,
        date: formatReviewDateTime(event.createdAt),
        version: Number.isFinite(parsedVersion) ? parsedVersion : undefined,
        byEmail: actorEmail,
      });
      continue;
    }

    if (isRevisionStartedEvent(event)) {
      const version = revisionVersionLabel(event, doc);
      const parsedVersion = Number.parseFloat(version);
      const actorEmail =
        pickEmail(event.actorEmail) || resolveEmail(event.actorName, teamUsers);

      steps.push({
        id: `revision-${event.id}`,
        title: `Version update — v${version}`,
        description: `New update for version ${version} opened in draft. Submit for review and approval when ready.`,
        date: formatReviewDateTime(event.createdAt),
        version: Number.isFinite(parsedVersion) ? parsedVersion : doc.version,
        byEmail: actorEmail,
      });
      continue;
    }

    if (event.type === 'edited') {
      continue;
    }

    if (event.type.startsWith('approval_meeting_')) {
      if (skipLiveMeetingEchoEvent(event)) continue;
      const actorEmail =
        pickEmail(event.actorEmail) || resolveEmail(event.actorName, teamUsers);
      const scheduleNote = formatLiveMeetingSchedule(event.metadata);
      steps.push({
        id: `${event.type}-${event.id}`,
        title: getDocumentEventLabel(event.type),
        description: scheduleNote
          ? `${eventDescription(event, doc)} Meeting: ${scheduleNote}.`
          : eventDescription(event, doc),
        date: formatReviewDateTime(event.createdAt),
        byEmail: actorEmail,
      });
      continue;
    }

    if (event.type === 'submitted' || event.type === 'resubmitted') {
      lastSubmitAt = event.createdAt;
      const reviewerEmail = reviewerEmailForDoc(doc, teamUsers, event.metadata?.recipientEmail);
      const submitterEmail =
        pickEmail(event.actorEmail, doc.createdBy) ||
        resolveEmail(event.actorName, teamUsers);

      steps.push({
        id: `${event.type}-${event.id}`,
        title: event.type === 'resubmitted' ? 'Resubmitted for review' : 'Submitted for review',
        description: isLiveWorkflowEvent(event.metadata)
          ? `Submitted for review ahead of ${liveMeetingSchedulePhrase(event.metadata)}.`
          : 'Submitted for review.',
        date: formatReviewDateTime(event.createdAt),
        byEmail: submitterEmail,
        toEmail: reviewerEmail,
      });
      continue;
    }

    if (event.type === 'reviewed') {
      const reviewerEmail =
        pickEmail(event.actorEmail) || resolveEmail(event.actorName, teamUsers);
      const toEmail = pickEmail(event.metadata?.recipientEmail);
      steps.push({
        id: `reviewed-${event.id}`,
        title: 'Document reviewed',
        description: isLiveWorkflowEvent(event.metadata)
          ? `Review completed during ${liveMeetingSchedulePhrase(event.metadata)}.`
          : toEmail
            ? 'Sent for final approval.'
            : 'Review completed.',
        date: formatReviewDateTime(event.createdAt),
        byEmail: reviewerEmail,
        toEmail: toEmail,
      });
      continue;
    }

    if (event.type === 'rejected') {
      const reason = event.metadata?.reason?.trim() || doc.rejectionReason?.trim();
      const rejectorEmail =
        pickEmail(event.actorEmail, doc.rejectedBy) ||
        resolveEmail(event.actorName, teamUsers) ||
        resolveEmail(doc.rejectedBy, teamUsers);
      const stage = resolveRejectionStage(event, sorted);
      const copy = rejectionTimelineCopy(stage);

      steps.push({
        id: `rejected-${event.id}`,
        title: copy.title,
        description: copy.description,
        date: formatReviewDateTime(event.createdAt),
        byEmail: rejectorEmail,
        reviewMessage: reason,
        rejectionStage: stage,
        reasonLabel: copy.reasonLabel,
      });
      continue;
    }

    if (event.type === 'approved') {
      const approverEmail =
        pickEmail(event.actorEmail) ||
        resolveEmail(doc.approvedBy, teamUsers) ||
        resolveEmail(event.actorName, teamUsers);
      const reviewAlreadyInTimeline = steps.some((step) => step.id.startsWith('reviewed-'));
      const reviewerEmail =
        pickEmail(doc.reviewedBy) ||
        resolveEmail(doc.reviewedBy, teamUsers) ||
        reviewerEmailForDoc(doc, teamUsers);
      const daysFromCreate = createdAtIso ? daysBetween(createdAtIso, event.createdAt) : null;
      const daysFromSubmit = lastSubmitAt ? daysBetween(lastSubmitAt, event.createdAt) : null;

      const reviewTiming = [
        dayLabel(daysFromCreate) ? `${dayLabel(daysFromCreate)} after creation` : '',
        dayLabel(daysFromSubmit) && lastSubmitAt ? `${dayLabel(daysFromSubmit)} after submission` : '',
      ]
        .filter(Boolean)
        .join(' · ');

      if (!reviewAlreadyInTimeline && (lastSubmitAt || Boolean(doc.reviewedAt))) {
        const matchingReviewEvent = sorted.find(
          (entry) => entry.type === 'reviewed' && entry.createdAt <= event.createdAt,
        );
        const reviewDate = matchingReviewEvent?.createdAt ?? doc.reviewedAt ?? event.createdAt;
        const reviewActorEmail =
          pickEmail(matchingReviewEvent?.actorEmail) ||
          resolveEmail(matchingReviewEvent?.actorName, teamUsers) ||
          reviewerEmail ||
          approverEmail;

        steps.push({
          id: matchingReviewEvent
            ? `reviewed-${matchingReviewEvent.id}`
            : `reviewed-${event.id}-inferred`,
          title: 'Document reviewed',
          description: reviewTiming
            ? `Review completed · ${reviewTiming}`
            : 'Review completed.',
          date: formatReviewDateTime(reviewDate),
          byEmail: reviewActorEmail,
          toEmail: pickEmail(matchingReviewEvent?.metadata?.recipientEmail) ?? approverEmailForDoc(doc, teamUsers),
        });
      }

      const approvedVersionLabel = event.metadata?.version?.trim();
      const approvedVersion = approvedVersionLabel
        ? Number.parseFloat(approvedVersionLabel)
        : Number.NaN;

      const approvalDescription = isLiveWorkflowEvent(event.metadata)
        ? `Approved for controlled use during ${liveMeetingSchedulePhrase(event.metadata)}.`
        : ['Approved for controlled use', reviewTiming ? `· ${reviewTiming}` : '']
            .filter(Boolean)
            .join(' ');

      steps.push({
        id: `approved-${event.id}`,
        title: approvedVersionLabel
          ? `Version ${formatRevisionVersionLabel(
              Number.isFinite(approvedVersion) ? approvedVersion : doc.version,
            )} approved`
          : 'Document approved',
        description: approvalDescription,
        date: formatReviewDateTime(event.createdAt),
        byEmail: approverEmail,
        version: Number.isFinite(approvedVersion) ? approvedVersion : undefined,
      });
    }
  }

  return steps;
}