import type { DocumentRecord } from '../../types/documents';

export function isExternalControlDocument(
  document: Pick<DocumentRecord, 'documentOrigin'>,
): boolean {
  return document.documentOrigin === 'External';
}

export const EXTERNAL_REVIEW_SKIP_LABEL = 'Not required (external reference)';