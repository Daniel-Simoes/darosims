import type { DocumentRecord } from '@/types';

export function isExternalControlDocument(
  document: Pick<DocumentRecord, 'documentOrigin'>,
): boolean {
  return document.documentOrigin === 'External';
}

/** Stored on `reviewedBy` when external references skip the review step. */
export const EXTERNAL_REVIEW_SKIP_LABEL = 'Not required (external reference)';