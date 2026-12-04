import type { DocumentRecord } from '../../../types/documents';
import { hasOpenDocumentRevision } from '../../../lib/documents/documentPublishedBaseline';
import { formatDistributionAccessOwnerPrimary } from '../../../lib/documents/distributionAccess';
import {
  EXTERNAL_REVIEW_SKIP_LABEL,
  isExternalControlDocument,
} from '../../../lib/documents/documentOrigin';
import {
  isPendingApprovalDocument,
  isPendingFinalApprovalDocument,
} from '../../../lib/documentStatus';
import { listDesignatedApproverLabels } from '../../../lib/documents/multiApproverWorkflow';
import { listDesignatedReviewerLabels } from '../../../lib/documents/multiReviewerWorkflow';

type TeamUser = { name: string; email: string };

export type DocumentRegisterOwnerDisplay = {
  primary: string;
  /** Hover title when primary is truncated (register table). */
  primaryTitle?: string;
  /** Workflow context lines under the primary name (register table). */
  metaLines: string[];
  /** Flattened for CSV export. */
  secondary?: string;
};

function resolvePersonLabel(value: string | undefined, teamUsers: TeamUser[]): string {
  const raw = value?.trim();
  if (!raw) return '';
  const byEmail = teamUsers.find(
    (entry) => entry.email.trim().toLowerCase() === raw.toLowerCase(),
  );
  if (byEmail) return byEmail.name;
  const byName = teamUsers.find(
    (entry) => entry.name.trim().toLowerCase() === raw.toLowerCase(),
  );
  if (byName) return byName.name;
  return raw.includes('@') ? raw : raw;
}

function joinMetaLines(lines: string[]): string | undefined {
  return lines.length > 0 ? lines.join(' · ') : undefined;
}

/** Natural-language list: "A", "A and B", "A, B and C". */
function formatNameList(names: string[]): string {
  const unique: string[] = [];
  for (const name of names) {
    const trimmed = name.trim();
    if (!trimmed) continue;
    if (!unique.some((entry) => entry.toLowerCase() === trimmed.toLowerCase())) {
      unique.push(trimmed);
    }
  }
  if (unique.length === 0) return '';
  if (unique.length === 1) return unique[0];
  if (unique.length === 2) return `${unique[0]} and ${unique[1]}`;
  return `${unique.slice(0, -1).join(', ')} and ${unique[unique.length - 1]}`;
}

function resolveNameList(labels: string[], teamUsers: TeamUser[]): string[] {
  return labels
    .map((label) => resolvePersonLabel(label, teamUsers))
    .filter((name): name is string => Boolean(name?.trim()));
}

function designatedReviewerNames(doc: DocumentRecord, teamUsers: TeamUser[]): string {
  const formatted = formatNameList(resolveNameList(listDesignatedReviewerLabels(doc), teamUsers));
  return formatted || '—';
}

function designatedApproverNames(doc: DocumentRecord, teamUsers: TeamUser[]): string {
  const formatted = formatNameList(resolveNameList(listDesignatedApproverLabels(doc), teamUsers));
  return formatted || '—';
}

function primaryWithRole(names: string, role: string): string {
  const label = names?.trim();
  if (!label || label === '—') return label || '—';
  return `${label} (${role})`;
}

/** Who originated this version (new revision → revision starter; otherwise document creator). */
function originatorLine(doc: DocumentRecord, teamUsers: TeamUser[]): string | undefined {
  const who = hasOpenDocumentRevision(doc)
    ? doc.revisionStartedBy?.trim() || doc.lastSubmittedBy?.trim() || doc.createdBy?.trim()
    : doc.createdBy?.trim();
  const label = resolvePersonLabel(who, teamUsers);
  if (!label) return undefined;
  return `Created by ${label}`;
}

export const EXTERNAL_REGISTER_REVIEW_LINE = 'Review Not Required (External Document)';

function isExternalReviewSkipLabel(value: string | undefined): boolean {
  const raw = value?.trim();
  if (!raw) return false;
  return raw.toLowerCase() === EXTERNAL_REVIEW_SKIP_LABEL.toLowerCase();
}

function externalReviewNotRequiredLine(): string {
  return EXTERNAL_REGISTER_REVIEW_LINE;
}

function reviewedByLine(doc: DocumentRecord, teamUsers: TeamUser[]): string | undefined {
  if (isExternalControlDocument(doc) || isExternalReviewSkipLabel(doc.reviewedBy)) {
    return externalReviewNotRequiredLine();
  }

  const signoffNames = (doc.reviewSignoffs ?? [])
    .map((entry) => entry.name?.trim() || resolvePersonLabel(entry.email, teamUsers))
    .filter((name): name is string => Boolean(name?.trim()));
  if (signoffNames.length > 0) {
    const listed = formatNameList(signoffNames);
    return listed ? `Reviewed by ${listed}` : undefined;
  }

  if (doc.reviewedBy?.trim()) {
    const reviewer = resolvePersonLabel(doc.reviewedBy, teamUsers);
    if (reviewer) return `Reviewed by ${reviewer}`;
  }

  if (doc.reviewedAt || doc.status === 'Active') {
    const listed = designatedReviewerNames(doc, teamUsers);
    if (listed !== '—') return `Reviewed by ${listed}`;
  }

  return undefined;
}

function waitingApprovalFromLine(doc: DocumentRecord, teamUsers: TeamUser[]): string | undefined {
  const listed = designatedApproverNames(doc, teamUsers);
  if (listed === '—') return undefined;
  return `Waiting approval from ${listed}`;
}

function approvedByLine(doc: DocumentRecord, teamUsers: TeamUser[]): string | undefined {
  const signoffNames = (doc.approvalSignoffs ?? [])
    .map((entry) => entry.name?.trim() || resolvePersonLabel(entry.email, teamUsers))
    .filter((name): name is string => Boolean(name?.trim()));
  if (signoffNames.length > 0) {
    const listed = formatNameList(signoffNames);
    return listed ? `Approved by ${listed}` : undefined;
  }

  const designated = resolveNameList(listDesignatedApproverLabels(doc), teamUsers);
  if (designated.length > 0) {
    const listed = formatNameList(designated);
    return listed ? `Approved by ${listed}` : undefined;
  }

  const approverRef =
    doc.approvedBy?.trim() ||
    doc.approver?.trim() ||
    (doc.status === 'Active' ? doc.owner?.trim() : '');
  const single = resolvePersonLabel(approverRef, teamUsers);
  return single ? `Approved by ${single}` : undefined;
}

/** Full approval trail as separate lines (created → reviewed → approved). */
function approvedDocumentMetaLines(doc: DocumentRecord, teamUsers: TeamUser[]): string[] {
  const lines: string[] = [];

  const created = originatorLine(doc, teamUsers);
  if (created) lines.push(created);

  const reviewerRef =
    doc.reviewedBy?.trim() ||
    (doc.reviewedAt || doc.status === 'Active' ? doc.owner?.trim() : '');
  if (isExternalControlDocument(doc) || isExternalReviewSkipLabel(reviewerRef)) {
    lines.push(externalReviewNotRequiredLine());
  } else {
    const reviewed = reviewedByLine(doc, teamUsers);
    if (reviewed) lines.push(reviewed);
  }

  const approved = approvedByLine(doc, teamUsers);
  if (approved) lines.push(approved);

  return lines;
}

const DISTRIBUTION_OWNER_MAX_VISIBLE = 2;

/** Approved documents: owner column shows distribution / access recipients. */
function distributionAccessPrimary(doc: DocumentRecord): Pick<
  DocumentRegisterOwnerDisplay,
  'primary' | 'primaryTitle'
> {
  const full = formatDistributionAccessOwnerPrimary(doc.distribution, doc.distributionIndividuals);
  if (full) {
    const primary = formatDistributionAccessOwnerPrimary(doc.distribution, doc.distributionIndividuals, {
      maxVisible: DISTRIBUTION_OWNER_MAX_VISIBLE,
    });
    return {
      primary,
      primaryTitle: primary !== full ? full : undefined,
    };
  }
  return { primary: doc.distribution?.trim() || '—' };
}

function revisionStarterPrimary(doc: DocumentRecord, teamUsers: TeamUser[]): string {
  const label = resolvePersonLabel(
    doc.revisionStartedBy?.trim() || doc.lastSubmittedBy?.trim(),
    teamUsers,
  );
  return label || '—';
}

function buildDisplay(
  primary: string,
  metaLines: string[],
  extras?: Pick<DocumentRegisterOwnerDisplay, 'primaryTitle'>,
): DocumentRegisterOwnerDisplay {
  const lines = metaLines.filter(Boolean);
  return { primary, metaLines: lines, secondary: joinMetaLines(lines), ...extras };
}

/** Pending review / approval: reflect the in-flight version workflow, not the prior approved snapshot. */
export function getDocumentRegisterOwnerDisplay(
  doc: DocumentRecord,
  teamUsers: TeamUser[],
): DocumentRegisterOwnerDisplay {
  const openRevision = hasOpenDocumentRevision(doc);
  const originator = originatorLine(doc, teamUsers);

  if (openRevision && !doc.submittedAt) {
    const reviewerNames = designatedReviewerNames(doc, teamUsers);
    const meta: string[] = originator ? [originator] : [];
    const approvalWaitLine = waitingApprovalFromLine(doc, teamUsers);
    if (approvalWaitLine) meta.push(approvalWaitLine);
    const primary =
      reviewerNames !== '—'
        ? primaryWithRole(reviewerNames, 'Reviewer')
        : revisionStarterPrimary(doc, teamUsers);
    return buildDisplay(primary, meta, {
      primaryTitle: reviewerNames !== '—' ? reviewerNames : undefined,
    });
  }

  if (isPendingFinalApprovalDocument(doc)) {
    const approverNames = designatedApproverNames(doc, teamUsers);
    return buildDisplay(
      primaryWithRole(approverNames, 'Approver'),
      [originator, reviewedByLine(doc, teamUsers)].filter((line): line is string => Boolean(line)),
      { primaryTitle: approverNames !== '—' ? approverNames : undefined },
    );
  }

  if (isPendingApprovalDocument(doc)) {
    const isExternal = isExternalControlDocument(doc);
    const reviewerNames = designatedReviewerNames(doc, teamUsers);
    const approverNames = designatedApproverNames(doc, teamUsers);
    const pendingMeta = [
      originator,
      isExternal ? externalReviewNotRequiredLine() : undefined,
      waitingApprovalFromLine(doc, teamUsers),
    ].filter((line): line is string => Boolean(line));

    return buildDisplay(
      isExternal
        ? primaryWithRole(approverNames, 'Approver')
        : primaryWithRole(reviewerNames, 'Reviewer'),
      pendingMeta,
      {
        primaryTitle:
          (isExternal ? approverNames : reviewerNames) !== '—'
            ? isExternal
              ? approverNames
              : reviewerNames
            : undefined,
      },
    );
  }

  if (doc.status === 'Active' && !openRevision) {
    const distribution = distributionAccessPrimary(doc);
    return buildDisplay(distribution.primary, approvedDocumentMetaLines(doc, teamUsers), {
      primaryTitle: distribution.primaryTitle,
    });
  }

  if (doc.status === 'Draft' && doc.submittedAt && !doc.reviewedAt) {
    const isExternal = isExternalControlDocument(doc);
    const reviewerNames = designatedReviewerNames(doc, teamUsers);
    const approverNames = designatedApproverNames(doc, teamUsers);
    return buildDisplay(
      isExternal
        ? primaryWithRole(approverNames, 'Approver')
        : primaryWithRole(reviewerNames, 'Reviewer'),
      [
        originator,
        isExternal ? externalReviewNotRequiredLine() : undefined,
        waitingApprovalFromLine(doc, teamUsers),
      ].filter((line): line is string => Boolean(line)),
    );
  }

  const meta: string[] = originator ? [originator] : [];
  const approvalWaitLine = waitingApprovalFromLine(doc, teamUsers);
  if (approvalWaitLine) {
    meta.push(approvalWaitLine);
  }

  if (isExternalControlDocument(doc)) {
    if (!meta.includes(EXTERNAL_REGISTER_REVIEW_LINE)) {
      meta.push(externalReviewNotRequiredLine());
    }
    if (approvalWaitLine && !meta.includes(approvalWaitLine)) {
      meta.push(approvalWaitLine);
    }
    const approverNames = designatedApproverNames(doc, teamUsers);
    return buildDisplay(primaryWithRole(approverNames, 'Approver'), meta, {
      primaryTitle: approverNames !== '—' ? approverNames : undefined,
    });
  }

  const reviewerNames = designatedReviewerNames(doc, teamUsers);
  const primary =
    reviewerNames !== '—'
      ? primaryWithRole(reviewerNames, 'Reviewer')
      : revisionStarterPrimary(doc, teamUsers);
  return buildDisplay(primary, meta, {
    primaryTitle: reviewerNames !== '—' ? reviewerNames : undefined,
  });
}

export function isRegisterOwnerMetaPositive(_secondary: string | undefined): boolean {
  return false;
}