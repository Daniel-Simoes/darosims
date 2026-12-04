import {
  generateDocumentCode,
  recalculateDocumentCodeForTypeProcessChange,
} from '@/lib/documentCode';
import {
  findDocumentById,
  readAllDocuments,
  removeDocumentRecord,
  writeAllDocuments,
} from '@/repositories/documents/documentRepository';
import { deleteAllDocumentFiles } from '@/repositories/storage/fileStorageRepository';
import { filterDocumentsForViewer } from '@/lib/documentVisibility';
import { isAuthUserInvolvedInOpenRevision } from '@/lib/documentPublishedBaseline';
import { getNextDocumentVersion } from '@/lib/documentVersionRevision';
import { EXTERNAL_REVIEW_SKIP_LABEL, isExternalControlDocument } from '@/lib/documentOrigin';
import { findUserByEmail } from '@/repositories/users/userRepository';
import type { CreateDocumentInput, DocumentRecord, UpdateDocumentInput } from '@/types';

function normalizeExternalDocument(doc: DocumentRecord): DocumentRecord {
  return doc.documentOrigin === 'External' ? { ...doc, code: '' } : doc;
}

export async function listDocuments(): Promise<DocumentRecord[]> {
  const documents = await readAllDocuments();
  return documents
    .map(normalizeExternalDocument)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function listDocumentsForUser(auth: {
  email: string;
  name: string;
}): Promise<DocumentRecord[]> {
  const all = await listDocuments();
  return filterDocumentsForViewer(auth, all);
}

export async function listUserDrafts(createdBy: string): Promise<DocumentRecord[]> {
  const documents = await readAllDocuments();
  return documents
    .filter(
      (doc) =>
        doc.status === 'Draft' &&
        !doc.submittedAt &&
        (doc.createdBy?.toLowerCase() ?? '') === createdBy.trim().toLowerCase(),
    )
    .map(normalizeExternalDocument)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function getDocumentById(id: string): Promise<DocumentRecord | null> {
  const doc = await findDocumentById(id);
  if (!doc) return null;
  return normalizeExternalDocument(doc);
}

export async function updateDocument(
  id: string,
  input: UpdateDocumentInput,
): Promise<DocumentRecord | null> {
  const documents = await readAllDocuments();
  const index = documents.findIndex((item) => item.id === id);
  if (index === -1) return null;

  const existing = documents[index];
  const isExternal = (input.documentOrigin ?? existing.documentOrigin) === 'External';
  const nextType = input.type ?? existing.type;
  const nextProcess = input.process ?? existing.process;
  const typeOrProcessChanged =
    nextType !== existing.type || nextProcess !== existing.process;

  let nextCode = isExternal ? '' : existing.code;
  if (!isExternal && !existing.hasIso && typeOrProcessChanged && nextType && nextProcess) {
    const otherCodes = documents
      .filter((doc) => doc.id !== id && doc.documentOrigin !== 'External')
      .map((doc) => doc.code)
      .filter(Boolean);
    nextCode = recalculateDocumentCodeForTypeProcessChange(
      nextType,
      nextProcess,
      existing.code,
      otherCodes,
    );
  }

  const updated: DocumentRecord = {
    ...existing,
    title: input.title ?? existing.title,
    type: input.type ?? existing.type,
    hasIso: input.hasIso ?? existing.hasIso,
    process: input.process ?? existing.process,
    owner: input.owner ?? existing.owner,
    effectiveDate: input.effectiveDate ?? existing.effectiveDate,
    nextReviewDate: input.nextReviewDate ?? existing.nextReviewDate,
    status: input.status ?? existing.status,
    documentOrigin: input.documentOrigin ?? existing.documentOrigin,
    externalRef: input.externalRef ?? existing.externalRef,
    externalVersion: input.externalVersion ?? existing.externalVersion,
    sourceContent: input.sourceContent ?? existing.sourceContent,
    sourceModified: input.sourceModified ?? existing.sourceModified,
    fileFormat: input.fileFormat ?? existing.fileFormat,
    fileName: input.fileName ?? existing.fileName,
    approver: 'approver' in input ? input.approver ?? '' : existing.approver,
    approvedBy: 'approvedBy' in input ? input.approvedBy || undefined : existing.approvedBy,
    reviewedAt: 'reviewedAt' in input ? input.reviewedAt || undefined : existing.reviewedAt,
    reviewedBy: 'reviewedBy' in input ? input.reviewedBy || undefined : existing.reviewedBy,
    department: input.department ?? existing.department,
    reviewFrequency: input.reviewFrequency ?? existing.reviewFrequency,
    repository: input.repository ?? existing.repository,
    location: input.location ?? existing.location,
    distribution: input.distribution ?? existing.distribution,
    distributionIndividuals:
      input.distributionIndividuals ?? existing.distributionIndividuals,
    retentionPeriod: input.retentionPeriod ?? existing.retentionPeriod,
    retentionNotes: input.retentionNotes ?? existing.retentionNotes,
    disposition: input.disposition ?? existing.disposition,
    comments: input.comments ?? existing.comments,
    submittedAt: 'submittedAt' in input ? input.submittedAt || undefined : existing.submittedAt,
    rejectionReason:
      'rejectionReason' in input ? input.rejectionReason || undefined : existing.rejectionReason,
    rejectedAt: 'rejectedAt' in input ? input.rejectedAt || undefined : existing.rejectedAt,
    rejectedBy: 'rejectedBy' in input ? input.rejectedBy || undefined : existing.rejectedBy,
    publishedBaseline:
      'publishedBaseline' in input ? input.publishedBaseline : existing.publishedBaseline,
    revisionStartedBy:
      'revisionStartedBy' in input ? input.revisionStartedBy : existing.revisionStartedBy,
    revisionTargetVersion:
      'revisionTargetVersion' in input ? input.revisionTargetVersion : existing.revisionTargetVersion,
    revisionFileUpdated:
      'revisionFileUpdated' in input ? input.revisionFileUpdated : existing.revisionFileUpdated,
    lastSubmittedBy: 'lastSubmittedBy' in input ? input.lastSubmittedBy : existing.lastSubmittedBy,
    code: nextCode,
    version: isExternal ? 0 : (input.version ?? existing.version),
  };

  documents[index] = updated;
  await writeAllDocuments(documents);
  return normalizeExternalDocument(updated);
}

export async function setDocumentFileName(
  documentId: string,
  fileName: string,
  fileFormat?: DocumentRecord['fileFormat'],
): Promise<DocumentRecord | null> {
  const documents = await readAllDocuments();
  const index = documents.findIndex((item) => item.id === documentId);
  if (index === -1) return null;

  const current = documents[index];
  const markRevisionFile =
    current.publishedBaseline && !current.submittedAt ? true : current.revisionFileUpdated;
  documents[index] = {
    ...current,
    fileName,
    ...(fileFormat ? { fileFormat } : {}),
    revisionFileUpdated: markRevisionFile,
  };
  await writeAllDocuments(documents);
  return documents[index];
}

export async function createDocument(
  input: CreateDocumentInput,
  createdBy: string,
): Promise<DocumentRecord> {
  const documents = await readAllDocuments();
  const isExternal = input.documentOrigin === 'External';
  const internalCodes = documents
    .filter((doc) => doc.documentOrigin !== 'External')
    .map((doc) => doc.code)
    .filter(Boolean);
  let code = '';
  if (!isExternal) {
    if (input.hasIso) {
      const manualCode = input.code?.trim() ?? '';
      if (!manualCode) {
        throw new Error('Document code is required for ISO-related documents');
      }
      const duplicate = internalCodes.some(
        (existing) => existing.toLowerCase() === manualCode.toLowerCase(),
      );
      if (duplicate) {
        throw new Error('Document code already exists');
      }
      code = manualCode;
    } else {
      code = generateDocumentCode(input.type, input.process, internalCodes);
    }
  }

  const document: DocumentRecord = {
    id: crypto.randomUUID(),
    code,
    title: input.title,
    version: isExternal ? 0 : (input.version ?? 1),
    type: input.type,
    hasIso: input.hasIso,
    process: input.process,
    owner: input.owner ?? createdBy,
    effectiveDate: input.effectiveDate ?? new Date().toISOString().slice(0, 10),
    nextReviewDate: input.nextReviewDate ?? '',
    status: input.status ?? 'Draft',
    documentOrigin: input.documentOrigin,
    externalRef: input.externalRef,
    externalVersion: input.externalVersion,
    approver: input.approver ?? input.owner,
    additionalReviewers: input.additionalReviewers,
    additionalApprovers: input.additionalApprovers,
    approvedBy: input.approvedBy,
    department: input.department,
    reviewFrequency: input.reviewFrequency,
    repository: input.repository,
    location: input.location,
    distribution: input.distribution,
    distributionIndividuals: input.distributionIndividuals,
    retentionPeriod: input.retentionPeriod,
    retentionNotes: input.retentionNotes,
    disposition: input.disposition,
    comments: input.comments,
    approvalWorkflow: input.approvalWorkflow,
    createdAt: new Date().toISOString(),
    createdBy,
  };

  documents.push(document);
  await writeAllDocuments(documents);
  return document;
}

export async function submitDocumentForApproval(
  id: string,
  submittedByEmail: string,
): Promise<DocumentRecord> {
  const documents = await readAllDocuments();
  const index = documents.findIndex((item) => item.id === id);
  if (index === -1) {
    throw new Error('Document not found');
  }

  const existing = documents[index];
  const isExternal = isExternalControlDocument(existing);
  if (existing.status !== 'Draft') {
    throw new Error('Only draft documents can be submitted for approval');
  }
  if (existing.submittedAt) {
    throw new Error('Document is already submitted for approval');
  }
  const isOpenRevision = Boolean(existing.publishedBaseline);
  const isCreator =
    (existing.createdBy?.toLowerCase() ?? '') === submittedByEmail.trim().toLowerCase();

  if (!isOpenRevision && !isCreator) {
    throw new Error('You can only submit documents you created');
  }

  if (isOpenRevision) {
    const submitter = submittedByEmail.trim().toLowerCase();
    const submitterUser = await findUserByEmail(submitter);
    const auth = {
      email: submitter,
      name: submitterUser?.name ?? submitter,
    };
    if (!(await isAuthUserInvolvedInOpenRevision(auth, existing))) {
      throw new Error('You are not allowed to submit this revision');
    }
    const starter = existing.revisionStartedBy?.trim().toLowerCase() ?? '';
    if (starter && starter !== submitter) {
      throw new Error('Only the user who started this revision can submit it for review');
    }

    const baselineFile = existing.publishedBaseline?.fileName?.trim();
    const fileName = existing.fileName?.trim();
    const hasNewFile =
      existing.revisionFileUpdated === true ||
      Boolean(fileName && baselineFile && fileName !== baselineFile);
    if (!hasNewFile) {
      throw new Error('Upload a new document file before submitting this revision for review.');
    }

    const targetVersion =
      existing.revisionTargetVersion ??
      getNextDocumentVersion(existing.publishedBaseline?.version ?? existing.version);

    const updated: DocumentRecord = {
      ...existing,
      version: targetVersion,
      revisionTargetVersion: undefined,
      revisionFileUpdated: undefined,
      submittedAt: new Date().toISOString(),
      lastSubmittedBy: submittedByEmail.trim().toLowerCase(),
      reviewedAt: undefined,
      reviewedBy: undefined,
      reviewSignoffs: undefined,
      rejectionReason: undefined,
      rejectedAt: undefined,
      rejectedBy: undefined,
      rejectionStage: undefined,
    };
    documents[index] = updated;
    await writeAllDocuments(documents);
    return updated;
  }

  const now = new Date().toISOString();
  const updated: DocumentRecord = {
    ...existing,
    submittedAt: now,
    lastSubmittedBy: submittedByEmail.trim().toLowerCase(),
  };

  if (isExternal) {
    updated.reviewedAt = now;
    updated.reviewedBy = EXTERNAL_REVIEW_SKIP_LABEL;
    updated.reviewSignoffs = undefined;
  } else {
    updated.reviewedAt = undefined;
    updated.reviewedBy = undefined;
    updated.reviewSignoffs = undefined;
  }

  updated.approvalSignoffs = undefined;
  updated.rejectionReason = undefined;
  updated.rejectedAt = undefined;
  updated.rejectedBy = undefined;
  updated.rejectionStage = undefined;

  documents[index] = updated;
  await writeAllDocuments(documents);
  return updated;
}

export async function rejectDocumentForApproval(
  id: string,
  rejectedBy: string,
  reason: string,
): Promise<DocumentRecord> {
  const documents = await readAllDocuments();
  const index = documents.findIndex((item) => item.id === id);
  if (index === -1) {
    throw new Error('Document not found');
  }

  const existing = documents[index];
  if (existing.status !== 'Draft') {
    throw new Error('Only draft documents can be rejected');
  }
  if (!existing.submittedAt && !existing.reviewedAt) {
    throw new Error('Document is not pending approval');
  }

  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    throw new Error('Rejection reason is required');
  }

  const rejectionStage: 'review' | 'approval' = existing.reviewedAt ? 'approval' : 'review';

  const updated: DocumentRecord = {
    ...existing,
    submittedAt: undefined,
    reviewedAt: undefined,
    reviewedBy: undefined,
    reviewSignoffs: undefined,
    approvalSignoffs: undefined,
    rejectionReason: trimmedReason,
    rejectedAt: new Date().toISOString(),
    rejectedBy,
    rejectionStage,
  };
  documents[index] = updated;
  await writeAllDocuments(documents);
  return updated;
}

export async function markDocumentReviewed(
  id: string,
  reviewerEmail: string,
): Promise<DocumentRecord> {
  const documents = await readAllDocuments();
  const index = documents.findIndex((item) => item.id === id);
  if (index === -1) {
    throw new Error('Document not found');
  }

  const existing = documents[index];
  if (existing.status !== 'Draft') {
    throw new Error('Only draft documents can be reviewed');
  }
  if (!existing.submittedAt) {
    throw new Error('Document is not awaiting review');
  }
  if (existing.reviewedAt) {
    throw new Error('Document has already been reviewed');
  }

  const updated: DocumentRecord = {
    ...existing,
    reviewedAt: new Date().toISOString(),
    reviewedBy: reviewerEmail.trim().toLowerCase(),
    approvalSignoffs: undefined,
  };
  documents[index] = updated;
  await writeAllDocuments(documents);
  return updated;
}

export async function deleteDocument(id: string): Promise<boolean> {
  const removed = await removeDocumentRecord(id);
  if (!removed) return false;
  await deleteAllDocumentFiles(id);
  return true;
}
